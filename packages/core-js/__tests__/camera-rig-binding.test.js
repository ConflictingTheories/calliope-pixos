import { describe, it, expect, vi } from 'vitest';
import { Camera } from '../src/engine/core/render/camera/CameraManager.js';
import CameraEffects from '../src/engine/core/render/camera/CameraEffects.js';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import { createRenderBindings } from '../src/engine/scripting/bindings/cameraVfxBindings.js';
import { perspective } from '../src/engine/utils/math/matrix4.js';

/**
 * Helper: build the exact projection matrix used by RenderManager.initProjection(),
 * including the clip-Y inversion (uProjMat[5] *= -1) so screen +Y is down.
 */
function makeEngineProjection(fovDeg = 45, aspect = 16 / 9) {
  const proj = perspective((fovDeg * Math.PI) / 180, aspect, 0.1, 250);
  proj[5] *= -1;
  return proj;
}

/**
 * Project a world point [x, y, z] through viewMat and projMat to NDC [ndcX, ndcY, ndcZ].
 */
function projectWorldPoint(viewMat, projMat, [x, y, z]) {
  const vx = viewMat[0] * x + viewMat[4] * y + viewMat[8] * z + viewMat[12];
  const vy = viewMat[1] * x + viewMat[5] * y + viewMat[9] * z + viewMat[13];
  const vz = viewMat[2] * x + viewMat[6] * y + viewMat[10] * z + viewMat[14];
  const vw = viewMat[3] * x + viewMat[7] * y + viewMat[11] * z + viewMat[15];

  const cx = projMat[0] * vx + projMat[4] * vy + projMat[8] * vz + projMat[12] * vw;
  const cy = projMat[1] * vx + projMat[5] * vy + projMat[9] * vz + projMat[13] * vw;
  const cz = projMat[2] * vx + projMat[6] * vy + projMat[10] * vz + projMat[14] * vw;
  const cw = projMat[3] * vx + projMat[7] * vy + projMat[11] * vz + projMat[15] * vw;

  return [cx / cw, cy / cw, cz / cw];
}

function createHarness(sprites = {}) {
  const spriteMap = {
    avatar: { id: 'avatar', pos: { x: 8, y: 8, z: 0 } },
    ...sprites,
  };
  const zone = {
    getSpriteById: id => spriteMap[id] || null,
    spriteDict: spriteMap,
  };
  const world = {
    currentZone: zone,
    spriteDict: spriteMap,
    _cameraTarget: null,
  };
  const renderManager = {
    uProjMat: makeEngineProjection(45),
    initProjection(fovDeg) {
      this.uProjMat = makeEngineProjection(fovDeg);
    },
    camera: null,
    cameraEffects: null,
    effectManager: {
      applyEffect: vi.fn(),
      disableEffect: vi.fn(),
      tweenEffectParams: vi.fn(),
      clearEffects: vi.fn(),
    },
  };
  const engine = {
    spritz: { world },
    world,
    renderManager,
    inputManager: {
      keyboard: { activeCodes: [] },
    },
  };
  renderManager.engine = engine;
  const camera = new Camera(renderManager);
  const cameraEffects = new CameraEffects(camera);
  renderManager.camera = camera;
  renderManager.cameraEffects = cameraEffects;
  return { engine, world, zone, spriteMap, renderManager, camera, cameraEffects };
}

