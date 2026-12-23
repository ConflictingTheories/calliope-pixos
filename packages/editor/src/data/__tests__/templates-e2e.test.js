import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { runPreflightValidation } from '../../core/validation/preflightValidator.js';
import PixoScriptInterpreter from '../../../../core-js/src/engine/scripting/PixoScriptInterpreter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_INDEX_PATH = path.resolve(__dirname, '../templates-index.json');
const TEMPLATES_DIR = path.resolve(__dirname, '../templates');
const indexData = JSON.parse(fs.readFileSync(TEMPLATES_INDEX_PATH, 'utf8'));
const templates = (indexData.templates || []).map(meta =>
  JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, `${meta.id}.json`), 'utf8'))
);

function parseFile(val) {
  return typeof val === 'string' ? JSON.parse(val) : val;
}

describe('Project templates end-to-end validation', () => {
  it.each(templates.map(t => [t.id, t]))(
    'template "%s" passes preflight validation and structural/mode integrity checks',
    async (_id, tpl) => {
      const files = tpl.files || {};
      expect(files['manifest.json']).toBeTruthy();

      // 1. No double-encoded JSON strings where objects/arrays belong
      for (const [filePath, val] of Object.entries(files)) {
        if (filePath.endsWith('.json')) {
          const parsed = parseFile(val);
          expect(typeof parsed).toBe('object');
          expect(parsed).not.toBeNull();
        }
      }

      // 2. Preflight validator passes with 0 errors and 0 warnings
      const preflight = await runPreflightValidation(files);
      expect(preflight.issues).toEqual([]);
      expect(preflight.valid).toBe(true);
      expect(preflight.errors).toBe(0);
      expect(preflight.warnings).toBe(0);

      // 3. Map tiles, tileset textures, modes, and portal/NPC placement
      const mapDocs = new Map();
      for (const [filePath, val] of Object.entries(files)) {
        if (!filePath.startsWith('maps/') || !filePath.endsWith('/map.json')) continue;
        const mapId = filePath.split('/')[1];
        const mapDoc = parseFile(val);
        mapDocs.set(mapId, mapDoc);

        // Mode contract check
        const modeId = mapDoc.mode || 'explore';
        const setupPxs = files[`modes/${modeId}/setup.pxs`];
        const updatePxs = files[`modes/${modeId}/update.pxs`];
        expect(setupPxs, `${tpl.id}: missing modes/${modeId}/setup.pxs`).toContain(
          'pixos.register_mode'
        );
        expect(
          updatePxs,
          `${tpl.id}: missing return function in modes/${modeId}/update.pxs`
        ).toMatch(/\breturn\s+function\b/);

        // Tileset texture & tile ID check
        if (mapDoc.tileset) {
          const tsDoc = parseFile(files[`tilesets/${mapDoc.tileset}/tileset.json`]);
          const tilesDoc = parseFile(files[`tilesets/${mapDoc.tileset}/tiles.json`]);
          const texPath = tsDoc.src.startsWith('textures/') ? tsDoc.src : `textures/${tsDoc.src}`;
          expect(
            files[tsDoc.src] || files[texPath],
            `${tpl.id}: missing texture ${tsDoc.src}`
          ).toBeTruthy();

          const cells = parseFile(files[`maps/${mapId}/cells.json`]);
          for (const row of cells) {
            for (const cellId of row) {
              if (cellId) {
                expect(
                  tilesDoc[cellId],
                  `${tpl.id}: undefined tile "${cellId}" in ${mapId}`
                ).toBeTruthy();
              }
            }
          }
        }

        // NPC / portal coordinate overlap check
        const portalCoords = new Set(
          (mapDoc.portals || []).map(p => `${p.pos?.[0] ?? p.x},${p.pos?.[1] ?? p.y}`)
        );
        for (const sp of mapDoc.sprites || []) {
          if (sp.pos && sp.id !== 'avatar') {
            const key = `${sp.pos[0]},${sp.pos[1]}`;
            expect(
              portalCoords.has(key),
              `${tpl.id}/${mapId}: sprite "${sp.id}" overlaps portal at ${key}`
            ).toBe(false);
          }
        }
      }

      // 4. Portal arrival bounce-back check across maps
      for (const [mapId, mapDoc] of mapDocs.entries()) {
        for (const portal of mapDoc.portals || []) {
          if (portal.targetZone && Array.isArray(portal.targetPos)) {
            const destMap = mapDocs.get(portal.targetZone);
            if (!destMap) continue;
            const destPortalCoords = new Set(
              (destMap.portals || []).map(p => `${p.pos?.[0] ?? p.x},${p.pos?.[1] ?? p.y}`)
            );
            const arrKey = `${portal.targetPos[0]},${portal.targetPos[1]}`;
            expect(
              destPortalCoords.has(arrKey),
              `${tpl.id}/${mapId}: portal "${portal.id}" targetPos ${arrKey} lands on a portal in ${portal.targetZone}`
            ).toBe(false);
          }
        }
      }
    }
  );

  it('ensures genre-specific mechanics are wired in action-platformer, space-shooter, and tactical-grid-rpg', () => {
    const byId = new Map(templates.map(t => [t.id, t]));

    const ap = byId.get('action-platformer');
    expect(ap.files['modes/platformer/setup.pxs']).toContain('jumpForce');
    expect(ap.files['modes/platformer/update.pxs']).toContain('Platformer.gravity');
    expect(ap.files['modes/platformer/update.pxs']).toContain('Platformer.vz');

    const ss = byId.get('space-shooter');
    expect(parseFile(ss.files['maps/space/map.json']).mode).toBe('arcade');
    expect(typeof ss.files['modes/arcade/mode.json']).toBe('object');
    expect(ss.files['modes/arcade/update.pxs']).toContain('ArcadeState.bolts');

    const trpg = byId.get('tactical-grid-rpg');
    expect(trpg.files['modes/tactics/setup.pxs']).toContain('TacticsState');
    expect(trpg.files['modes/tactics/update.pxs']).toContain('#state.units == 0');
    expect(trpg.files['scripts/geo-panels.pxs']).toContain('apply_geo_panel_effect');
  });

  it('gives every template distinct curated tileset & character PNG assets (no identical copies)', () => {
    const tilesetPngs = new Set();
    const tilesetCount = [];
    const heroPngs = new Set();
    const heroCount = [];

    for (const tpl of templates) {
      const files = tpl.files || {};
      const tilesetKey = Object.keys(files).find(k => /_tiles\.png$|\/tileset\.png$/i.test(k));
      if (tilesetKey) {
        tilesetCount.push(tpl.id);
        tilesetPngs.add(files[tilesetKey]);
      }
      const heroKey = Object.keys(files).find(k =>
        /avatar\.png$|player\.png$|ship\.png$|vanguard\.png$|character\.png$/i.test(k)
      );
      if (heroKey) {
        heroCount.push(tpl.id);
        heroPngs.add(files[heroKey]);
      }
    }

    expect(tilesetPngs.size).toBe(tilesetCount.length);
    expect(heroPngs.size).toBe(heroCount.length);
  });

  it.each(templates.map(t => [t.id, t]))(
    'template "%s" boots and executes its primary mode setup.pxs & update.pxs in PixoScriptInterpreter',
    async (_id, tpl) => {
      const files = tpl.files || {};
      const firstMapEntry = Object.entries(files).find(([k]) => /^maps\/[^/]+\/map\.json$/.test(k));
      const modeId = firstMapEntry ? parseFile(firstMapEntry[1]).mode || 'explore' : 'explore';
      const setupCode = files[`modes/${modeId}/setup.pxs`];
      const updateCode = files[`modes/${modeId}/update.pxs`];

      const registeredModes = {};
      const stateMap = new Map();
      const fakeAvatar = {
        id: 'avatar',
        pos: { x: 4, y: 4, z: 0 },
        vel: { x: 0, y: 0, z: 0 },
        moveTo: () => {},
        playAnimation: () => {},
        setFacing: () => {},
      };
      const fakeZone = {
        id: firstMapEntry ? firstMapEntry[0].split('/')[1] : 'main',
        spriteDict: { avatar: fakeAvatar },
        getSpriteById: id => (id === 'avatar' ? fakeAvatar : null),
        getHeight: () => 0,
        canWalk: () => true,
        isWalkable: () => true,
        moveSprite: () => Promise.resolve(),
      };
      const engine = {
        store: {
          has: k => stateMap.has(k),
          get: k => stateMap.get(k),
          set: (k, v) => {
            stateMap.set(k, v);
            return v;
          },
          all: () => Object.fromEntries(stateMap.entries()),
        },
        spritz: {
          world: {
            currentZone: fakeZone,
            getZoneById: () => fakeZone,
            spriteDict: fakeZone.spriteDict,
            modeManager: {
              register: (name, handlers) => {
                registeredModes[name] = handlers;
              },
            },
          },
        },
        inputManager: {
          keyboard: { isKeyDown: () => false, isKeyPressed: () => false },
          isActionPressed: () => false,
        },
        renderManager: { camera: {} },
      };

      const interpreter = new PixoScriptInterpreter(engine);
      interpreter.setScope({ _this: fakeZone, zone: fakeZone, map: fakeZone });
      interpreter.initLibrary();

      await interpreter.run(setupCode);
      expect(registeredModes[modeId]).toBeTruthy();
      const updateFn = await interpreter.run(updateCode);
      expect(typeof updateFn).toBe('function');
      await updateFn(16, {});
    }
  );
});
