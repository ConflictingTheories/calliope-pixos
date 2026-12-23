/*
 * PixoSpritz — Wave 2 Pre-Launch Audit Engine Performance & Cleanup Regression Tests
 */
import { describe, it, expect, vi } from 'vitest';
import Zone from '../src/engine/core/scene/Zone.js';
import { ensureZoneCellBuffers } from '../src/engine/core/scene/ZoneMeshBuilder.js';
import { Camera } from '../src/engine/core/render/CameraManager.js';
import ShadowManager from '../src/engine/core/render/ShadowManager.js';
import ParticleManager from '../src/engine/core/render/ParticleManager.js';
import EffectManager from '../src/engine/core/render/EffectManager.js';
import RenderManager from '../src/engine/core/render/RenderManager.js';
import { resolveAtmosphereConfig } from '../src/engine/core/scene/atmospherePresets.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import World from '../src/engine/core/scene/World.js';

describe('Wave 2 Engine Performance & Cleanup Regressions', () => {
  it('C5: Zone.onTilesetDefinitionLoaded creates zero eager per-tile VBOs; ensureZoneCellBuffers builds lazily', () => {
    const createBuffer = vi.fn(() => ({ numItems: 6 }));
    const engine = {
      gl: {
        STATIC_DRAW: 35044,
        ARRAY_BUFFER: 34962,
        FLOAT: 5126,
        createBuffer: () => ({}),
        bindBuffer: () => {},
        bufferData: () => {},
      },
      renderManager: { createBuffer },
    };
    const world = { engine };
    const zone = new Zone('perf_zone', world);
    zone.size = [4, 4];
    zone.bounds = [0, 0, 4, 4];
    zone.cells = Array.from({ length: 16 }, () => ['flat', 'grass', 0]);
    zone.tileset = {
      getWalkability: () => 15,
      getTileVertices: () => [0, 0, 0, 1, 0, 0, 1, 1, 0],
      getTileTexCoords: () => [0, 0, 1, 0, 1, 1],
      getTileTexCoordsForSide: () => [0, 0, 1, 0, 1, 1],
      texture: {},
    };
    zone.onTilesetDefinitionLoaded();

    expect(zone.cellVertexPosBuf).toBeNull();
    expect(zone.cellVertexTexBuf).toBeNull();
    expect(zone.walkability.length).toBe(16);
    expect(zone.cellPickingId.length).toBe(4);

    createBuffer.mockClear();
    ensureZoneCellBuffers(zone);
    expect(zone.cellVertexPosBuf).toHaveLength(4);
    expect(zone.cellVertexTexBuf).toHaveLength(4);
    expect(createBuffer).toHaveBeenCalledTimes(32); // 16 pos + 16 tex lazily
  });

  it('H2: Camera reuses uViewMat, changeAngle rotates yaw, and follow lerp is dt-independent', () => {
    const cam = new Camera({ engine: {} });
    const matRef = cam.uViewMat;
    cam.setCamera(1 / 60);
    expect(cam.uViewMat).toBe(matRef);

    const beforeYaw = cam.getYawDeg();
    cam.changeAngle(15);
    expect(cam.getYawDeg()).toBeCloseTo(beforeYaw + 15, 3);

    // Follow lerp: 1 step at 60Hz ≈ 2 steps at 120Hz
    const makeFollowCam = () => {
      const target = { id: 'p', removed: false, pos: { x: 10, y: 0, z: 0 } };
      const world = { currentZone: { getSpriteById: () => target, spriteList: [target] } };
      const c = new Camera({ engine: { world } });
      c.mode = 'follow';
      c.followTarget = target;
      c.cameraPosition.x = 0;
      c.cameraPosition.y = 0;
      c.cameraPosition.z = -1;
      return c;
    };
    const cam60 = makeFollowCam();
    cam60.setCamera(1 / 60);

    const cam120 = makeFollowCam();
    cam120.setCamera(1 / 120);
    cam120.setCamera(1 / 120);

    expect(cam120.cameraPosition.x).toBeCloseTo(cam60.cameraPosition.x, 4);
  });

  it('H3: ShadowManager.computeCascadeMatrices caches unchanged inputs', () => {
    const sm = new ShadowManager({
      engine: {},
      atmosphere: { sunDirection: [0.4, -0.5, 0.75] },
      camera: { lookAtTarget: { x: 2, y: 3, z: 0 } },
    });
    sm.configure({ cascades: 2, cascadeSplitRatio: 0.35, frustumHalfSize: 20 });
    const first = sm.computeCascadeMatrices();
    const second = sm.computeCascadeMatrices();
    expect(second).toBe(first);

    // Changing center invalidates cache
    const third = sm.computeCascadeMatrices([0.4, -0.5, 0.75], [8, 3, 0], 20);
    expect(third).not.toBe(first);
  });

  it('H4: ParticleManager preallocates GPU storage and uploads with bufferSubData', () => {
    const bufferData = vi.fn();
    const bufferSubData = vi.fn();
    const gl = {
      ARRAY_BUFFER: 34962,
      DYNAMIC_DRAW: 35048,
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData,
      bufferSubData,
    };
    const pm = new ParticleManager({ engine: { gl } });
    pm.initInstancedBuffers();
    expect(bufferData).toHaveBeenCalledTimes(3);

    bufferData.mockClear();
    pm.updateInstanceBuffers([
      { pos: [1, 2, 3], color: [1, 1, 1], size: 1, age: 0, life: 1, blendMode: 'additive' },
    ]);
    expect(bufferSubData).toHaveBeenCalledTimes(3);
    expect(bufferData).not.toHaveBeenCalled();

    // Additive-only particles skip _sortBackToFront
    const sortSpy = vi.spyOn(pm, '_sortBackToFront');
    pm.renderManager = {
      particleShaderProgram: {
        aVertexPosition: 0,
        aTextureCoord: 1,
        aInstancePosition: 2,
        aInstanceColor: 3,
        aInstanceSize: 4,
      },
      bindBuffer: () => {},
    };
    pm.engine.gl = {
      ...gl,
      BLEND: 3042,
      SRC_ALPHA: 770,
      ONE: 1,
      ONE_MINUS_SRC_ALPHA: 771,
      TRIANGLES: 4,
      disableVertexAttribArray: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      vertexAttribDivisor: () => {},
      useProgram: () => {},
      enable: () => {},
      depthMask: () => {},
      blendFunc: () => {},
      drawArraysInstanced: () => {},
    };
    pm.particles = [
      { pos: [0, 0, 0], color: [1, 1, 1], size: 1, age: 0, life: 1, blendMode: 'additive' },
      { pos: [1, 0, 0], color: [1, 1, 1], size: 1, age: 0, life: 1, blendMode: 'additive' },
    ];
    pm.renderInstanced();
    expect(sortSpy).not.toHaveBeenCalled();
  });

  it('H4: EffectManager.getEffectProgram returns compiled/lazy programs and integrates with RenderManager.precacheShaders', () => {
    const rm = new RenderManager({ viewport: { width: 640, height: 360 } });
    const em = new EffectManager(rm);
    em.gl = {};
    em.registry = { customFx: { vs: '', fs: '' } };
    em.programs = {};
    em._compileProgram = vi.fn(id => ({ id }));
    rm.effectManager = em;

    const warmed = rm.precacheShaders(['customFx']);
    expect(warmed).toEqual(['customFx']);
    expect(em.getEffectProgram('customFx')).toEqual({ id: 'customFx' });
    expect(em._compileProgram).toHaveBeenCalledTimes(1);
  });

  it('C10-4: resolveAtmosphereConfig normalizes map.schema.json atmosphere aliases without overriding canonical keys', () => {
    const normalized = resolveAtmosphereConfig({
      sunDir: [0, 1, 1],
      skyColor: [0.1, 0.2, 0.3],
      groundColor: [0.4, 0.5, 0.6],
      rimColor: [0.7, 0.8, 0.9],
      rimIntensity: 0.42,
    });
    expect(normalized.sunDirection).toEqual([0, 1, 1]);
    expect(normalized.skyAmbient).toEqual([0.1, 0.2, 0.3]);
    expect(normalized.groundAmbient).toEqual([0.4, 0.5, 0.6]);
    expect(normalized.rimLightColor).toEqual([0.7, 0.8, 0.9]);
    expect(normalized.rimLightStrength).toBe(0.42);

    const canonicalWins = resolveAtmosphereConfig({
      sunDir: [0, 0, 1],
      sunDirection: [1, 0, 0],
    });
    expect(canonicalWins.sunDirection).toEqual([1, 0, 0]);
  });

  it('H9: InputManager caches merged mode actions and invalidates on setModeMappings', () => {
    const im = new InputManager({});
    im.setModeMappings('default', { actions: { move_up: { keyboard: 'w' } } });
    im.setModeMappings('explore', { actions: { interact: { keyboard: 'k' } } });

    const first = im._getMergedActions('explore');
    const second = im._getMergedActions('explore');
    expect(second).toBe(first);
    expect(first.move_up.keyboard).toBe('w');
    expect(first.interact.keyboard).toBe('k');

    im.setModeMappings('explore', { actions: { interact: { keyboard: 'e' } } });
    const third = im._getMergedActions('explore');
    expect(third).not.toBe(first);
    expect(third.interact.keyboard).toBe('e');
  });

  it('H9: World.processBehaviorHooks reuses cached _behaviorCtx across frames', () => {
    const world = new World({ engine: {} }, 'perf_world');
    world.behaviorManager = { triggerHook: vi.fn(async () => {}) };
    world.avatarManager = { avatar: { currentMap: 'z1', pos: [0, 0, 0] } };
    world.zoneDict.z1 = { spriteList: [] };

    world.processBehaviorHooks(16);
    const ctx1 = world._behaviorCtx;
    world.processBehaviorHooks(32);
    const ctx2 = world._behaviorCtx;

    expect(ctx1).toBeTruthy();
    expect(ctx2).toBe(ctx1);
  });

  it('sorts entities back-to-front by view-space depth across camera yaw 0/90/180 while respecting sortLayer', async () => {
    const { ensureSortedByLayerAndDepth } =
      await import('../src/engine/core/scene/zone/ZoneRenderer.js');
    const makeItems = () => [
      { id: 'north', sortLayer: 'character', pos: { x: 0, y: 1, z: 0 } },
      { id: 'south', sortLayer: 'character', pos: { x: 0, y: 5, z: 0 } },
      { id: 'bg', sortLayer: 'background', pos: { x: 0, y: 100, z: 0 } },
    ];
    // View Z axis pointing +Y (camera looking north -> +Y is closer)
    const matNorth = new Float32Array(16);
    matNorth[6] = 1;
    const listN = makeItems();
    ensureSortedByLayerAndDepth(listN, matNorth);
    expect(listN.map(i => i.id)).toEqual(['bg', 'north', 'south']);

    // View Z axis pointing -Y (camera rotated 180 deg -> +Y is farther)
    const matSouth = new Float32Array(16);
    matSouth[6] = -1;
    const listS = makeItems();
    ensureSortedByLayerAndDepth(listS, matSouth);
    expect(listS.map(i => i.id)).toEqual(['bg', 'south', 'north']);

    // View Z axis pointing +X (camera rotated 90 deg)
    const matEast = new Float32Array(16);
    matEast[2] = 1;
    const listE = [
      { id: 'west', sortLayer: 'default', pos: { x: 2, y: 0, z: 0 } },
      { id: 'east', sortLayer: 'default', pos: { x: 8, y: 0, z: 0 } },
    ];
    ensureSortedByLayerAndDepth(listE, matEast);
    expect(listE.map(i => i.id)).toEqual(['west', 'east']);
  });
});