describe('Camera Rig, Projection Handedness & Binding', () => {
  it('maintains upright, non-mirrored projection (+X right, +Y down, +Z up) across all camera methods', () => {
    const { camera, renderManager } = createHarness();
    const target = [8, 8, -1];

    const assertUpright = label => {
      const proj = renderManager.uProjMat;
      const right = projectWorldPoint(camera.uViewMat, proj, [target[0] + 1, target[1], target[2]]);
      const down = projectWorldPoint(camera.uViewMat, proj, [target[0], target[1] + 1, target[2]]);
      const up = projectWorldPoint(camera.uViewMat, proj, [target[0], target[1], target[2] + 1]);
      expect(right[0], `${label}: +X should project right`).toBeGreaterThan(0);
      expect(down[1], `${label}: +Y should project down`).toBeLessThan(0);
      expect(up[1], `${label}: +Z should project up`).toBeGreaterThan(0);
    };

    camera.setCamera();
    assertUpright('setCamera');

    camera.updateViewFromAngles();
    assertUpright('updateViewFromAngles');

    camera.pushCutaway({ target, distance: 12, yaw: 0, pitch: 38, durationMs: 0 });
    camera.updateRig(0.05);
    assertUpright('pushCutaway');
    camera.popCutaway(0);
    camera.updateRig(0.05);
    assertUpright('after popCutaway');

    camera.orbitBy(0, 5);
    assertUpright('orbitBy');

    camera.enableOrbitMode({ autoRotate: false, distance: 15 });
    camera.updateRig(0.016);
    assertUpright('orbitMode');
    camera.disableOrbitMode();

    camera.lookAt([8, 20, 12], target, [0, 0, 1]);
    assertUpright('lookAt');
  });

  it('strictly clamps extreme/NaN pitch, distance, and fov so camera never flips or traps', () => {
    const { camera } = createHarness();

    camera.setAngles(725, -50, -10, 0);
    expect(camera.getPitchDeg()).toBeGreaterThanOrEqual(5);
    expect(camera.cameraDistance).toBeGreaterThanOrEqual(3);

    camera.setAngles(0, 175, 500, 0);
    expect(camera.getPitchDeg()).toBeLessThanOrEqual(82);
    expect(camera.cameraDistance).toBeLessThanOrEqual(60);

    camera.setAngles(Number.NaN, Number.NaN, Number.NaN, 0);
    expect(Number.isFinite(camera.yaw)).toBe(true);
    expect(Number.isFinite(camera.pitch)).toBe(true);
    expect(Number.isFinite(camera.cameraDistance)).toBe(true);
  });

  it('defaults to fixed mode so WASD keys never hijack or flip gameplay camera', () => {
    const { camera, engine } = createHarness();
    expect(camera.mode).toBe('fixed');
    const before = { x: camera.cameraPosition.x, y: camera.cameraPosition.y, yaw: camera.yaw };

    engine.inputManager.keyboard.activeCodes = ['w', 'a', 'q', 'r'];
    camera.updateByMode();

    expect(camera.cameraPosition.x).toBe(before.x);
    expect(camera.cameraPosition.y).toBe(before.y);
    expect(camera.yaw).toBe(before.yaw);
  });

  it('auto-follows avatar by default, supports explicit bind/unbind, and survives 2.5HD & cutaways', () => {
    const { camera, spriteMap } = createHarness({
      orin: { id: 'orin', pos: { x: 14, y: 12, z: 1 } },
    });

    // Sane default: follows avatar automatically when neither bound nor explicitly unbound
    spriteMap.avatar.pos.x = 11;
    spriteMap.avatar.pos.y = 9;
    for (let i = 0; i < 40; i++) camera.setCamera();
    expect(camera.cameraTarget.x).toBeCloseTo(11, 1);
    expect(camera.cameraTarget.y).toBeCloseTo(9, 1);

    // Explicit bind survives 2.5HD preset and yaw snap
    camera.bindTarget('orin', { snap: true });
    expect(camera.getBoundTarget()).toBe('orin');
    expect(camera.cameraTarget.x).toBeCloseTo(14, 3);
    expect(camera.cameraTarget.y).toBeCloseTo(12, 3);

    camera.applyHD2DPreset();
    camera.snapYaw(90, 0);
    spriteMap.orin.pos.x = 18;
    spriteMap.orin.pos.y = 15;
    for (let i = 0; i < 40; i++) camera.setCamera();
    expect(camera.cameraTarget.x).toBeCloseTo(18, 1);
    expect(camera.cameraTarget.y).toBeCloseTo(15, 1);

    // Cutaway pauses follow; popCutaway returns to live bound character position
    camera.pushCutaway({ target: [2, 2, 0], distance: 9, durationMs: 0 });
    camera.updateRig(0.05);
    expect(camera.cameraTarget.x).toBeCloseTo(2, 2);
    spriteMap.orin.pos.x = 20;
    spriteMap.orin.pos.y = 16;
    camera.updateRig(0.016);
    expect(camera.cameraTarget.x).toBeCloseTo(2, 2); // still on cutaway

    camera.popCutaway(0);
    camera.updateRig(0.05);
    expect(camera.getBoundTarget()).toBe('orin');
    expect(camera.cameraTarget.x).toBeCloseTo(20, 1);
    expect(camera.cameraTarget.y).toBeCloseTo(16, 1);

    // Explicit unbind stops following
    camera.unbindTarget();
    expect(camera.getBoundTarget()).toBeNull();
    spriteMap.avatar.pos.x = 1;
    spriteMap.orin.pos.x = 1;
    for (let i = 0; i < 20; i++) camera.setCamera();
    expect(camera.cameraTarget.x).toBeCloseTo(20, 1);
  });

  it('CameraEffects zoom and shake are non-destructive to base camera distance and focus', () => {
    const { camera, cameraEffects } = createHarness();
    camera.setAngles(0, 42, 26, 0);
    camera.focusOn([10, 10, 0], { durationMs: 0 });

    cameraEffects.zoomTo(2.0, 0.5);
    for (let i = 0; i < 30; i++) cameraEffects.update(0.016);
    expect(cameraEffects.getZoomScale()).toBeCloseTo(2.0, 2);
    expect(camera.cameraDistance).toBeCloseTo(26, 3); // base distance untouched

    cameraEffects.startShake({ intensity: 0.6, duration: 0.5 });
    cameraEffects.update(0.05);
    cameraEffects.stopShake();
    cameraEffects.resetZoom();

    expect(cameraEffects.getZoomScale()).toBe(1.0);
    expect(camera.cameraDistance).toBeCloseTo(26, 3);
    expect(camera.cameraTarget.x).toBeCloseTo(10, 3);
    expect(camera.cameraTarget.y).toBeCloseTo(10, 3);
  });
});

