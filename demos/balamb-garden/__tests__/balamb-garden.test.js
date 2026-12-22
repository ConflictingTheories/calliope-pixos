// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createEnv } from 'pixoscript';
import SpritzPlayer from '../../../packages/core-js/src/spritz/player.js';
import PixoScriptInterpreter from '../../../packages/core-js/src/engine/scripting/PixoScriptInterpreter.js';
import { parseObjAsset } from '../../../packages/editor/src/previews/model-preview/gltfWebGLRenderer.js';

vi.stubGlobal('FontFace', class FontFace {});
vi.stubGlobal('CanvasRenderingContext2D', class CanvasRenderingContext2D {});
vi.stubGlobal('SpeechSynthesisUtterance', class SpeechSynthesisUtterance {});

afterAll(() => {
  vi.unstubAllGlobals();
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PXZ_PATH = path.resolve(__dirname, '../balamb-garden.pxz');

describe('Final Fantasy VIII — Balamb Garden Demake Archive', () => {
  it('validates manifest, maps, tileset cell integrity, linked assets, and portal walkability', async () => {
    expect(fs.existsSync(PXZ_PATH)).toBe(true);
    const zip = await JSZip.loadAsync(fs.readFileSync(PXZ_PATH));
    const files = Object.keys(zip.files).filter(f => !zip.files[f].dir);

    const manifestRaw = JSON.parse(await zip.file('manifest.json').async('string'));
    const prepared = SpritzPlayer.prepareManifest(manifestRaw);
    expect(prepared.manifest.title).toBe('Balamb Garden — SeeD Exam');
    expect(prepared.manifest.initialZones).toEqual(['balamb_garden']);
    expect(prepared.manifest.maps).toEqual([
      'balamb_garden',
      'balamb_overworld',
      'balamb_town',
      'fire_cavern',
    ]);
    expect(prepared.manifest.modes).toEqual(['explore', 'battle']);
    expect(prepared.manifest.models.length).toBeGreaterThanOrEqual(6);

    for (const propId of [
      'prop_bollard_lamp',
      'prop_holo_console',
      'prop_dock_crates',
      'prop_town_bench',
      'prop_cavern_brazier',
      'prop_magma_crystal',
      'prop_pine_tree',
      'prop_cypress_tree',
      'prop_potted_palm',
      'prop_fountain_statue',
      'prop_streetlamp',
      'prop_harbor_boat',
      'tuxedo_cat',
      'orange_tabby_cat',
    ]) {
      expect(prepared.manifest.sprites).toContain(propId);
    }

    for (const refList of [
      prepared.manifest.models,
      prepared.manifest.textures,
      prepared.manifest.audio,
      prepared.manifest.cutscenes,
      prepared.manifest.triggers,
    ]) {
      for (const relPath of refList || []) {
        expect(zip.file(relPath), `Missing referenced asset: ${relPath}`).not.toBeNull();
      }
    }

    const portalCfg = JSON.parse(await zip.file('sprites/zone_portal.json').async('string'));
    expect(portalCfg.blocking).toBe(false);

    for (const mapId of prepared.manifest.maps) {
      const mapCfg = JSON.parse(await zip.file(`maps/${mapId}/map.json`).async('string'));
      const cells = JSON.parse(await zip.file(`maps/${mapId}/cells.json`).async('string'));
      const tiles = JSON.parse(
        await zip.file(`tilesets/${mapCfg.tileset}/tiles.json`).async('string')
      );
      const geometryCfg = JSON.parse(
        await zip.file(`tilesets/${mapCfg.tileset}/geometry.json`).async('string')
      );
      for (const customGeom of ['BRIDGE_DECK_3D', 'PLANTER_PARAPET_3D', 'PILLAR_3D']) {
        expect(geometryCfg[customGeom]?.type).toBeTypeOf('number');
      }
      expect(geometryCfg.FLAT?.type).toBe(15);
      expect(geometryCfg.FLAT?.vertices?.length).toBeGreaterThanOrEqual(2);
      expect(geometryCfg.WALL_T?.vertices?.length).toBeGreaterThanOrEqual(2);
      expect(geometryCfg.PLANTER_PARAPET_3D?.type).toBe(0);
      expect(geometryCfg.PILLAR_3D?.type).toBe(0);
      expect(Array.isArray(mapCfg.lights)).toBe(true);
      expect(mapCfg.lights.length).toBeGreaterThan(0);
      for (const light of mapCfg.lights) {
        expect(Array.isArray(light.attenuation)).toBe(true);
        expect(light.attenuation).toHaveLength(3);
      }
      const tilesetCfg = JSON.parse(
        await zip.file(`tilesets/${mapCfg.tileset}/tileset.json`).async('string')
      );
      expect(zip.file(`textures/${tilesetCfg.src}`)).not.toBeNull();
      expect(zip.file(mapCfg.audioSrc)).not.toBeNull();

      for (const row of cells) {
        for (const tileKey of row) {
          expect(
            Object.prototype.hasOwnProperty.call(tiles, tileKey),
            `Map "${mapId}" cell "${tileKey}" missing from tileset "${mapCfg.tileset}"`
          ).toBe(true);
        }
      }

      for (const obj of mapCfg.objects || []) {
        expect(zip.file(`models/${obj.type}.obj`), `Missing OBJ for ${obj.type}`).not.toBeNull();
        expect(zip.file(`models/${obj.type}.mtl`), `Missing MTL for ${obj.type}`).not.toBeNull();
      }
      for (const sp of mapCfg.sprites || []) {
        expect(zip.file(`sprites/${sp.type}.json`), `Missing sprite ${sp.type}`).not.toBeNull();
      }
    }

    expect(files.filter(f => f.startsWith('characters/'))).toHaveLength(4);
    expect(files.filter(f => f.startsWith('data/'))).toHaveLength(6);
    expect(files.filter(f => f.startsWith('vfx/'))).toHaveLength(3);

    const readPngSize = buf => {
      expect(buf.slice(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    };

    for (const spId of prepared.manifest.sprites) {
      const spCfg = JSON.parse(await zip.file(`sprites/${spId}.json`).async('string'));
      const pngBuf = await zip.file(`textures/${spCfg.src}`).async('nodebuffer');
      expect(readPngSize(pngBuf)).toEqual(spCfg.sheetSize);
    }
    for (const tileAtlas of [
      'textures/balamb_garden_tiles.png',
      'textures/balamb_overworld_tiles.png',
      'textures/fire_cavern_tiles.png',
    ]) {
      const pngBuf = await zip.file(tileAtlas).async('nodebuffer');
      expect(readPngSize(pngBuf)).toEqual([512, 512]);
    }
    for (const portId of ['squall', 'quistis', 'zell', 'selphie', 'cadet_m', 'cadet_f', 'ifrit']) {
      const pngBuf = await zip.file(`textures/portraits/${portId}.png`).async('nodebuffer');
      expect(readPngSize(pngBuf)).toEqual([256, 256]);
    }

    for (const catId of ['tuxedo_cat', 'orange_tabby_cat']) {
      const spCfg = JSON.parse(await zip.file(`sprites/${catId}.json`).async('string'));
      expect(spCfg.sheetSize).toEqual([288, 576]);
      expect(spCfg.tileSize).toEqual([48, 48]);
      expect(spCfg.blocking).toBe(false);
      expect(Object.keys(spCfg.animations)).toEqual(
        expect.arrayContaining([
          'idle',
          'walk',
          'run',
          'sleep',
          'groom',
          'stretch',
          'pounce',
          'happy',
          'meow',
          'belly_roll',
        ])
      );
      const portraitBuf = await zip.file(`textures/portraits/${catId}.png`).async('nodebuffer');
      expect(readPngSize(portraitBuf)).toEqual([128, 128]);
      expect(zip.file(`triggers/sprite/${catId}_interact.pxs`)).not.toBeNull();
    }

    for (const sfxPath of [
      'audio/sfx/cat_meow_high.wav',
      'audio/sfx/cat_meow_low.wav',
      'audio/sfx/cat_purr.wav',
    ]) {
      expect(zip.file(sfxPath)).not.toBeNull();
    }
  });

  it('parses all .pxs scripts cleanly and parses all 6 procedural .obj/.mtl landmark models', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(PXZ_PATH));
    const env = createEnv();

    const pxsFiles = Object.keys(zip.files).filter(f => !zip.files[f].dir && f.endsWith('.pxs'));
    expect(pxsFiles.length).toBeGreaterThan(10);
    for (const scriptPath of pxsFiles) {
      const code = await zip.file(scriptPath).async('string');
      expect(() => env.parse(code), `Script parse failure in ${scriptPath}`).not.toThrow();
    }

    const modelNames = [
      'balamb_garden_ext',
      'garden_directory_ring',
      'balamb_town_ext',
      'fire_cavern_arch',
      'world_pine',
      'balamb_harbor_ship',
    ];
    for (const modelName of modelNames) {
      const objText = await zip.file(`models/${modelName}.obj`).async('string');
      const mtlText = await zip.file(`models/${modelName}.mtl`).async('string');
      const parsed = parseObjAsset(objText, mtlText);
      expect(parsed.meshes.length).toBeGreaterThan(0);
      expect(parsed.meshes[0].primitives.length).toBeGreaterThan(0);
      expect(parsed.meshes[0].primitives[0].positions.length).toBeGreaterThan(18);
    }
  });

  it('registers explore and battle modes and initializes FF8 state cleanly via PixoScriptInterpreter', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(PXZ_PATH));
    const registered = Object.create(null);
    const flags = {};
    const worldObj = {
      currentZoneId: 'balamb_garden',
      modeManager: {
        registered,
        register(name, cfg) {
          registered[name] = cfg;
        },
      },
      _hud: {},
    };
    const engine = {
      store: {
        all: () => flags,
        get: k => flags[k],
        set: (k, v) => (flags[k] = v),
      },
      world: worldObj,
      renderManager: {
        camera: { setMode: vi.fn(), setDistance: vi.fn(), setPitch: vi.fn(), setYaw: vi.fn() },
        effectManager: { enableEffect: vi.fn(), disableEffect: vi.fn(), setEffectParams: vi.fn() },
      },
      audioManager: { playMusic: vi.fn(), playSound: vi.fn() },
      spritz: {
        world: worldObj,
      },
    };
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    const exploreCode = await zip.file('modes/explore/setup.pxs').async('string');
    const exploreUpdateCode = await zip.file('modes/explore/update.pxs').async('string');
    await expect(interpreter.run(exploreCode)).resolves.not.toThrow();
    const exploreUpdateFn = await interpreter.run(exploreUpdateCode);
    expect(typeof exploreUpdateFn).toBe('function');
    expect(registered.explore).toBeDefined();
    expect(typeof registered.explore.onSelect).toBe('function');
    worldObj._tacticalHudState = {};
    await expect(Promise.resolve(registered.explore.setup({}))).resolves.not.toThrow();
    expect(worldObj._tacticalHudState.reset).toEqual({});
    expect(worldObj._tacticalHudState.unitHealth).toBeUndefined();

    // Battle mode must run cleanly in a separate isolated PixoScriptInterpreter (shared flags via store)
    const setModeMock = vi.fn();
    worldObj.modeManager.set = setModeMock;
    const battleEngine = { ...engine, modeManager: worldObj.modeManager };
    const battleInterpreter = new PixoScriptInterpreter(battleEngine);
    battleInterpreter.initLibrary();

    const battleCode = await zip.file('modes/battle/setup.pxs').async('string');
    const battleUpdateCode = await zip.file('modes/battle/update.pxs').async('string');
    await expect(battleInterpreter.run(battleCode)).resolves.not.toThrow();
    const battleUpdateFn = await battleInterpreter.run(battleUpdateCode);
    expect(typeof battleUpdateFn).toBe('function');
    expect(registered.battle).toBeDefined();
    worldObj._tacticalHudState = {};
    await expect(Promise.resolve(registered.battle.setup({}))).resolves.not.toThrow();
    expect(worldObj._tacticalHudState.unitHealth).toBeDefined();
    expect(engine.renderManager.effectManager.enableEffect).toHaveBeenCalledWith('bloom');
    expect(engine.renderManager.effectManager.enableEffect).toHaveBeenCalledWith('vignette');

    worldObj._selectedMenuAction = 'Retreat';
    await expect(Promise.resolve(battleUpdateFn(100, {}))).resolves.not.toThrow();
    expect(setModeMock).toHaveBeenCalledWith('explore', undefined);
  });

  it('executes tuxedo_cat and orange_tabby_cat Easter egg scripts and explore cat AI cleanly', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(PXZ_PATH));
    const registered = Object.create(null);
    const flags = {
      ff8_hp: 300,
      ff8_max_hp: 520,
      ff8_cure: 4,
      ff8_potions: 3,
    };

    const makeMockCat = (id, x, y) => ({
      id,
      pos: { x, y, z: 0 },
      facing: 'S',
      animations: {
        idle: {},
        walk: {},
        run: {},
        sleep: {},
        groom: {},
        stretch: {},
        pounce: {},
        happy: {},
        meow: {},
        belly_roll: {},
      },
      playAnimation: vi.fn(),
      setAnimation: vi.fn(),
      setFacing: vi.fn(),
    });

    const sprites = {
      avatar: { id: 'avatar', pos: { x: 10, y: 14, z: 0 }, facing: 'N' },
      tuxedo_cat: makeMockCat('tuxedo_cat', 8, 13),
      orange_tabby_cat: makeMockCat('orange_tabby_cat', 13, 13),
    };

    const currentZone = {
      id: 'balamb_garden',
      spriteList: Object.values(sprites),
      getSpriteById: id => sprites[id] || null,
      isWalkable: () => true,
      getHeight: () => 0,
    };

    const worldObj = {
      currentZoneId: 'balamb_garden',
      currentZone,
      spriteDict: sprites,
      modeManager: {
        registered,
        register(name, cfg) {
          registered[name] = cfg;
        },
      },
      _hud: {},
      _tacticalHudState: {},
    };

    const engine = {
      store: {
        all: () => flags,
        get: k => flags[k],
        set: (k, v) => (flags[k] = v),
      },
      world: worldObj,
      renderManager: {
        camera: { setMode: vi.fn(), setDistance: vi.fn(), setPitch: vi.fn(), setYaw: vi.fn() },
        effectManager: { enableEffect: vi.fn(), disableEffect: vi.fn(), setEffectParams: vi.fn() },
      },
      audioManager: { playMusic: vi.fn(), playSound: vi.fn() },
      spritz: { world: worldObj },
    };

    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    const exploreCode = await zip.file('modes/explore/setup.pxs').async('string');
    const exploreUpdateCode = await zip.file('modes/explore/update.pxs').async('string');
    await expect(interpreter.run(exploreCode)).resolves.not.toThrow();
    const exploreUpdateFn = await interpreter.run(exploreUpdateCode);
    await expect(Promise.resolve(registered.explore.setup({}))).resolves.not.toThrow();

    await expect(Promise.resolve(exploreUpdateFn(16.67, {}))).resolves.not.toThrow();
    await expect(Promise.resolve(exploreUpdateFn(16.67, {}))).resolves.not.toThrow();

    const tuxedoCode = await zip.file('triggers/sprite/tuxedo_cat_interact.pxs').async('string');
    const tabbyCode = await zip
      .file('triggers/sprite/orange_tabby_cat_interact.pxs')
      .async('string');
    await expect(interpreter.run(tuxedoCode)).resolves.not.toThrow();
    await expect(interpreter.run(tabbyCode)).resolves.not.toThrow();

    expect(flags.ff8_tuxedo_friend).toBe(true);
    expect(flags.ff8_tabby_friend).toBe(true);
    expect(flags.ff8_cat_whisperer).toBe(true);
    expect(flags.ff8_hp).toBe(520);
    expect(flags.ff8_cure).toBe(6);
    expect(flags.ff8_potions).toBe(4);

    expect(sprites.tuxedo_cat.playAnimation).toHaveBeenCalledWith('meow', expect.any(Object));
    expect(sprites.tuxedo_cat.playAnimation).toHaveBeenCalledWith('happy', expect.any(Object));
    expect(sprites.orange_tabby_cat.playAnimation).toHaveBeenCalledWith('meow', expect.any(Object));
    expect(sprites.orange_tabby_cat.playAnimation).toHaveBeenCalledWith(
      'happy',
      expect.any(Object)
    );
  });

  it('guards Ifrit duel trigger after defeat, destroys Ifrit on victory, and fires battle VFX', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(PXZ_PATH));
    const registered = Object.create(null);
    const flags = {};
    const destroyed = [];
    const loadedCutscenes = [];
    const playCutsceneMock = vi.fn().mockResolvedValue(undefined);
    const setModeMock = vi.fn();
    const playPixelVfxMock = vi.fn();

    const makeWorldAndInterpreter = activeSprites => {
      const worldObj = {
        currentZoneId: 'fire_cavern',
        currentZone: {
          getSpriteById: id => activeSprites[id] || null,
          removeSprite: id => {
            destroyed.push(id);
            delete activeSprites[id];
          },
        },
        spriteDict: activeSprites,
        modeManager: {
          registered,
          register: (name, cfg) => (registered[name] = cfg),
          set: setModeMock,
        },
        _hud: {},
        _tacticalHudState: {},
      };
      const engine = {
        store: {
          all: () => flags,
          get: k => flags[k],
          set: (k, v) => (flags[k] = v),
        },
        world: worldObj,
        renderManager: {
          camera: { setMode: vi.fn(), setDistance: vi.fn(), setPitch: vi.fn(), setYaw: vi.fn() },
          effectManager: {
            enableEffect: vi.fn(),
            disableEffect: vi.fn(),
            setEffectParams: vi.fn(),
          },
        },
        audioManager: { playMusic: vi.fn(), playSound: vi.fn() },
        playPixelVfx: playPixelVfxMock,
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
      return { worldObj, interp };
    };

    const sprites = {
      avatar: { id: 'avatar', pos: { x: 15, y: 7, z: 0 } },
      ifrit: { id: 'ifrit', pos: { x: 16, y: 7, z: 0 } },
    };
    const { worldObj, interp } = makeWorldAndInterpreter(sprites);

    // 1. Triggering ifrit_duel runs cutscene and enters battle mode via real Lua opts.onEnd
    const duelCode = await zip.file('triggers/sprite/ifrit_duel.pxs').async('string');
    await interp.run(duelCode);
    expect(flags.ff8_enemy_target).toBe('ifrit');
    expect(loadedCutscenes).toContain('cutscenes/ifrit_challenge.pxc');
    expect(playCutsceneMock).toHaveBeenCalledTimes(1);
    expect(setModeMock).toHaveBeenCalledWith('battle', undefined);

    // 2. Battle victory against Ifrit destroys sprite, sets flags, plays seed_pass, and returns to explore
    const battleSetup = await zip.file('modes/battle/setup.pxs').async('string');
    const battleUpdate = await zip.file('modes/battle/update.pxs').async('string');
    await interp.run(battleSetup);
    const updateFn = await interp.run(battleUpdate);
    registered.battle.setup({});
    await interp.env.parse('FF8Battle.enemyHp = 50').exec();
    worldObj._selectedMenuAction = 'Gunblade Trigger (Attack)';
    await updateFn(16.67, {});
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(playPixelVfxMock).toHaveBeenCalledWith(
      'slash',
      expect.objectContaining({ targetId: 'ifrit' })
    );
    expect(flags.ff8_has_ifrit).toBe(true);
    expect(flags.ifrit_subdued).toBe(true);
    expect(destroyed).toContain('ifrit');
    expect(loadedCutscenes).toContain('cutscenes/seed_pass.pxc');
    expect(setModeMock).toHaveBeenLastCalledWith('explore', undefined);

    // 3. Re-interacting after victory does NOT replay ifrit_challenge or enter battle
    loadedCutscenes.length = 0;
    playCutsceneMock.mockClear();
    setModeMock.mockClear();
    await interp.run(duelCode);
    expect(loadedCutscenes).toEqual([]);
    expect(playCutsceneMock).not.toHaveBeenCalled();
    expect(setModeMock).not.toHaveBeenCalled();
  });
});
