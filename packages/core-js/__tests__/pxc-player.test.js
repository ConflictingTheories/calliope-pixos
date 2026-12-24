// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import { parsePxcBracket, parsePxcCommand } from '../src/engine/core/cutscene/PxcParser.js';
import CutsceneManager from '../src/engine/core/cutscene/CutsceneManager.js';
import { createCutsceneBindings } from '../src/engine/scripting/bindings/cutsceneBindings.js';
import PixelVfxOverlayRenderer from '../src/engine/core/render/effects/PixelVfxOverlayRenderer.js';
import World from '../src/engine/core/scene/World.js';

describe('PxcParser & PxcPlayer', () => {
  it('parses speaker metadata followed by a standalone multiline delimiter', () => {
    const player = new PxcPlayer(null);
    const events = player.parseScript(`*HERO: [cutin=size=large,expression=neutral]
"""
Another peaceful day in the village...
The sun rises over the mountains.
"""
wait 800`);

    expect(events[0]).toMatchObject({
      type: 'dialogue',
      actor: 'HERO',
      text: 'Another peaceful day in the village...\nThe sun rises over the mountains.',
      isCutin: true,
      meta: { cutin: 'size=large', expression: 'neutral' },
    });
    expect(events[1]).toMatchObject({ type: 'wait', duration: 800 });
  });

  it('preserves comma-separated numeric tuples and quoted commas in parsePxcBracket', () => {
    expect(parsePxcBracket('target=9.5,9.5,0.5,duration=900')).toEqual({
      target: '9.5,9.5,0.5',
      duration: 900,
    });
    expect(parsePxcBracket('label="Hello, world",fast,offset=-2.5')).toEqual({
      label: 'Hello, world',
      fast: true,
      offset: -2.5,
    });
  });

  it('parses @music and @sfx aliases and inline @camera target= key/values', () => {
    expect(parsePxcCommand('@music town_theme.ogg [volume=0.8]')).toMatchObject({
      type: 'audio',
      subcmd: 'play',
      target: 'town_theme.ogg',
      args: { volume: 0.8 },
    });
    expect(parsePxcCommand('@music stop [fadeOut=1.2]')).toMatchObject({
      type: 'audio',
      subcmd: 'stop',
      args: { fadeOut: 1.2 },
    });
    expect(parsePxcCommand('@sfx chime.wav')).toMatchObject({
      type: 'audio',
      subcmd: 'sfx',
      target: 'chime.wav',
    });
    expect(parsePxcCommand('@camera target=9.5,9.5,0.5 duration=900')).toMatchObject({
      type: 'camera',
      subcmd: 'target',
      args: { target: '9.5,9.5,0.5', duration: 900 },
    });
  });

  it('executes @camera target=... and @camera reset', async () => {
    const pushCutaway = vi.fn();
    const clearCutaways = vi.fn();
    const disableOrbitMode = vi.fn();
    const engine = {
      renderManager: {
        camera: { pushCutaway, clearCutaways, disableOrbitMode },
      },
    };
    const player = new PxcPlayer(engine);
    await player.playCutscene(`@camera target=9.5,9.5,0.5 duration=900
@camera reset`);

    expect(pushCutaway).toHaveBeenCalledWith({
      target: [9.5, 9.5, 0.5],
      durationMs: 900,
    });
    expect(clearCutaways).toHaveBeenCalled();
  });

  it('routes pixel transitions to playPixelTransition and warns on unknown transitions', async () => {
    const playPixelTransition = vi.fn().mockResolvedValue(undefined);
    const startTransition = vi.fn().mockResolvedValue(undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const engine = {
      playPixelTransition,
      renderManager: { startTransition },
    };
    const player = new PxcPlayer(engine);
    await player.playCutscene(`@transition iris_in [duration=400]
@transition swirl [duration=300]
@transition totally_unknown_fx [duration=200]`);

    expect(playPixelTransition).toHaveBeenCalledWith(
      'iris_wipe',
      expect.objectContaining({ direction: 'in', duration: 400 })
    );
    expect(startTransition).toHaveBeenCalledWith({
      effect: 'swirl',
      direction: 'out',
      duration: 300,
    });
    expect(startTransition).toHaveBeenCalledWith({
      effect: 'fade',
      direction: 'out',
      duration: 200,
    });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown transition effect'));
    warnSpy.mockRestore();
  });

  it('restores timeScale and disables live3d orbit mode on cleanup', async () => {
    const setTimeScale = vi.fn();
    const enableOrbitMode = vi.fn();
    const disableOrbitMode = vi.fn();
    const engine = {
      timeScale: 1.0,
      setTimeScale,
      renderManager: {
        camera: { enableOrbitMode, disableOrbitMode },
      },
    };
    const player = new PxcPlayer(engine);
    await player.playCutscene(`@timescale 0.25 1000
@live3d on`);

    expect(setTimeScale).toHaveBeenCalledWith(0.25, 1000);
    expect(setTimeScale).toHaveBeenLastCalledWith(1.0, 0);
    expect(enableOrbitMode).toHaveBeenCalled();
    expect(disableOrbitMode).toHaveBeenCalled();
  });

  it('cancels pending showChoice on skip() and warns when no choice UI is mounted', async () => {
    const clearPendingChoice = vi.fn();
    const world = {
      _dialogUIActive: true,
      setPendingChoice: vi.fn(),
      clearPendingChoice,
    };
    const player = new PxcPlayer({ spritz: { world } });
    const choicePromise = player.showChoice([{ text: 'Yes' }, { text: 'No' }]);
    player.skip();
    await expect(choicePromise).resolves.toBe(0);
    expect(clearPendingChoice).toHaveBeenCalledWith(0);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const headlessPlayer = new PxcPlayer({});
    await expect(headlessPlayer.showChoice([{ text: 'A' }, { text: 'B' }])).resolves.toBe(0);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('No choice UI mounted'), [
      'A',
      'B',
    ]);
    warnSpy.mockRestore();
  });

  it('parses @vfx without forced origin, supports targetId in @vfx and @damage, and runs inline .vfx.json timelines', async () => {
    const vfxNoCoords = parsePxcCommand('@vfx storm_fury');
    expect(vfxNoCoords.preset).toBe('storm_fury');
    expect(vfxNoCoords.x).toBeUndefined();
    expect(vfxNoCoords.y).toBeUndefined();

    const vfxTarget = parsePxcCommand('@vfx slash ifrit');
    expect(vfxTarget.preset).toBe('slash');
    expect(vfxTarget.targetId).toBe('ifrit');

    const dmgTarget = parsePxcCommand('@damage aurelion_boss 999999 [crit=true]');
    expect(dmgTarget).toMatchObject({
      type: 'damage',
      targetId: 'aurelion_boss',
      amount: '999999',
      kind: 'crit',
    });

    const playPixelVfx = vi.fn();
    const spawnPopup = vi.fn();
    const spr = { id: 'aurelion_boss', pos: { x: 9, y: 3, z: 0 } };
    const zone = { getSpriteById: id => (id === 'aurelion_boss' ? spr : null) };
    const engine = {
      playPixelVfx,
      hud: {
        damagePopups: { spawn: spawnPopup },
        setBackdrop: vi.fn(),
        setCutouts: vi.fn(),
      },
      spritz: { world: { currentZone: zone, spriteDict: { aurelion_boss: spr } } },
    };
    const player = new PxcPlayer(engine, {
      assetLoader: async p =>
        p === 'vfx/hellfire.vfx.json'
          ? JSON.stringify({
              id: 'hellfire',
              tracks: [
                { id: 't1', timeMs: 0, command: '@vfx', args: 'fire [x=5] [y=5]' },
                { id: 't2', timeMs: 0, command: '@damage', args: 'aurelion_boss 4850 [crit=true]' },
              ],
            })
          : null,
    });
    await player.playCutscene(`@vfx storm_fury
@vfx vfx/hellfire.vfx.json
@damage aurelion_boss 999999 [crit=true]`);

    expect(playPixelVfx).toHaveBeenCalledWith('storm_fury', { space: 'screen' });
    expect(playPixelVfx).toHaveBeenCalledWith('fire', { x: 5, y: 5, targetId: undefined });
    expect(spawnPopup).toHaveBeenCalledWith(9, 3, '999999', { type: 'crit' });
  });

  it('invokes play_cutscene opts.onEnd only after CutsceneManager.active becomes false', async () => {
    const engine = { uiFocus: { push: vi.fn(), pop: vi.fn() } };
    engine.cutsceneManager = new CutsceneManager(engine);
    const bindings = createCutsceneBindings({
      engine,
      envScope: {},
      toPlainVal: v => v,
      loadPackageText: async () => '@wait 5\n@end',
    });

    let activeInsideOnEnd = true;
    const onEnd = vi.fn(() => {
      activeInsideOnEnd = engine.cutsceneManager.isRunning();
    });
    await bindings.play_cutscene('cutscenes/test.pxc', { onEnd });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(activeInsideOnEnd).toBe(false);

    // Table-like options wrapper (mimics PixoScript Table passed from Lua)
    const tableLike = {
      get: k => (k === 'onEnd' ? onEnd : undefined),
    };
    const bindingsWithTable = createCutsceneBindings({
      engine,
      envScope: {},
      toPlainVal: v => v,
      loadPackageText: async () => '@wait 5\n@end',
    });
    await bindingsWithTable.play_cutscene('cutscenes/test.pxc', tableLike);
    expect(onEnd).toHaveBeenCalledTimes(2);
  });

  it('caches last-known world pos on killing blows and centers screen/missing-target VFX in PixelVfxOverlayRenderer', () => {
    const boss = { id: 'ifrit', pos: { x: 16, y: 7, z: 0 } };
    const zone = {
      getSpriteById: id => zone._sprites[id] || null,
      _sprites: { ifrit: boss },
    };
    const world = { currentZone: zone, spriteDict: { ifrit: boss } };
    const engine = {
      spritz: { world },
      projectWorldToScreen: vi.fn((wx, wy, wz, fw, fh) => ({
        x: wx * 10,
        y: wy * 10,
        visible: true,
        fw,
        fh,
      })),
    };
    const renderer = new PixelVfxOverlayRenderer(engine);

    const screenFx = renderer.playPixelVfx('slash', { space: 'screen' });
    const screenEntry = renderer.activeEffects[0];
    expect(screenFx).toBeDefined();
    const screenResolved = renderer.resolveAnchor(screenEntry, 320, 180);
    expect(screenResolved).toMatchObject({ x: 160, visible: true, projected: true });
    expect(screenResolved.y).toBeCloseTo(86.4, 4);

    renderer.playPixelVfx('ice', { targetId: 'ifrit' });
    const bossEntry = renderer.activeEffects[1];
    expect(renderer.resolveAnchor(bossEntry, 320, 180)).toMatchObject({
      x: 160,
      y: 70,
      projected: true,
    });

    // Simulate destroy_sprite('ifrit') mid-VFX; cached world position still resolves     delete zone._sprites.ifrit;
    delete world.spriteDict.ifrit;
    expect(renderer.resolveAnchor(bossEntry, 320, 180)).toMatchObject({
      x: 160,
      y: 70,
      projected: true,
    });

    // Completely missing target falls back to centered screen coordinates
    renderer.playPixelVfx('fire', { targetId: 'nonexistent' });
    const missingResolved = renderer.resolveAnchor(renderer.activeEffects[2], 320, 180);
    expect(missingResolved).toMatchObject({ x: 160, visible: true, projected: true });
    expect(missingResolved.y).toBeCloseTo(86.4, 4);
  });

  it('skips removed and invisible sprites during World proximity onInteract checks', () => {
    const triggerHook = vi.fn().mockResolvedValue(undefined);
    const engine = {
      isGameplayLocked: () => false,
      inputManager: { gamepad: { keyPressed: k => k === 'interact' } },
      _callbackManager: { emit: vi.fn() },
    };
    const fakeWorld = new World({ engine }, 'test-world');
    fakeWorld.avatarManager = {
      avatar: { id: 'avatar', currentMap: 'cavern', pos: { x: 15, y: 7 } },
    };
    fakeWorld.zoneDict = {
      cavern: {
        spriteList: [
          {
            id: 'ifrit',
            pos: { x: 16, y: 7 },
            removed: true,
            visible: false,
            scripts: { onInteract: 'sprite/ifrit_duel' },
          },
          {
            id: 'save_point',
            pos: { x: 14, y: 7 },
            visible: false,
            behaviors: { talk: true },
          },
        ],
      },
    };
    fakeWorld.portalManager = { getPortalAt: () => null };
    fakeWorld.behaviorManager = { triggerHook };

    fakeWorld.processBehaviorHooks(16.67);
    expect(triggerHook).not.toHaveBeenCalled();
  });

  it('allows Enter to skip typewriter text while PxcPlayer holds its own uiFocus lock, but blocks when a higher overlay sits on top', async () => {
    const { typeText } = await import('../src/engine/core/cutscene/handlers/dialogueHandlers.js');
    const { default: UiFocusManager } = await import('../src/engine/core/ui/UiFocusManager.js');

    const prevDoc = globalThis.document;
    const listeners = new Map();
    globalThis.document = {
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: type => listeners.delete(type),
    };

    try {
      const uiFocus = new UiFocusManager(null);
      const focusId = 'cutscene:pxc:test';
      uiFocus.push(focusId, { blocksGameplay: true, blocksPicker: true });

      const player = new PxcPlayer({ uiFocus });
      player._focusId = focusId;
      player.typewriterSpeed = 100;
      player.playbackMachine.send({ type: 'PLAY' });

      const full = 'A very long dramatic line of dialogue that should skip immediately.';
      const p1 = typeText(player, full);
      const onKey = listeners.get('keydown');
      expect(typeof onKey).toBe('function');

      // Higher overlay on top blocks skip
      uiFocus.push('menu:pause', { blocksGameplay: true, blocksPicker: true });
      onKey({ type: 'keydown', key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() });
      expect(player.displayedText).not.toBe(full);

      // Popping higher overlay restores skip even though cutscene still owns top lock
      uiFocus.pop('menu:pause');
      onKey({ type: 'keydown', key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() });
      await p1;
      expect(player.displayedText).toBe(full);
    } finally {
      globalThis.document = prevDoc;
    }
  });

  it('prevents camera follow/rig updates from fighting @camera rail on alternating frames', async () => {
    const { Camera } = await import('../src/engine/core/render/camera/CameraManager.js');
    const avatar = { id: 'avatar', pos: { x: 25, y: 25, z: 0 }, removed: false };
    const world = {
      currentZone: {
        getSpriteById: id => (id === 'avatar' ? avatar : null),
        spriteList: [avatar],
      },
      spriteDict: { avatar },
    };
    const engine = { spritz: { world }, renderManager: {} };
    const cam = new Camera({ engine });
    engine.renderManager.camera = cam;
    cam.bindTarget('avatar', { snap: true });
    expect(cam.mode).toBe('follow');

    const player = new PxcPlayer(engine);
    const sampledPositions = [];
    player.wait = async () => {
      // Simulate per-frame 60Hz camera updates running between 32ms rail steps
      const beforeX = cam.cameraPosition.x;
      cam.updateRig(1 / 60);
      cam.updateByMode();
      cam.setCamera(1 / 60);
      sampledPositions.push({ beforeX, afterX: cam.cameraPosition.x });
    };

    await player.playCutscene('@camera rail (1,5,1) (5,5,1) [duration=160]');

    expect(sampledPositions.length).toBeGreaterThan(2);
    for (const { beforeX, afterX } of sampledPositions) {
      expect(afterX).toBeCloseTo(beforeX, 5);
    }
    expect(cam._railActive).toBe(false);
    expect(cam.cameraPosition.x).toBeCloseTo(5, 3);
  });
});