describe('PxcPlayer Cutscene Camera Restoration', () => {
  it('automatically restores camera angles, zoom, shake, orbit, and bound character after cutscene without @camera reset', async () => {
    const { engine, camera, cameraEffects, spriteMap } = createHarness();
    camera.applyHD2DPreset();
    camera.bindTarget('avatar', { snap: true });
    const origDistance = camera.cameraDistance;
    const origPitch = camera.getPitchDeg();
    const origYaw = camera.getYawDeg();

    const player = new PxcPlayer(engine);
    await player.playCutscene(`
@mode live
@live3d on
@camera zoom [distance=9] [pitch=24] [duration=0]
@camera target=2,3,1 duration=0
@camera shake 0.5 500
@end
    `);

    // Finish restore tween (280ms -> step 4 x 0.1s)
    for (let i = 0; i < 5; i++) camera.updateRig(0.1);
    expect(camera._orbitMode).toBeNull();
    expect(camera._cutawayStack.length).toBe(0);
    expect(cameraEffects.isShaking()).toBe(false);
    expect(camera.getBoundTarget()).toBe('avatar');
    expect(camera.cameraDistance).toBeCloseTo(origDistance, 1);
    expect(camera.getPitchDeg()).toBeCloseTo(origPitch, 1);
    expect(camera.getYawDeg()).toBeCloseTo(origYaw, 1);
    expect(camera.cameraTarget.x).toBeCloseTo(spriteMap.avatar.pos.x, 1);
    expect(camera.cameraTarget.y).toBeCloseTo(spriteMap.avatar.pos.y, 1);
  });

  it('restores camera cleanly when a cutscene is skipped mid-flight', async () => {
    const { engine, camera } = createHarness();
    camera.bindTarget('avatar', { snap: true });
    camera.setAngles(0, 42, 18, 0);

    const player = new PxcPlayer(engine);
    const playPromise = player.playCutscene(`
@live3d on
@camera target=20,20,2 duration=0
@wait 2000
@end
    `);
    await new Promise(r => setTimeout(r, 20));
    player.skip();
    await playPromise;

    expect(camera._orbitMode).toBeNull();
    expect(camera._cutawayStack.length).toBe(0);
    expect(camera.getBoundTarget()).toBe('avatar');
    expect(camera.cameraTarget.x).toBeCloseTo(8, 1);
    expect(camera.cameraDistance).toBeCloseTo(18, 1);
  });

  it('preserves explicit @camera bind changes made during a cutscene while still clearing cutaways', async () => {
    const { engine, camera } = createHarness({
      vespera: { id: 'vespera', pos: { x: 15, y: 6, z: 1 } },
    });
    camera.bindTarget('avatar', { snap: true });

    const player = new PxcPlayer(engine);
    await player.playCutscene(`
@camera zoom [distance=10] [duration=0]
@camera bind vespera duration=0
@end
    `);
    for (let i = 0; i < 5; i++) camera.updateRig(0.1);

    expect(camera._cutawayStack.length).toBe(0);
    expect(camera.getBoundTarget()).toBe('vespera');
    expect(camera.cameraTarget.x).toBeCloseTo(15, 1);
    expect(camera.cameraTarget.y).toBeCloseTo(6, 1);
  });
});

