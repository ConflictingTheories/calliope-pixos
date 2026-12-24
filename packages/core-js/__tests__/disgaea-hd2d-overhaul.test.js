import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import GeoGridSystem, { GEO_COLORS } from '../src/engine/core/scene/pathfinding/GeoGridSystem.js';
import Pathfinder from '../src/engine/core/scene/pathfinding/Pathfinder.js';
import UnitDatabase from '../src/engine/core/database/UnitDatabase.js';
import Item from '../src/engine/core/inventory/Item.js';
import {
  TileOverlayBuffer,
  buildZoneChunks,
} from '../src/engine/core/scene/zone/ZoneMeshBuilder.js';
import DamagePopupManager from '../src/engine/core/hud/DamagePopupManager.js';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import Sprite from '../src/engine/core/scene/Sprite.js';
import Zone from '../src/engine/core/scene/Zone.js';
import Mouse from '../src/engine/core/input/Mouse.js';
import Touch from '../src/engine/core/input/Touch.js';
import Tileset from '../src/engine/core/resource/Tileset.js';
import SpritzPlayer from '../src/spritz/player.js';

describe('2.5HD Tactical Engine & Core Systems', () => {
  it('GeoGridSystem resolves cascading Geo Chains across connected panels', () => {
    const mockZone = { size: [4, 4], bounds: [0, 0, 4, 4], syncGeoOverlay: () => {} };
    const geo = new GeoGridSystem(mockZone);
    geo.loadFromAttributes({
      geoPanels: [
        [1, 1, 2, 2],
        [1, 1, 2, 2],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      geoSymbols: [
        { id: 'sym1', x: 0, y: 0, colorId: GEO_COLORS.BLUE, effect: 'atk_plus_50', value: 50 },
        { id: 'sym2', x: 1, y: 1, colorId: 0, effect: 'null', isNull: true },
      ],
    });

    const result = geo.resolveGeoChain('sym1', 0, 0);
    expect(result.comboCount).toBe(2);
    expect(result.totalTiles).toBe(12); // 4 Red->Blue + 8 Blue->Null
    expect(result.events[0].type).toBe('geo_transform');
    expect(result.events[1].type).toBe('geo_nullify');
    expect(geo.getColorAt(0, 0)).toBe(0);
  });

  it('Pathfinder respects Z-delta Jump limits and ally pass-through', () => {
    const heights = [
      [0, 0, 3],
      [0, 1, 1],
      [0, 0, 0],
    ];
    const mockZone = {
      size: [3, 3],
      bounds: [0, 0, 3, 3],
      walkability: new Uint16Array(9).fill(15),
      getHeight: (wx, wy) => {
        const gx = Math.floor(wx);
        const gy = Math.floor(wy);
        return heights[gy]?.[gx] ?? 0;
      },
    };
    const pf = new Pathfinder(mockZone);
    const unitMap = new Map([
      ['1,1', { team: 'player' }], // ally on (1,1) can pass through, cannot stop
      ['0,1', { team: 'enemy' }], // enemy blocks
    ]);

    const tiles = pf.getReachableTiles(0, 0, 3, 1.5, { unitTeam: 'player', unitMap });
    const coords = tiles.map(t => `${t.x},${t.y}`);
    expect(coords).toContain('1,0');
    expect(coords).not.toContain('2,0'); // Z=3 is too high for jump=1.5
    expect(coords).not.toContain('1,1'); // occupied by ally (can pass, cannot stop)
    expect(coords).not.toContain('0,1'); // blocked by enemy
  });

  it('UnitDatabase & Item compute derived stats, stat multipliers, sockets, and prestige resets', () => {
    const db = new UnitDatabase();
    db.registerClasses([
      {
        id: 'vanguard',
        name: 'Vanguard',
        mv: 5,
        jm: 24,
        baseStats: { HP: 30, SP: 10, ATK: 20, DEF: 15, INT: 10, RES: 10, HIT: 15, SPD: 18 },
        statMultipliers: { ATK: 130 },
      },
    ]);
    const weapon = new Item({
      id: 'iron_gauntlet',
      name: 'Iron Gauntlet',
      category: 'weapon',
      rarity: 'legendary',
      level: 10,
      stats: { ATK: 40, MV: 1 },
      sockets: [{ name: 'Power Gem', stat: 'ATK', value: 20 }],
    });
    const unit = db.addUnit({ uid: 'u1', classId: 'vanguard', level: 5, equipment: { weapon } });
    const stats = db.computeStats(unit);
    expect(stats.MV).toBe(6);
    expect(stats.ATK).toBeGreaterThan(100);

    const lvlRes = db.grantExp('u1', 5000, 100);
    expect(lvlRes.levelsGained).toBeGreaterThan(0);
    expect(unit.resourcePoints).toBe(150);

    expect(db.prestigeReset('u1', 'vanguard', 12)).toBe(true);
    expect(unit.level).toBe(1);
    expect(unit.prestigeCount).toBe(1);
    expect(unit.storedLevels).toBeGreaterThan(5);
  });

  it('ZoneMeshBuilder generates 16x16 chunks with auto-skirt cliffs and TileOverlayBuffer', () => {
    const mockGl = {
      STATIC_DRAW: 1,
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData: () => {},
    };
    const mockZone = {
      size: [2, 2],
      bounds: [0, 0, 2, 2],
      cells: [
        [0, 'grass', 0],
        [0, 'grass', 0],
        [0, 'grass', 0],
        [0, 'grass', 0],
      ],
      heights: [
        [0, 2],
        [0, 0],
      ],
      tileset: {
        sheetSize: [256, 256],
        tileSize: 16,
        textures: { grass: [0, 0], cliff: [2, 0] },
        getTileVertices: (id, pos, h) => {
          const z = h !== null ? h : pos[2];
          return [pos[0], pos[1], z, pos[0] + 1, pos[1], z, pos[0] + 1, pos[1] + 1, z];
        },
        getTileTexCoords: () => [0, 0, 1, 0, 1, 1],
      },
      engine: {
        gl: mockGl,
        renderManager: {
          createBuffer: data => ({ numItems: data.length / 3 }),
        },
      },
    };
    const chunks = buildZoneChunks(mockZone);
    expect(chunks.length).toBe(1);
    // Raised cell (1,0) at z=2 emits extra cliff skirt vertices
    expect(chunks[0].numItems).toBeGreaterThan(12);

    const ov = new TileOverlayBuffer(4, 4);
    ov.setCell(1, 2, 0, 2);
    ov.setCell(1, 2, 1, 255);
    expect(ov.data[(2 * 4 + 1) * 4 + 0]).toBe(2);
    expect(ov.data[(2 * 4 + 1) * 4 + 1]).toBe(255);
  });

  it('PxcPlayer parses ExtendedDSLCommands (@camera, @effect, @audio, @sprite, @set, @if)', () => {
    const player = new PxcPlayer({});
    expect(player.parseCommand('@camera shake 0.4 300').type).toBe('camera');
    expect(player.parseCommand('@effect flash 200').type).toBe('effect');
    expect(player.parseCommand('@audio play audio/music/village_theme.wav').type).toBe('audio');
    expect(player.parseCommand('@sprite hero animate skill').type).toBe('sprite');
    expect(player.parseCommand('@set combo 3').type).toBe('set');
    expect(player.parseCommand('@if combo > 1').type).toBe('control');
  });

  it('DamagePopupManager spawns popups, combo banners, and turn banners', () => {
    const dpm = new DamagePopupManager(null);
    dpm.spawn(2, 3, 99999, { type: 'crit' });
    dpm.showCombo(5, 'GEO CHAIN');
    dpm.showBanner('PLAYER TURN', '#3b82f6');
    expect(dpm.popups.length).toBe(1);
    expect(dpm.popups[0].label).toBe('CRITICAL!');
    expect(dpm.comboBanner.count).toBe(5);
    expect(dpm.banner.text).toBe('PLAYER TURN');
  });

  it('Verdant Sanctum flagship demo package contains all required maps, modes, sprites, tilesets, and cutscenes', () => {
    const demoRoot = path.resolve(__dirname, '../../../demos/verdant-sanctum');
    const manifest = JSON.parse(fs.readFileSync(path.join(demoRoot, 'manifest.json'), 'utf8'));
    expect(manifest.maps).toEqual(['sunlit_terrace', 'whispering_grotto', 'rosewood_bastion']);
    expect(manifest.modes).toEqual(['explore', 'tactics']);
    for (const m of manifest.maps) {
      expect(fs.existsSync(path.join(demoRoot, 'maps', m, 'map.json'))).toBe(true);
      expect(fs.existsSync(path.join(demoRoot, 'maps', m, 'cells.json'))).toBe(true);
      expect(fs.existsSync(path.join(demoRoot, 'maps', m, 'heights.json'))).toBe(true);
    }
    expect(fs.existsSync(path.join(demoRoot, 'tilesets/garden/tileset.json'))).toBe(true);
    expect(fs.existsSync(path.join(demoRoot, 'sprites/aurelia.json'))).toBe(true);
    expect(fs.existsSync(path.join(demoRoot, 'cutscenes/sanctum_intro.pxc'))).toBe(true);
    expect(fs.existsSync(path.join(demoRoot, 'cutscenes/bastion_victory.pxc'))).toBe(true);
  });

  it('GeoGridSystem loads 2D per-cell attributes emitted by UnifiedMapEditor', () => {
    const mockZone = { size: [2, 2], bounds: [0, 0, 2, 2], syncGeoOverlay: () => {} };
    const geo = new GeoGridSystem(mockZone);
    geo.loadFromAttributes([
      [{ geoColor: 'red', geoSymbol: 'atk_up_50' }, { geoColor: 'blue' }],
      [{ basePanel: true }, { geoColor: 'green', geoSymbol: 'null' }],
    ]);
    expect(geo.getColorAt(0, 0)).toBe(GEO_COLORS.RED);
    expect(geo.getColorAt(1, 0)).toBe(GEO_COLORS.BLUE);
    expect(geo.getColorAt(1, 1)).toBe(GEO_COLORS.GREEN);
    expect(geo.symbols.size).toBe(2);
    expect(mockZone.basePanel).toEqual([0, 1]);
  });

  it('Sprite resolves index-based directional animations and respects anim.speed FPS', () => {
    const mockEngine = {
      renderManager: { camera: { cameraDir: 'N' }, updateBuffer: () => {} },
      timer: { deltaTime: 130 },
    };
    const spr = new Sprite(mockEngine);
    spr.loaded = true;
    spr.sheetSize = [192, 256];
    spr.tileSize = [48, 64];
    spr.facing = 'W';
    spr.frames = {
      S: [
        [0, 0],
        [48, 0],
        [96, 0],
        [144, 0],
      ],
      W: [
        [0, 64],
        [48, 64],
        [96, 64],
        [144, 64],
      ],
    };
    spr.animations = {
      idle: { frames: [0, 2], speed: 2, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
    };
    spr.currentAnimation = 'walk';

    const resolved = spr._resolveAnimationFrames();
    expect(resolved.frames).toEqual([
      [0, 64],
      [48, 64],
      [96, 64],
      [144, 64],
    ]);
    const uvs = spr.getTexCoords();
    expect(uvs.length).toBe(12);
    expect(uvs.every(Number.isFinite)).toBe(true);
    spr.tickOuter(200);
    expect(spr.animFrame).toBe(1);
  });

  it('Zone.applyAtmosphere supports flat fogColor/fogDensity fields from UnifiedMapEditor', () => {
    const rm = {};
    const zone = new Zone('test_zone', {
      id: 'demo',
      engine: { renderManager: rm, allocateZoneObjId: () => 1 },
    });
    zone.atmosphere = {
      fogColor: [0.85, 0.9, 0.82],
      fogDensity: 0.25,
      fogHeightFalloff: 0.3,
    };
    zone.applyAtmosphere();
    expect(rm.fogEnabled).toBe(true);
    expect(rm.fogColor).toEqual([0.85, 0.9, 0.82]);
    expect(rm.fogFar).toBeGreaterThan(rm.fogNear);
  });

  it('Mouse and Touch bind to engine.hudCanvas when engine.hud is a non-DOM Hud instance', () => {
    const listeners = new Map();
    const mockCanvas = {
      addEventListener: (evt, fn) => listeners.set(evt, fn),
      removeEventListener: evt => listeners.delete(evt),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    };
    const mockEngine = {
      hud: { clearHud: () => {} }, // Non-DOM Hud class instance (regression for console crash)
      hudCanvas: mockCanvas,
      canvas: mockCanvas,
    };
    const mouse = new Mouse(mockEngine);
    const touch = new Touch(mockEngine);
    expect(() => mouse.init()).not.toThrow();
    expect(() => touch.init()).not.toThrow();
    expect(listeners.has('mousedown')).toBe(true);
    expect(listeners.has('touchstart')).toBe(true);
    mouse.dispose();
    touch.dispose();
    expect(listeners.has('mousedown')).toBe(false);
    expect(listeners.has('touchstart')).toBe(false);
  });

  it('Verdant Sanctum 3D tileset geometry builds valid multi-triangle 3D meshes and passes archive inspection', async () => {
    const demoRoot = path.resolve(__dirname, '../../../demos/verdant-sanctum');
    const geometry = JSON.parse(
      fs.readFileSync(path.join(demoRoot, 'tilesets/garden/geometry.json'), 'utf8')
    );
    const tilesetJson = JSON.parse(
      fs.readFileSync(path.join(demoRoot, 'tilesets/garden/tileset.json'), 'utf8')
    );
    const ts = new Tileset({});
    Object.assign(ts, tilesetJson, { geometry });

    const shapes3D = [
      ['STAIR_N_3D', 'STAIR_N'],
      ['BRIDGE_DECK_3D', 'WOOD_BRIDGE'],
      ['BRIDGE_RAILS_3D', 'ROSEWOOD_WALL'],
      ['FOUNTAIN_STONE_3D', 'MARBLE_PLAZA'],
      ['FOUNTAIN_WATER_3D', 'FOUNTAIN_1'],
      ['LANTERN_STONE_3D', 'PATH_STONE'],
      ['LANTERN_GLOW_3D', 'LANTERN_1'],
      ['BRAZIER_BASE_3D', 'ROSEWOOD_WALL'],
      ['BRAZIER_FLAME_3D', 'BRAZIER_1'],
      ['CLOCK_PLINTH_3D', 'SUNDIAL_PAD'],
      ['PILLAR_3D', 'MARBLE_PLAZA'],
      ['BATTLEMENT_3D', 'ROSEWOOD_WALL'],
      ['HEDGE_CANOPY_3D', 'ROSE_HEDGE'],
    ];
    for (const [geoId, texId] of shapes3D) {
      expect(geometry[geoId]).toBeDefined();
      const verts = ts.getTileVertices(geoId, [0, 0, 0]);
      const uvs = ts.getTileTexCoords(geoId, texId);
      expect(verts.length).toBeGreaterThanOrEqual(18); // Multi-triangle 3D mesh
      expect(verts.length / 3).toBe(uvs.length / 2);
      expect(verts.every(Number.isFinite)).toBe(true);
      expect(uvs.every(Number.isFinite)).toBe(true);
    }

    const pxzBytes = fs.readFileSync(path.join(demoRoot, 'verdant-sanctum.pxz'));
    const report = await SpritzPlayer.inspectArchive(pxzBytes);
    expect(report.valid).toBe(true);
    expect(report.title).toBe('Verdant Sanctum');
    expect(report.issues.filter(i => i.severity === 'error')).toEqual([]);

    for (const id of [
      'aurelia',
      'bramble',
      'elder_rowan',
      'wisp_keeper',
      'thornstalker',
      'gilded_golem',
      'blight_moth',
    ]) {
      const sprDef = JSON.parse(fs.readFileSync(path.join(demoRoot, `sprites/${id}.json`), 'utf8'));
      expect(sprDef.tileSize[0]).toBeGreaterThanOrEqual(64);
      expect(sprDef.tileSize).toEqual([96, 128]);
      expect(sprDef.sheetSize).toEqual([384, 1024]);
      expect(Array.isArray(sprDef.worldSize)).toBe(true);
    }
  });

  it('Sprite.onTilesetDefinitionLoaded honors worldSize and worldScale for hi-res 2.5HD sprites', () => {
    let createdVerts = null;
    const mockEngine = {
      gl: { STATIC_DRAW: 1 },
      renderManager: {
        createBuffer: verts => {
          createdVerts = verts;
          return { numItems: verts.length / 3 };
        },
      },
    };
    const spr = new Sprite(mockEngine);
    spr.tileSize = [96, 128];
    spr.worldSize = [1.2, 1.6];
    spr.worldScale = 1.0;
    spr.zone = {
      tileset: {
        tileSize: 64,
        runWhenLoaded: () => {},
      },
    };
    spr.onTilesetDefinitionLoaded();
    expect(createdVerts).toBeTruthy();
    const xs = createdVerts.filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1.2, 4);
    expect(Math.max(...xs)).toBeCloseTo(0.6, 4);
    expect(Math.max(...createdVerts.filter((_, i) => i % 3 === 2))).toBeCloseTo(1.6, 4);
  });
});
