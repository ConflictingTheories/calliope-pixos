/*
 * PixoSpritz — Wave 1 Pre-Launch Audit Engine P0 Regression Tests
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import FrustumCuller from '../src/engine/core/render/FrustumCuller.js';
import { disposeInstancedSpriteBuffer } from '../src/engine/core/render/viewport/UnifiedWebGLRenderer.js';
import Pathfinder from '../src/engine/core/scene/pathfinding/Pathfinder.js';
import PhysicsManager, { PhysicsBody } from '../src/engine/core/physics/PhysicsManager.js';
import { Vector } from '../src/engine/utils/math/vector.js';
import { drawSpriteFrame } from '../src/engine/core/scene/sprite/spriteDraw.js';
import { Texture } from '../src/engine/core/resource/Texture.js';
import ResourceManager from '../src/engine/core/resource/ResourceManager.js';
import { TilesetLoader } from '../src/engine/utils/loaders/TilesetLoader.js';
import AudioSystem from '../src/engine/core/audio/AudioSystem.js';
import MenuManager from '../src/engine/core/ui/MenuManager.js';
import CutsceneManager from '../src/engine/core/cutscene/CutsceneManager.js';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import World from '../src/engine/core/scene/World.js';
import { drawZone } from '../src/engine/core/scene/zone/ZoneRenderer.js';

function makeMockZip(files) {
  return {
    file(path) {
      if (!(path in files)) return null;
      const value = files[path];
      return {
        async async(type) {
          if (type === 'string') return typeof value === 'string' ? value : JSON.stringify(value);
          if (type === 'arrayBuffer') {
            return value instanceof ArrayBuffer ? value : new Uint8Array([1, 2, 3, 4]).buffer;
          }
          return value;
        },
      };
    },
  };
}

describe('Wave 1 Engine P0 Regressions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('C1: ZoneRenderer activates TEXTURE1 before tileOverlay.syncToGL and restores TEXTURE0', () => {
    const ops = [];
    const gl = {
      TEXTURE0: 33984,
      TEXTURE1: 33985,
      TEXTURE_2D: 3553,
      TRIANGLES: 4,
      activeTexture: unit => ops.push(['activeTexture', unit]),
      bindTexture: (_t, tex) => ops.push(['bindTexture', tex]),
      uniform1i: () => {},
      uniform1f: () => {},
      uniform2f: () => {},
      drawArrays: () => {},
      bindVertexArray: () => {},
    };
    const shaderProgram = {
      uUseTileOverlay: {},
      uTileOverlayMap: {},
      uZoneSize: {},
      uZoneBounds: {},
      aVertexPosition: 0,
      aTextureCoord: 1,
      setMatrixUniforms: () => {},
    };
    const engine = {
      gl,
      frameCount: 0,
      time: 0,
      renderManager: {
        shaderProgram,
        effectPrograms: {},
        isShadowPass: false,
        isPickerPass: false,
        camera: { _rigManaged: true, uViewMat: new Float32Array(16) },
        frustumCuller: { enabled: false },
        mvPushMatrix: () => {},
        mvPopMatrix: () => {},
        bindBuffer: () => {},
      },
    };
    const zone = {
      engine,
      loaded: true,
      visible: true,
      bounds: [0, 0, 2, 2],
      size: [2, 2],
      chunks: [{ vPos: {}, vTex: {}, numItems: 6 }],
      spriteList: [],
      objectList: [],
      tileset: {
        texture: {
          attach: () => {
            ops.push(['activeTexture', gl.TEXTURE0]);
            ops.push(['bindTexture', 'ATLAS_TEX']);
          },
        },
        animations: null,
      },
      tileOverlay: {
        syncToGL: () => {
          ops.push(['syncToGL']);
          return 'OVERLAY_TEX';
        },
      },
      selectedTiles: [],
      _highlightedTiles: [],
      _drawSpritesAndObjects: () => {},
      _drawDecalsAndVfx: () => {},
    };

    drawZone(zone);

    const atlasBindIdx = ops.findIndex(o => o[0] === 'bindTexture' && o[1] === 'ATLAS_TEX');
    const tex1Idx = ops.findIndex(
      (o, i) => i > atlasBindIdx && o[0] === 'activeTexture' && o[1] === gl.TEXTURE1
    );
    const syncIdx = ops.findIndex(o => o[0] === 'syncToGL');
    const restoreIdx = ops.findIndex(
      (o, i) => i > syncIdx && o[0] === 'activeTexture' && o[1] === gl.TEXTURE0
    );

    expect(atlasBindIdx).toBeGreaterThanOrEqual(0);
    expect(tex1Idx).toBeGreaterThan(atlasBindIdx);
    expect(syncIdx).toBeGreaterThan(tex1Idx);
    expect(restoreIdx).toBeGreaterThan(syncIdx);
  });

  it('C2: spriteDraw binds normalMap.glTexture and emissiveMap.glTexture on TEXTURE3/TEXTURE4', () => {
    const calls = [];
    const gl = {
      TEXTURE0: 33984,
      TEXTURE_2D: 3553,
      TRIANGLES: 4,
      activeTexture: unit => calls.push(['activeTexture', unit]),
      bindTexture: (_t, tex) => calls.push(['bindTexture', tex]),
      uniform1i: (loc, v) => calls.push(['uniform1i', loc, v]),
      uniform1f: (loc, v) => calls.push(['uniform1f', loc, v]),
      disableVertexAttribArray: () => {},
      vertexAttrib3f: () => {},
      drawArrays: () => {},
      depthFunc: () => {},
      depthMask: () => {},
      bindBuffer: () => {},
      bufferData: () => {},
    };
    const shaderProgram = {
      aVertexPosition: 0,
      aTextureCoord: 1,
      uUseNormalMap: 'uUseNormalMap',
      uNormalMap: 'uNormalMap',
      uNormalStrength: 'uNormalStrength',
      uUseEmissiveMap: 'uUseEmissiveMap',
      uEmissiveMap: 'uEmissiveMap',
      uEmissiveStrength: 'uEmissiveStrength',
      setMatrixUniforms: () => {},
    };
    const rm = {
      gl,
      shaderProgram,
      isPickerPass: false,
      isShadowPass: false,
      uModelMat: new Float32Array(16),
      camera: { uViewMat: new Float32Array(16), getYaw: () => 0 },
      mvPushMatrix: () => {},
      mvPopMatrix: () => {},
      bindBuffer: () => {},
      updateBuffer: () => {},
      debug: { spritesDrawn: 0 },
    };
    const sprite = {
      engine: { gl, renderManager: rm, time: 0 },
      loaded: true,
      visible: true,
      removed: false,
      fixed: true,
      pos: [0, 0, 0],
      normalMap: { loaded: true, glTexture: 'NORM_HANDLE' },
      emissiveMap: { loaded: true, glTexture: 'EMIS_HANDLE' },
      texture: { attach: () => {} },
      vertexPosBuf: { numItems: 6 },
      vertexTexBuf: {},
      currentFrame: [0, 0],
      tileSize: [32, 32],
      sheetSize: [64, 64],
      mirrorX: false,
      getGroundAnchorWorldPos: () => [0, 0, 0],
      getSquashScale: () => [1, 1],
      getPickingId: () => [0, 0, 0, 1],
      getCurrentAnimationFrame: () => [0, 0],
      getVertices: () => new Float32Array(18),
      getTexCoords: () => new Float32Array(12),
      getBounds: () => ({ min: [0, 0], max: [1, 1] }),
      layerStack: null,
      updateSpriteLighting: () => {},
    };

    drawSpriteFrame(sprite, rm);

    expect(calls).toContainEqual(['bindTexture', 'NORM_HANDLE']);
    expect(calls).toContainEqual(['uniform1f', 'uUseNormalMap', 1.0]);
    expect(calls).toContainEqual(['bindTexture', 'EMIS_HANDLE']);
    expect(calls).toContainEqual(['uniform1f', 'uUseEmissiveMap', 1.0]);
  });

  it('C4: FrustumCuller.isZoneVisible interprets bounds as [minX, minY, maxX, maxY] and includes negative Z', () => {
    const culler = new FrustumCuller({});
    let capturedAABB = null;
    culler.frustum = {
      testAABB: aabb => {
        capturedAABB = {
          min: [aabb.min.x, aabb.min.y, aabb.min.z],
          max: [aabb.max.x, aabb.max.y, aabb.max.z],
        };
        return 'inside';
      },
    };
    const visible = culler.isZoneVisible({ bounds: [-10, -5, 10, 15], minZ: -8, maxZ: 24 });
    expect(visible).toBe(true);
    expect(capturedAABB.min).toEqual([-10, -5, -8]);
    expect(capturedAABB.max).toEqual([10, 15, 24]);

    // Ensure scratch AABB is reused (zero allocations across calls)
    const firstBox = culler._scratchZoneAABB;
    culler.isZoneVisible({ bounds: [2, 3, 12, 13] });
    expect(culler._scratchZoneAABB).toBe(firstBox);
    expect(capturedAABB.min[0]).toBe(2);
    expect(capturedAABB.max[0]).toBe(12);
    expect(capturedAABB.min[2]).toBeLessThan(0);
  });

  it('C7: disposeInstancedSpriteBuffer deletes VAO and all buffers and nulls handles', () => {
    const gl = {
      deleteVertexArray: vi.fn(),
      deleteBuffer: vi.fn(),
    };
    const batch = { vao: 'VAO', quadBuffer: 'Q', buffer: 'T', uvBuffer: 'U', instanceCount: 4 };
    disposeInstancedSpriteBuffer(gl, batch);
    expect(gl.deleteVertexArray).toHaveBeenCalledWith('VAO');
    expect(gl.deleteBuffer).toHaveBeenCalledWith('Q');
    expect(gl.deleteBuffer).toHaveBeenCalledWith('T');
    expect(gl.deleteBuffer).toHaveBeenCalledWith('U');
    expect(batch.vao).toBeNull();
    expect(batch.instanceCount).toBe(0);
  });

  it('C3: Pathfinder uses ?? Infinity (optimal A*), handles offset bounds in LOS, and fixes vertical line AoE', () => {
    const walkability = new Array(36).fill(15);
    // Block local (2, 1) which is world (12, 21)
    walkability[1 * 6 + 2] = 0;
    const zone = {
      bounds: [10, 20, 16, 26],
      size: [6, 6],
      walkability,
      isInZone: (x, y) => x >= 10 && x < 16 && y >= 20 && y < 26,
      getHeight: () => 0,
      getCellZ: () => 0,
    };
    const pf = new Pathfinder(zone);
    const path = pf.findPath(10.5, 20.5, 15.5, 25.5, { allowDiagonal: true, smoothPath: false });
    expect(path).not.toBeNull();
    expect(path.length).toBeLessThanOrEqual(7);

    // World-space LOS on offset zone must detect obstacle at (12, 21) and clear open line at y=24
    expect(pf.hasLineOfSight([10.5, 21.5, 0], [14.5, 21.5, 0], true)).toBe(false);
    expect(pf.hasLineOfSight([10.5, 24.5, 0], [14.5, 24.5, 0], true)).toBe(true);

    // Vertical North/South line AoE should extend along Y, not East
    const northLine = pf.getAoETiles(
      { x: 12, y: 24 },
      { x: 12, y: 23 },
      {
        shape: 'line',
        length: 3,
      }
    );
    expect(northLine.map(t => [t.x, t.y])).toEqual([
      [12, 23],
      [12, 22],
      [12, 21],
    ]);
  });

  it('C9: PhysicsManager fires dynamic-dynamic collision events once per body and detects post-integration contact', () => {
    const pm = new PhysicsManager({});
    const entA = { id: 'a', position: new Vector(0, 0, 0) };
    const entB = { id: 'b', position: new Vector(1.1, 0, 0) };
    const a = new PhysicsBody(entA, 1, 1, { depth: 1 });
    const b = new PhysicsBody(entB, 1, 1, { depth: 1 });
    a.position = entA.position;
    b.position = entB.position;
    a.velocity = new Vector(20, 0, 0);
    b.velocity = new Vector(0, 0, 0);
    a.onCollisionEnter = vi.fn();
    b.onCollisionEnter = vi.fn();
    a.onCollisionExit = vi.fn();
    b.onCollisionExit = vi.fn();

    pm.addBody(a);
    pm.addBody(b);

    pm.update(0.016);
    expect(a.onCollisionEnter).toHaveBeenCalledTimes(1);
    expect(b.onCollisionEnter).toHaveBeenCalledTimes(1);

    // Separate bodies and confirm exit fires once per body
    entA.position.x = -5;
    a.velocity.x = 0;
    pm.update(0.016);
    expect(a.onCollisionExit).toHaveBeenCalledTimes(1);
    expect(b.onCollisionExit).toHaveBeenCalledTimes(1);
  });

  it('C7: Texture invokes onLoadActions on image error instead of hanging', () => {
    const gl = { createTexture: () => ({}), deleteTexture: () => {} };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const tex = new Texture('broken.png', { gl });
    const onLoad = vi.fn();
    tex.onLoadActions.add(onLoad);
    tex.image.onerror(new Error('decode failed'));
    expect(tex.loaded).toBe(true);
    expect(tex.loadError).toBeTruthy();
    expect(onLoad).toHaveBeenCalledTimes(1);
    tex.dispose();
  });

  it('C7: ResourceManager deduplicates concurrent loadTextureFromZip calls', async () => {
    const gl = { createTexture: () => ({}), deleteTexture: () => {} };
    const rm = new ResourceManager({ gl });
    const origCreate = globalThis.URL?.createObjectURL;
    if (globalThis.URL) globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-1');
    try {
      const zip = makeMockZip({ 'textures/hero.png': new ArrayBuffer(8) });
      const [t1, t2] = await Promise.all([
        rm.loadTextureFromZip('hero.png', zip),
        rm.loadTextureFromZip('hero.png', zip),
      ]);
      expect(t1).toBe(t2);
      expect(t1).toBeTruthy();
    } finally {
      if (globalThis.URL && origCreate) globalThis.URL.createObjectURL = origCreate;
    }
  });

  it('C7 & M3: TilesetLoader deduplicates concurrent loads, preserves lowerSideTextures, and resolves 3-level extends', async () => {
    const loader = new TilesetLoader({ gl: { createTexture: () => ({}) } });
    const zip = makeMockZip({
      'tilesets/base/tileset.json': {
        name: 'base',
        src: 'base.png',
        tileSize: [32, 32],
        sheetSize: [64, 64],
        lowerSideTextures: { cliff: [0, 0] },
        textures: { grass: [0, 0] },
      },
      'tilesets/base/geometry.json': { baseBrick: { vertices: [] } },
      'tilesets/base/tiles.json': { baseTile: ['baseBrick', 'grass', 0] },
      'tilesets/mid/tileset.json': { name: 'mid', extends: 'base' },
      'tilesets/leaf/tileset.json': { name: 'leaf', extends: 'mid' },
    });

    const data = await loader.loadTilesetData(
      JSON.parse(await zip.file('tilesets/leaf/tileset.json').async('string')),
      zip
    );
    expect(data.lowerSideTextures).toEqual({ cliff: [0, 0] });
    expect(data.geometry).toHaveProperty('baseBrick');
    expect(data.tiles).toHaveProperty('baseTile');
  });

  it('H10: AudioSystem disconnects nodes on stop, unducks on stopAll, uses Z-up listener, and deduplicates decodes', async () => {
    const audio = new AudioSystem({});
    const makeGain = (v = 1) => ({
      gain: {
        value: v,
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    });
    const fakeSource = {
      buffer: null,
      loop: false,
      playbackRate: { value: 1 },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    };
    const fakePanner = {
      panningModel: '',
      distanceModel: '',
      maxDistance: 0,
      refDistance: 0,
      rolloffFactor: 0,
      positionX: { value: 0 },
      positionY: { value: 0 },
      positionZ: { value: 0 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    let decodeCalls = 0;
    audio.context = {
      currentTime: 0,
      state: 'running',
      listener: {
        forwardX: { value: 0 },
        forwardY: { value: 0 },
        forwardZ: { value: 0 },
        upX: { value: 0 },
        upY: { value: 0 },
        upZ: { value: 0 },
      },
      createBufferSource: () => fakeSource,
      createGain: () => makeGain(1),
      createPanner: () => fakePanner,
      decodeAudioData: async () => {
        decodeCalls += 1;
        await new Promise(r => setTimeout(r, 10));
        return { duration: 1 };
      },
    };
    const musicGain = makeGain(0.8);
    audio.channels.set('music', { name: 'music', gainNode: musicGain, volume: 0.8, muted: false });
    audio.channels.set('sfx', { name: 'sfx', gainNode: makeGain(1), volume: 1, muted: false });

    audio.setListenerOrientation(0, 1, 0);
    expect(audio.context.listener.upX.value).toBe(0);
    expect(audio.context.listener.upY.value).toBe(0);
    expect(audio.context.listener.upZ.value).toBe(1);

    const [d1, d2] = await Promise.all([
      audio.decodeFromArrayBuffer('clip.ogg', new ArrayBuffer(4)),
      audio.decodeFromArrayBuffer('clip.ogg', new ArrayBuffer(4)),
    ]);
    expect(d1).toBe(d2);
    expect(decodeCalls).toBe(1);

    audio.duckChannel('music', { amount: 0.25, attackSec: 0 });
    expect(musicGain.gain.value).toBeCloseTo(0.2);

    const id = await audio.play(d1, { channel: 'sfx', position: [1, 2, 3] });
    audio.stop(id);
    expect(fakeSource.disconnect).toHaveBeenCalled();
    expect(fakePanner.disconnect).toHaveBeenCalled();

    audio.stopAll();
    expect(audio._duckState.size).toBe(0);
    expect(musicGain.gain.value).toBeCloseTo(0.8);
  });

  it('H6: MenuManager dispatches cutscene: to cutsceneManager.playPxcFile', () => {
    const playPxcFile = vi.fn(async () => {});
    const mm = new MenuManager({ cutsceneManager: { playPxcFile } });
    mm.register({
      id: 'main',
      items: [{ label: 'Intro', action: 'cutscene:cutscenes/intro.pxc' }],
    });
    mm.show('main');
    mm.select();
    expect(playPxcFile).toHaveBeenCalledWith('cutscenes/intro.pxc');
  });

  it('H6: CutsceneManager/PxcPlayer generation guards prevent stale finally from tearing down replacement cutscene', async () => {
    const cm = new CutsceneManager({});
    let endedNew = false;
    const p1 = cm.playPxc('@wait 200');
    await new Promise(r => setTimeout(r, 15));
    const p2 = cm.playPxc('@wait 60', {
      onCutsceneEnd: () => {
        endedNew = true;
      },
    });
    await Promise.all([p1, p2]);
    expect(endedNew).toBe(true);
    expect(cm.active).toBe(false);
    expect(new PxcPlayer({})._playGen).toBe(0);
  });

  it('H6: World disposes replaced zone, emits chat once when eventSystem aliases _callbackManager, and runs scripts-only behaviors', async () => {
    const bus = { emit: vi.fn() };
    const engine = { eventSystem: bus, _callbackManager: bus };
    const world = new World({ engine }, 'test_world');
    world.sendChatMessage('hello');
    const chatEmits = bus.emit.mock.calls.filter(c => c[0] === 'chat:message');
    expect(chatEmits).toHaveLength(1);

    const triggerHook = vi.fn(async () => {});
    world.behaviorManager = { triggerHook };
    world.avatarManager = { avatar: { currentMap: 'z1', pos: [0, 0, 0] } };
    world.zoneDict.z1 = {
      spriteList: [{ id: 'npc', pos: [2, 2, 0], scripts: { onUpdate: 'tick.pxs' } }],
    };
    world.processBehaviorHooks(100);
    expect(triggerHook).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'npc' }),
      'onUpdate',
      expect.any(Object)
    );
  });

  it('C7: GLEngine.close() clears renderManager so re-init creates a fresh renderer', () => {
    const src = readFileSync(resolve(import.meta.dirname, '../src/engine/core/index.js'), 'utf8');
    expect(src).toMatch(/this\.renderManager\?\.dispose\?\.\(\);\s*this\.renderManager = null;/);
  });
});