describe('Explicit PixoScript Camera & VFX Bindings', () => {
  it('exposes camera_focus, camera_set_angle, camera_set_mode, camera_snapshot/restore, and positional VFX args', () => {
    const { engine, camera, renderManager } = createHarness({
      npc1: { id: 'npc1', pos: { x: 12, y: 14, z: 0 } },
    });
    const api = createRenderBindings({ engine, toPlainVal: v => v, toLuaVal: v => v });

    camera.bindTarget('avatar', { snap: true });
    const snap = api.camera_snapshot();

    api.camera_focus('npc1', { distance: 11, durationMs: 0 });
    expect(camera.cameraTarget.x).toBeCloseTo(12, 2);
    expect(camera.cameraDistance).toBeCloseTo(11, 2);

    api.camera_set_angle(90, 50, 14, 0);
    expect(camera.getYawDeg()).toBeCloseTo(90, 2);
    expect(camera.getPitchDeg()).toBeCloseTo(50, 2);
    expect(camera.cameraDistance).toBeCloseTo(14, 2);

    api.camera_set_mode('free');
    expect(camera.mode).toBe('free');

    api.camera_restore(snap, 0);
    expect(camera.mode).toBe('follow');
    expect(camera.getBoundTarget()).toBe('avatar');

    // Positional arguments for set_bloom, set_focal_shift, flash_screen
    api.set_bloom(0.5, 0.65, 2.2);
    expect(renderManager.effectManager.applyEffect).toHaveBeenCalledWith(
      'bloom',
      expect.objectContaining({ uIntensity: 0.5, uThreshold: 0.65, uRadius: 2.2 })
    );

    api.set_focal_shift(0.5, 0.25, 1.5);
    expect(renderManager.effectManager.applyEffect).toHaveBeenCalledWith(
      'focalShift',
      expect.objectContaining({ uFocusY: 0.5, uFocusRange: 0.25, uBlurAmount: 1.5 })
    );

    api.flash_screen(1, 0.9, 0.8, 180);
    expect(renderManager.effectManager.applyEffect).toHaveBeenCalledWith(
      'colorGrade',
      expect.objectContaining({ uFlashColor: [1, 0.9, 0.8] })
    );
  });
});
