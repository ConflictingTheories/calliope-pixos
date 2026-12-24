// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Direction } from '../src/engine/utils/enums.js';
import { createRenderBindings } from '../src/engine/scripting/bindings/cameraVfxBindings.js';

describe('8-Way Camera-Locked Tile Movement Basis', () => {
  it('maps inputs directly along tile axes when camera is facing North (0°)', () => {
    expect(Direction.resolveMovementVector(0, -1, 'tile', 'N', 0, true)).toEqual([0, -1]);
    expect(Direction.resolveMovementVector(1, -1, 'tile', 'N', 0, true)).toEqual([1, -1]);
    expect(Direction.resolveMovementVector(1, 0, 'tile', 'N', 0, true)).toEqual([1, 0]);
    expect(Direction.resolveMovementVector(0, 1, 'tile', 'N', 0, true)).toEqual([0, 1]);
  });

  it('rotates movement intuitively with 90° and 180° camera rotation while staying tile-locked', () => {
    // Camera rotated +90° (facing W): Up -> W, Right -> N, Up+Right -> NW
    expect(Direction.resolveMovementVector(0, -1, 'tile', 'W', 90, true)).toEqual([-1, 0]);
    expect(Direction.resolveMovementVector(1, 0, 'tile', 'W', 90, true)).toEqual([0, -1]);
    expect(Direction.resolveMovementVector(1, -1, 'tile', 'W', 90, true)).toEqual([-1, -1]);

    // Camera rotated +180° (facing S): Up -> S, Right -> W
    expect(Direction.resolveMovementVector(0, -1, 'tile', 'S', 180, true)).toEqual([0, 1]);
    expect(Direction.resolveMovementVector(1, 0, 'tile', 'S', 180, true)).toEqual([-1, 0]);
  });

  it('locks oblique camera angles (32°, 45°) to the nearest 8-way octant so movement never drifts off-tile', () => {
    for (const yaw of [32, 45, 58]) {
      // Nearest octant is 45° (NW):
      // Up -> NW (-1, -1), Up+Right -> N (0, -1), Right -> NE (1, -1), Down -> SE (1, 1)
      expect(Direction.resolveMovementVector(0, -1, 'tile', 'NW', yaw, true)).toEqual([-1, -1]);
      expect(Direction.resolveMovementVector(1, -1, 'tile', 'NW', yaw, true)).toEqual([0, -1]);
      expect(Direction.resolveMovementVector(1, 0, 'tile', 'NW', yaw, true)).toEqual([1, -1]);
      expect(Direction.resolveMovementVector(0, 1, 'tile', 'NW', yaw, true)).toEqual([1, 1]);
    }
  });

  it('snaps camera basis to 90° cardinals when diagonals are disabled (4-way mode)', () => {
    // 30° snaps to 0° (N); 70° snaps to 90° (W)
    expect(Direction.resolveMovementVector(0, -1, 'tile', 'N', 30, false)).toEqual([0, -1]);
    expect(Direction.resolveMovementVector(1, 0, 'tile', 'N', 30, false)).toEqual([1, 0]);
    expect(Direction.resolveMovementVector(0, -1, 'tile', 'W', 70, false)).toEqual([-1, 0]);
    expect(Direction.resolveMovementVector(1, 0, 'tile', 'W', 70, false)).toEqual([0, -1]);
  });

  it('preserves continuous rotation when basis is set to camera', () => {
    const [wx, wy] = Direction.resolveMovementVector(0, -1, 'camera', 'N', 30, true);
    expect(wx).toBeCloseTo(-0.5, 4);
    expect(wy).toBeCloseTo(-Math.sqrt(3) / 2, 4);
  });

  it('exposes 8-way camera-locked tile vectors through pixos.camera_move_relative', () => {
    let yaw = 32;
    const engine = {
      spritz: {
        manifest: {
          settings: {
            movement: { mode: 'snap-to-tile', basis: 'tile', diagonals: true, speed: 3.5 },
          },
        },
        world: { currentZone: {} },
      },
      renderManager: {
        camera: {
          cameraDir: 'NW',
          getEffectiveYawDeg: () => yaw,
        },
      },
    };
    const bindings = createRenderBindings({
      engine,
      toPlainVal: v => v,
      toLuaVal: v => v,
    });

    // At 32° (snaps to 45° NW): Up -> NW tile diagonal (-1, -1) with unit fx/fy
    const up = bindings.camera_move_relative(0, -1);
    expect(up.x).toBe(-1);
    expect(up.y).toBe(-1);
    expect(up.fx).toBeCloseTo(-Math.SQRT1_2, 4);
    expect(up.fy).toBeCloseTo(-Math.SQRT1_2, 4);

    // Up+Right -> exact North tile step (0, -1)
    const upRight = bindings.camera_move_relative(1, -1);
    expect(upRight.x).toBe(0);
    expect(upRight.y).toBe(-1);
    expect(upRight.fx).toBeCloseTo(0, 4);
    expect(upRight.fy).toBeCloseTo(-1, 4);

    // Rotate camera to 90° (W): Up -> exact West (-1, 0)
    yaw = 90;
    const upWest = bindings.camera_move_relative(0, -1);
    expect(upWest.x).toBe(-1);
    expect(upWest.y).toBe(0);
    expect(upWest.fx).toBeCloseTo(-1, 4);
    expect(upWest.fy).toBeCloseTo(0, 4);

    // Rotate camera to 180° (S): Up -> exact South (0, +1)
    yaw = 180;
    const upSouth = bindings.camera_move_relative(0, -1);
    expect(upSouth.x).toBe(0);
    expect(upSouth.y).toBe(1);
    expect(upSouth.fx).toBeCloseTo(0, 4);
    expect(upSouth.fy).toBeCloseTo(1, 4);
  });

  it('reverses Up movement when a real Camera rotates 180° via orbitBy or snapYaw inside PixoScript', async () => {
    const { Camera } = await import('../src/engine/core/render/camera/CameraManager.js');
    const PixoScriptInterpreter = (await import('../src/engine/scripting/PixoScriptInterpreter.js'))
      .default;

    const cam = new Camera({});
    cam.setCamera();

    const sprite = {
      id: 'avatar',
      pos: { x: 10, y: 10, z: 0 },
      facing: 'S',
      setFacing(f) {
        this.facing = f;
      },
      playAnimation() {},
    };
    const zone = {
      id: 'test',
      getSpriteById: id => (id === 'avatar' ? sprite : null),
      isWalkable: () => true,
      getHeight: () => 0,
    };
    const world = {
      currentZone: zone,
      spriteDict: { avatar: sprite },
    };
    const engine = {
      spritz: {
        manifest: {
          settings: {
            movement: { mode: 'free-roam', basis: 'tile', diagonals: true, speed: 3.5 },
          },
        },
        world,
      },
      world,
      renderManager: { camera: cam },
    };

    const interp = new PixoScriptInterpreter(engine);
    interp.setScope({ zone, map: zone });
    interp.initLibrary();

    const stepUpLua = `
      local dx, dy = 0, -1
      local rel = pixos.camera_move_relative(dx, dy)
      local rfx = (rel and pixos.from(rel, 'fx')) or dx
      local rfy = (rel and pixos.from(rel, 'fy')) or dy
      local mag = math.sqrt(rfx * rfx + rfy * rfy)
      if mag > 0.001 then
        pixos.move_sprite('avatar', (rfx / mag) * 1.0, (rfy / mag) * 1.0)
      end
    `;

    // 1. Initial (yaw = 0°): Up moves North (y decreases: 10 -> 9)
    await interp.run(stepUpLua, { sync: true });
    expect(sprite.pos.y).toBeCloseTo(9, 4);

    // 2. Orbit camera 180°: Up must move South (y increases: 9 -> 10)
    cam.orbitBy(180, 0);
    await interp.run(stepUpLua, { sync: true });
    expect(sprite.pos.y).toBeCloseTo(10, 4);

    // 3. Snap camera yaw back 180° via snapYaw(90) x 2 + setCamera frames: Up moves North again (10 -> 9)
    cam.snapYaw(90);
    cam.snapYaw(90);
    for (let i = 0; i < 60; i++) cam.setCamera();
    await interp.run(stepUpLua, { sync: true });
    expect(sprite.pos.y).toBeCloseTo(9, 4);
  });

  it('snaps strictly tile-to-tile in snap-to-tile mode across 0°, 32°/45°, and 180° camera rotations', async () => {
    const { Camera } = await import('../src/engine/core/render/camera/CameraManager.js');
    const Sprite = (await import('../src/engine/core/scene/Sprite.js')).default;
    const PixoScriptInterpreter = (await import('../src/engine/scripting/PixoScriptInterpreter.js'))
      .default;

    const cam = new Camera({});
    cam.setCamera();

    const zone = {
      id: 'grid-test',
      isWalkable: () => true,
      getHeight: () => 0,
    };
    const engine = {
      timer: { deltaTime: 16.67 },
      spritz: {
        manifest: {
          settings: {
            movement: { mode: 'snap-to-tile', basis: 'tile', diagonals: true, speed: 4.0 },
          },
        },
        world: { currentZone: zone, spriteDict: {} },
      },
      renderManager: { camera: cam },
    };
    engine.world = engine.spritz.world;

    const avatar = new Sprite(engine);
    avatar.id = 'avatar';
    avatar.loaded = true;
    avatar.zone = zone;
    avatar.pos.x = 10;
    avatar.pos.y = 10;
    avatar.pos.z = 0;
    zone.avatar = avatar;
    zone.getSpriteById = id => (id === 'avatar' ? avatar : null);
    engine.spritz.world.spriteDict.avatar = avatar;

    const interp = new PixoScriptInterpreter(engine);
    interp.setScope({ zone, map: zone });
    interp.initLibrary();

    const stepUpLua = `
      local dx, dy = 0, -1
      local rel = pixos.camera_move_relative(dx, dy)
      local rfx = (rel and pixos.from(rel, 'fx')) or dx
      local rfy = (rel and pixos.from(rel, 'fy')) or dy
      local mag = math.sqrt(rfx * rfx + rfy * rfy)
      if mag > 0.001 then
        pixos.move_sprite('avatar', (rfx / mag) * 0.08, (rfy / mag) * 0.08)
      end
    `;

    // 1. Yaw = 0° (N): single tap initiates a full discrete tile step (10,10) -> exact (10,9)
    await interp.run(stepUpLua, { sync: true });
    expect(avatar._tileStep).toBeTruthy();
    expect(avatar.pos.y).toBeLessThan(10); // immediate start
    for (let i = 0; i < 30; i++) avatar.tickOuter(i * 16.67);
    expect(avatar._tileStep).toBeNull();
    expect(avatar.pos.x).toBe(10);
    expect(avatar.pos.y).toBe(9);

    // 2. Yaw = 32° (locks to 45° NW octant): Up steps diagonally onto exact tile (9,8)
    cam.orbitBy(32, 0);
    await interp.run(stepUpLua, { sync: true });
    for (let i = 0; i < 40; i++) avatar.tickOuter(i * 16.67);
    expect(avatar._tileStep).toBeNull();
    expect(avatar.pos.x).toBe(9);
    expect(avatar.pos.y).toBe(8);

    // 3. Yaw = 180° (S): Up steps South onto exact tile (9,9)
    cam.setAngles(180, 42, 16.5, 0);
    await interp.run(stepUpLua, { sync: true });
    for (let i = 0; i < 30; i++) avatar.tickOuter(i * 16.67);
    expect(avatar._tileStep).toBeNull();
    expect(avatar.pos.x).toBe(9);
    expect(avatar.pos.y).toBe(9);
  });
});
