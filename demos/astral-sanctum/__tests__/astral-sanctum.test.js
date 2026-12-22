// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { validateManifest, validateMap, validateSprite } from 'pixospritz-specs';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import { hasPixelVfx, hasTransition } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import PixoScriptInterpreter from 'pixospritz-core/engine/scripting/PixoScriptInterpreter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoDir = path.resolve(__dirname, '..');
const pxzPath = path.join(demoDir, 'astral-sanctum.pxz');

describe('Astral Sanctum Flagship Tech Demo', () => {
  it('ships a valid manifest, maps, 128x128 boss/summon sprites, and .pxz archive', async () => {
    expect(fs.existsSync(pxzPath)).toBe(true);
    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));

    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
    const manifestCheck = validateManifest(manifest);
    expect(manifestCheck.valid).toBe(true);
    expect(manifestCheck.issues.filter(i => i.severity === 'error')).toEqual([]);

    for (const mapId of ['astral_bridge', 'sanctum_throne']) {
      const mapData = JSON.parse(await zip.file(`maps/${mapId}/map.json`).async('string'));
      expect(validateMap(mapData).valid).toBe(true);
      expect(mapData.skyboxShader).toBe('cosmic');
      expect(mapData.atmosphere).toBeTruthy();
      expect(mapData.lights.length).toBeGreaterThanOrEqual(3);
    }

    for (const spriteId of [
      'aurelion_archon',
      'bahamut_astralis',
      'lyra_valkyrie',
      'dimension_portal',
    ]) {
      const sp = JSON.parse(await zip.file(`sprites/${spriteId}.json`).async('string'));
      expect(validateSprite(sp).valid).toBe(true);
      if (spriteId === 'aurelion_archon' || spriteId === 'bahamut_astralis') {
        expect(sp.tileSize).toEqual([96, 128]);
        expect(sp.sheetSize).toEqual([384, 1024]);
      }
      if (spriteId === 'dimension_portal') {
        expect(sp.blocking).toBe(false);
      }
    }
  });

  it('ships designed pixel VFX variants and new transitions in the storm convergence demo', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const storm = JSON.parse(
      await zip.file('vfx/astral_storm_convergence.vfx.json').async('string')
    );
    expect(storm.id).toBe('astral_storm_convergence');
    expect(Array.isArray(storm.tracks)).toBe(true);
    for (const track of storm.tracks) {
      if (track.type === 'pixel_vfx' && track.kind) {
        expect(hasPixelVfx(track.kind), `Unknown pixel VFX "${track.kind}"`).toBe(true);
      }
      if (track.type === 'pixel_transition' && track.kind) {
        expect(hasTransition(track.kind), `Unknown transition "${track.kind}"`).toBe(true);
      }
    }
    // The demo exercises the shipped designed variants and new transitions.
    expect(storm.tracks.some(t => t.kind === 'storm_fury')).toBe(true);
    expect(storm.tracks.some(t => t.kind === 'vortex_swirl')).toBe(true);
  });

  it('exercises new SpritzCut cinematic commands, pixel VFX, and transitions across all cutscenes', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const cutscenes = [
      'cutscenes/sanctum_arrival.pxc',
      'cutscenes/astral_dimension_sever.pxc',
      'cutscenes/celestial_judgment.pxc',
      'cutscenes/eclipse_apocalypse.pxc',
    ];
    const seenTypes = new Set();
    for (const rel of cutscenes) {
      const text = await zip.file(rel).async('string');
      const events = parsePxcScript(text);
      expect(events.length).toBeGreaterThan(5);
      for (const ev of events) {
        seenTypes.add(ev.type);
        if (ev.type === 'vfx' && ev.preset) {
          expect(hasPixelVfx(ev.preset), `Unknown pixel VFX "${ev.preset}" in ${rel}`).toBe(true);
        }
        if (ev.type === 'transition' && ev.effect) {
          expect(hasTransition(ev.effect), `Unknown transition "${ev.effect}" in ${rel}`).toBe(
            true
          );
        }
      }
    }
    for (const expected of [
      'skybox',
      'fog',
      'bloom',
      'focal',
      'light',
      'atmosphere',
      'vfx',
      'effect',
      'transition',
    ]) {
      expect(seenTypes.has(expected), `Expected SpritzCut command @${expected}`).toBe(true);
    }
  });

  it('guards Aurelion challenge trigger once aurelion_defeated flag is set', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const flags = { aurelion_defeated: false };
    const loadedCutscenes = [];
    const playCutsceneMock = vi.fn().mockResolvedValue(undefined);
    const setModeMock = vi.fn();
    const worldObj = {
      currentZoneId: 'sanctum_throne',
      modeManager: { set: setModeMock, register: vi.fn() },
    };
    const engine = {
      store: { all: () => flags, get: k => flags[k], set: (k, v) => (flags[k] = v) },
      world: worldObj,
      renderManager: { camera: {}, effectManager: {} },
      assetLoader: {
        load: async p => {
          loadedCutscenes.push(p);
          const f = zip.file(p);
          return f ? await f.async('string') : null;
        },
      },
      cutsceneManager: {
        playPxc: playCutsceneMock,
        playVfxTimeline: vi.fn().mockResolvedValue(undefined),
      },
      spritz: { world: worldObj, zip },
    };
    const interp = new PixoScriptInterpreter(engine);
    interp.initLibrary();

    const challengeCode = await zip.file('triggers/sprite/challenge_aurelion.pxs').async('string');
    await interp.run(challengeCode);
    expect(loadedCutscenes).toContain('cutscenes/sanctum_arrival.pxc');
    expect(playCutsceneMock).toHaveBeenCalledTimes(1);
    expect(setModeMock).toHaveBeenCalledWith('battle', undefined);

    loadedCutscenes.length = 0;
    playCutsceneMock.mockClear();
    setModeMock.mockClear();
    flags.aurelion_defeated = true;
    await interp.run(challengeCode);
    expect(loadedCutscenes).toEqual([]);
    expect(playCutsceneMock).not.toHaveBeenCalled();
    expect(setModeMock).not.toHaveBeenCalled();
  });
});
