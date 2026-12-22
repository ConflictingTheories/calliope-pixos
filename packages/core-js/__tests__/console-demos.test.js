// @vitest-environment node
import fs from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('FontFace', class FontFace {});
vi.stubGlobal('CanvasRenderingContext2D', class CanvasRenderingContext2D {});
vi.stubGlobal('SpeechSynthesisUtterance', class SpeechSynthesisUtterance {});

import SpritzPlayer from '../src/spritz/player.js';
import ModeManager from '../src/engine/core/mode/ModeManager.js';
import Zone from '../src/engine/core/scene/Zone.js';
import Sprite from '../src/engine/core/scene/Sprite.js';

afterAll(() => vi.unstubAllGlobals());

describe('Console Demos Integration', () => {
  it('validates the Verdant Sanctum flagship demo manifest without errors', () => {
    const raw = JSON.parse(
      fs.readFileSync(
        new URL('../../../demos/verdant-sanctum/manifest.json', import.meta.url),
        'utf8'
      )
    );
    const prepared = SpritzPlayer.prepareManifest(raw);
    expect(prepared.manifest.title).toBe('Verdant Sanctum');
    expect(prepared.manifest.initialZones).toEqual(['sunlit_terrace']);
    expect(prepared.manifest.maps).toEqual([
      'sunlit_terrace',
      'whispering_grotto',
      'rosewood_bastion',
    ]);
    expect(prepared.manifest.modes).toEqual(['explore', 'tactics']);
    expect(prepared.manifest.theme?.accentColor).toBeTruthy();
  });

  it('allows Elemental Trials ExploreMode movement, NPC trigger interaction, chest opening, and portal transition after intro cutscene', async () => {
    const heldActions = new Set();
    const pressedActions = new Set();
    const flags = { intro_played: false };

    const zip = {
      has: async p =>
        [
          'modes/explore/mode.json',
          'modes/explore/setup.pxs',
          'modes/explore/update.pxs',
          'modes/explore/teardown.pxs',
          'triggers/sprite/village_elder.pxs',
        ].includes(p),
      file: p => {
        if (p instanceof RegExp) return [];
        const fileUrl = new URL(`../../../demos/example-spritz/${p}`, import.meta.url);
        if (!fs.existsSync(fileUrl)) return null;
        return { async: async () => fs.readFileSync(fileUrl, 'utf8') };
      },
    };

    const world = {
      isPaused: false,
      currentZoneId: 'village-hub',
      spriteDict: {},
      spriteList: [],
      loadZoneFromZip: vi.fn(async () => {}),
    };

    const engine = {
      store: {
        has: k => k in flags,
        get: k => flags[k],
        set: (k, v) => (flags[k] = v),
        add: (k, v) => (flags[k] = v),
        all: () => flags,
      },
      spritz: { world, zip },
      world,
      inputManager: {
        setModeMappings: vi.fn(),
        isActionActive: a => heldActions.has(a),
        isActionPressed: a => pressedActions.has(a),
      },
      renderManager: {
        camera: { setMode: vi.fn() },
        particleManager: { preset: () => ({}), emit: vi.fn() },
      },
      hud: { clearHud: vi.fn() },
    };

    const modeManager = new ModeManager(engine);
    engine.modeManager = modeManager;
    world.modeManager = modeManager;

    const zone = new Zone('village-hub', { id: 'demo', engine, modeManager });
    zone.bounds = [0, 0, 21, 16];
    zone.size = [21, 16];
    zone.walkability = new Uint16Array(21 * 16).fill(15);
    zone.getHeight = () => 0;
    world.currentZone = zone;
    world.getZoneById = () => zone;

    const avatar = new Sprite(engine);
    avatar.id = 'avatar';
    avatar.zone = zone;
    avatar.pos = { x: 10, y: 8, z: 0 };
    avatar.blocking = true;

    const elder = new Sprite(engine);
    elder.id = 'village-elder';
    elder.zone = zone;
    elder.pos = { x: 11.2, y: 8, z: 0 };
    elder.selectTrigger = 'sprite/village_elder';

    const chest = new Sprite(engine);
    chest.id = 'treasure-chest-1';
    chest.zone = zone;
    chest.pos = { x: 2, y: 2, z: 0 };
    chest.inventory = ['health_potion', 'gold_coin'];

    const portal = new Sprite(engine);
    portal.id = 'dungeon-portal';
    portal.zone = zone;
    portal.pos = { x: 10, y: 2, z: 0 };
    portal.state = 'open';
    portal.zones = ['dungeon-entrance'];

    zone.spriteDict = {
      avatar,
      'village-elder': elder,
      'treasure-chest-1': chest,
      'dungeon-portal': portal,
    };
    zone.spriteList = [avatar, elder, chest, portal];
    world.spriteDict = zone.spriteDict;
    world.spriteList = zone.spriteList;

    // Zone.canWalk must ignore avatar so avatar does not self-block on its own tile
    expect(zone.canWalk(10.08, 8)).toBe(true);

    await zone.loadModeFromZip('explore', zip);
    expect(modeManager.getMode()).toBe('explore');
    expect(engine.inputManager.setModeMappings).toHaveBeenCalledWith(
      'explore',
      expect.objectContaining({
        move_up: ['w', 'ArrowUp'],
        interact: ['k', 'e', 'Enter', ' '],
      })
    );

    // 1. Movement works when move_left is held
    heldActions.add('move_left');
    await modeManager.update(100);
    heldActions.clear();
    expect(avatar.pos.x).toBeLessThan(10);
    expect(avatar.facing).toBe('Left');
    expect(avatar.currentAnimation).toBe('walk');

    // 2. Idle animation resumes when no movement keys are held
    await modeManager.update(116);
    expect(avatar.currentAnimation).toBe('idle');

    // 3. Interacting near Village Elder runs sprite/village_elder trigger
    avatar.pos.x = 10;
    avatar.pos.y = 8;
    pressedActions.add('interact');
    await modeManager.update(132);
    pressedActions.clear();
    expect(world._tacticalHudState?.interactionPrompt?.visible).toBe(true);

    // 4. Interacting near chest adds items to inventory
    avatar.pos.x = 2;
    avatar.pos.y = 2.5;
    await modeManager.set('explore', {});
    pressedActions.add('interact');
    await modeManager.update(700);
    pressedActions.clear();
    expect(chest.state).toBe('opened');
    expect(flags.inventory).toEqual(['health_potion', 'gold_coin']);

    // 5. Interacting near open portal triggers zone load
    avatar.pos.x = 10;
    avatar.pos.y = 2.5;
    await modeManager.set('explore', {});
    pressedActions.add('interact');
    await modeManager.update(800);
    pressedActions.clear();
    await modeManager.update(816);
    expect(world.loadZoneFromZip).toHaveBeenCalledWith('dungeon-entrance', zip, false, null);
  });

  it('boots Skyward Citadel .pxz end-to-end (Zone + SpriteLoader + ObjectLoader + Platformer Mode) and plays walk, run, jump, attack, pickup, talk, and portal', async () => {
    const JSZip = (await import('jszip')).default;
    const ObjHelper = (await import('../src/engine/utils/objHelper.js')).default;
    const pxzBytes = fs.readFileSync(
      new URL('../../../demos/skyward-citadel/skyward-citadel.pxz', import.meta.url)
    );

    const report = await SpritzPlayer.inspectArchive(pxzBytes);
    expect(report.valid).toBe(true);
    expect(report.title).toBe('Skyward Citadel');

    const zip = await JSZip.loadAsync(pxzBytes);
    const heldActions = new Set();
    const pressedActions = new Set();
    const flags = {};

    const fakeGl = {
      STATIC_DRAW: 0x88e4,
      DYNAMIC_DRAW: 0x88e8,
      ARRAY_BUFFER: 0x8892,
      ELEMENT_ARRAY_BUFFER: 0x8893,
      TEXTURE_2D: 0x0de1,
      RGBA: 0x1908,
      UNSIGNED_BYTE: 0x1401,
      createVertexArray: () => ({}),
      bindVertexArray: () => {},
      deleteVertexArray: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData: () => {},
      deleteBuffer: () => {},
      createTexture: () => ({}),
      bindTexture: () => {},
      texImage2D: () => {},
      texParameteri: () => {},
      deleteTexture: () => {},
      clearColor: () => {},
    };
    const objHelper = new ObjHelper(fakeGl);
    objHelper.loadTexture = vi.fn(async () => ({ __mockTex: true }));

    const makeLoadedTexture = () => ({
      loaded: true,
      attach: () => {},
      runWhenLoaded: fn => fn(),
    });

    const world = {
      id: 'skyward-citadel',
      isPaused: false,
      currentZoneId: 'sunlit_keep',
      spriteDict: {},
      spriteList: [],
      objectDict: {},
      objectList: [],
      zoneDict: {},
      zoneList: [],
      eventList: [],
      loadZoneFromZip: vi.fn(async () => {}),
    };

    const engine = {
      gl: fakeGl,
      store: {
        has: k => k in flags,
        get: k => flags[k],
        set: (k, v) => (flags[k] = v),
        add: (k, v) => (flags[k] = v),
        all: () => flags,
      },
      spritz: { world, zip },
      world,
      inputManager: {
        setModeMappings: vi.fn(),
        isActionActive: a => heldActions.has(a),
        isActionPressed: a => pressedActions.has(a),
      },
      renderManager: {
        createBuffer: () => ({}),
        updateBuffer: () => {},
        camera: {
          setMode: vi.fn(),
          applyHD2DPreset: vi.fn(),
          getEffectiveYawDeg: () => 0,
          cameraDir: 'N',
        },
        cameraEffects: { startShake: vi.fn() },
        lightManager: { addLight: vi.fn(), removeByPrefix: vi.fn() },
        particleManager: {
          preset: () => ({}),
          emit: vi.fn(),
          addEmitter: vi.fn(),
          removeByPrefix: vi.fn(),
        },
        skyboxManager: { setSkyboxShader: vi.fn(async () => {}) },
      },
      resourceManager: {
        objHelper,
        loadTextureFromZip: vi.fn(async () => makeLoadedTexture()),
      },
      physicsManager: {
        addBody: vi.fn(),
        addStaticBody: vi.fn(),
      },
      networkManager: {
        loadZone: vi.fn(),
      },
      audioSystem: {
        decodeFromArrayBuffer: vi.fn(async () => {}),
        playMusic: vi.fn(async () => {}),
        play: vi.fn(),
      },
      hud: {
        clearHud: vi.fn(),
        damagePopups: { spawn: vi.fn(), showBanner: vi.fn() },
      },
    };
    world.engine = engine;
    world.spritz = engine.spritz;

    const modeManager = new ModeManager(engine);
    engine.modeManager = modeManager;
    world.modeManager = modeManager;

    const mapJson = JSON.parse(await zip.file('maps/sunlit_keep/map.json').async('string'));
    const cellsJson = JSON.parse(await zip.file('maps/sunlit_keep/cells.json').async('string'));

    const zone = new Zone('sunlit_keep', world);
    await zone.loadZoneFromZip(mapJson, cellsJson, zip, true);
    world.zoneDict['sunlit_keep'] = zone;
    world.zoneList.push(zone);
    world.currentZone = zone;
    world.getZoneById = () => zone;

    // Complete tileset texture load (normally fires from HTMLImageElement.onload in browser)
    if (!zone.tileset.loaded) {
      zone.tileset.loaded = true;
      zone.tileset.onLoadActions.run();
    }

    // Every sprite & 3D OBJ model must load without throwing!
    expect(zone.spriteList.length).toBeGreaterThanOrEqual(5);
    expect(zone.objectList.length).toBeGreaterThanOrEqual(12);
    for (const spr of zone.spriteList) {
      expect(spr.loaded).toBe(true);
    }
    for (const obj of zone.objectList) {
      expect(obj.loaded).toBe(true);
      expect(typeof obj.scale.toArray).toBe('function');
    }
    expect(zone.loaded).toBe(true);
    expect(modeManager.getMode()).toBe('platformer');
    // Auto-discovered MTL + models/Textures/colormap.png must have loaded!
    expect(objHelper.loadTexture).toHaveBeenCalled();

    const avatar = zone.getSpriteById('avatar');
    const startX = avatar.pos.x;

    // 1. Walk right
    heldActions.add('move_right');
    await modeManager.update(100);
    heldActions.clear();
    expect(avatar.pos.x).toBeGreaterThan(startX);
    expect(avatar.currentAnimation).toBe('walk');

    // 2. Sprint right (Shift + D)
    const afterWalkX = avatar.pos.x;
    heldActions.add('move_right');
    heldActions.add('sprint');
    await modeManager.update(116);
    heldActions.clear();
    expect(avatar.pos.x - afterWalkX).toBeGreaterThan(afterWalkX - startX);
    expect(avatar.currentAnimation).toBe('run');

    // 3. Jump (Space) lifts avatar visibly in 3D Z!
    pressedActions.add('jump');
    await modeManager.update(132);
    pressedActions.clear();
    expect(avatar.pos.z).toBeGreaterThan(0);
    expect(avatar.currentAnimation).toBe('jump');

    // 4. Pick up Gold Coin near (8, 7)
    avatar.pos.x = 8;
    avatar.pos.y = 7;
    avatar.pos.z = 1;
    pressedActions.add('interact');
    await modeManager.update(500);
    pressedActions.clear();
    expect(engine.hud.damagePopups.showBanner).toHaveBeenCalledWith(
      expect.stringContaining('GOLD COIN'),
      expect.any(String),
      expect.any(Number)
    );

    // 5. Attack & defeat Iron Sentinel near (9, 7)
    avatar.pos.x = 8.5;
    avatar.pos.y = 7;
    for (let i = 0; i < 4; i++) {
      for (let t = 0; t < 20; t++) await modeManager.update(600 + i * 400 + t * 17);
      pressedActions.add('attack');
      await modeManager.update(600 + i * 400 + 350);
      pressedActions.clear();
    }
    expect(flags.sentinel_defeated).toBe(true);

    // 6. Talk to Ranger Lyra near (5, 11)
    avatar.pos.x = 5;
    avatar.pos.y = 11;
    for (let t = 0; t < 25; t++) await modeManager.update(2500 + t * 17);
    pressedActions.add('interact');
    await modeManager.update(3000);
    pressedActions.clear();
    expect(world._tacticalHudState?.interactionPrompt?.text).toContain('Ranger Lyra');

    // 7. Ascend Sky Spire portal near (14, 3) after defeating Iron Sentinel
    avatar.pos.x = 14;
    avatar.pos.y = 3;
    for (let t = 0; t < 25; t++) await modeManager.update(3500 + t * 17);
    pressedActions.add('interact');
    await modeManager.update(4000);
    pressedActions.clear();
    await new Promise(r => setTimeout(r, 30));
    expect(world.loadZoneFromZip).toHaveBeenCalledWith('sky_spire', zip, false, null);
  });
});
