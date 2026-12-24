import { describe, it, expect, vi } from 'vitest';
import PhysicsManager, {
  PhysicsBody,
  SpatialHash,
} from '../src/engine/core/physics/PhysicsManager.js';
import { Vector } from '../src/engine/utils/math/vector.js';
import { AABB } from '../src/engine/utils/math/collision.js';
import { drawZoneSpritesBatched } from '../src/engine/core/scene/zone/ZoneRenderer.js';
import ScenePicker from '../src/engine/core/render/ScenePicker.js';
import RenderManager from '../src/engine/core/render/RenderManager.js';
import ShadowManager from '../src/engine/core/render/lighting/ShadowManager.js';
import TransitionManager, {
  isKnownTransition,
  ALL_KNOWN_TRANSITIONS,
} from '../src/engine/core/render/effects/TransitionManager.js';
import {
  Texture,
  ColorTexture,
  KTX2_MAGIC,
  parseKtx2Header,
  detectCompressedTextureFormats,
} from '../src/engine/core/resource/Texture.js';
import NetworkManager from '../src/engine/core/net/NetworkManager.js';
import AudioSystem from '../src/engine/core/audio/AudioSystem.js';
import { perspective, lookAt } from '../src/engine/utils/math/matrix4.js';

describe('AAA Engine Hardening & Performance Upgrades', () => {
  describe('1. Instanced Sprite Batching (ZoneRenderer)', () => {
    it('groups eligible same-texture sprites into a single instanced draw call while falling back for selected sprites', () => {
      const sharedTex = { attach: vi.fn() };
      const drawCalls = [];
      const makeSprite = (id, x, selected = false) => ({
        id,
        loaded: true,
        visible: true,
        removed: false,
        isSelected: selected,
        fixed: false,
        texture: sharedTex,
        vertexPosBuf: { numItems: 6 },
        _quadBounds: { left: -0.5, right: 0.5, bottom: 0, top: 1 },
        getTexRect: () => [0.25, 0.75, 0.0, 1.0],
        pos: { x, y: 2, z: 0 },
        draw: vi.fn(),
      });

      const sprites = [
        makeSprite('npc1', 1),
        makeSprite('npc2', 3),
        makeSprite('npc3', 5),
        makeSprite('hero', 7, true),
      ];
      const rm = {
        shaderProgram: { aInstanceMatrix: 4, uUseInstancing: {} },
        debug: { spritesDrawn: 0 },
        stats: { trackDrawCall: n => drawCalls.push(n) },
        createSpriteBatch: vi.fn(instances => ({
          vao: {},
          quadBuffer: {},
          buffer: {},
          vertexCount: 6,
          instanceCount: instances.length,
        })),
        drawSpriteBatch: vi.fn(),
      };
      const gl = {
        drawArraysInstanced: vi.fn(),
        deleteVertexArray: vi.fn(),
        deleteBuffer: vi.fn(),
      };

      const res = drawZoneSpritesBatched({ spriteList: sprites }, rm, gl);
      expect(res.instancedBatches).toBe(1);
      expect(res.instancedSprites).toBe(3);
      expect(res.fallbackSprites).toBe(1);
      expect(rm.createSpriteBatch).toHaveBeenCalledTimes(1);
      expect(rm.drawSpriteBatch).toHaveBeenCalledTimes(1);
      // The batch carries one instance per sprite with the frame UV rect.
      expect(rm.createSpriteBatch.mock.calls[0][0][0]).toMatchObject({
        uLeft: 0.25,
        uRight: 0.75,
        vBottom: 0.0,
        vTop: 1.0,
      });
      expect(sprites[0].draw).not.toHaveBeenCalled();
      expect(sprites[3].draw).toHaveBeenCalledTimes(1);
      expect(drawCalls.length).toBe(2); // 1 instanced batch + 1 selected sprite
    });

    it('never reorders draws: same-texture sprites split by another texture are not merged', () => {
      const texA = { attach: vi.fn() };
      const texB = { attach: vi.fn() };
      const makeSprite = (id, texture) => ({
        id,
        loaded: true,
        visible: true,
        removed: false,
        fixed: false,
        texture,
        vertexPosBuf: { numItems: 6 },
        _quadBounds: { left: -0.5, right: 0.5, bottom: 0, top: 1 },
        getTexRect: () => [0, 1, 0, 1],
        pos: { x: 0, y: 0, z: 0 },
        draw: vi.fn(),
      });
      const sprites = [makeSprite('a1', texA), makeSprite('b1', texB), makeSprite('a2', texA)];
      const rm = {
        shaderProgram: { aInstanceMatrix: 4, uUseInstancing: {} },
        stats: { trackDrawCall: vi.fn() },
        createSpriteBatch: vi.fn(instances => ({ instanceCount: instances.length })),
        drawSpriteBatch: vi.fn(() => true),
      };
      const gl = { drawArraysInstanced: vi.fn() };

      const res = drawZoneSpritesBatched({ spriteList: sprites }, rm, gl);
      expect(res.instancedBatches).toBe(0);
      expect(res.fallbackSprites).toBe(3);
      expect(rm.createSpriteBatch).not.toHaveBeenCalled();
      // Original order preserved.
      expect(sprites.map(s => s.draw.mock.calls.length)).toEqual([1, 1, 1]);
    });

    it('applies billboard flag, billboard normal, and rimLightColor on instanced sprite batches', async () => {
      const { drawSpriteBatchForRenderManager } =
        await import('../src/engine/core/render/RenderSpriteBatcher.js');
      const gl = {
        ARRAY_BUFFER: 0x8892,
        TRIANGLES: 0x0004,
        LEQUAL: 0x0203,
        GREATER: 0x0204,
        FLOAT: 0x1406,
        STATIC_DRAW: 0x88e4,
        DYNAMIC_DRAW: 0x88e8,
        createVertexArray: vi.fn(() => ({})),
        bindVertexArray: vi.fn(),
        createBuffer: vi.fn(() => ({})),
        bindBuffer: vi.fn(),
        bufferData: vi.fn(),
        bufferSubData: vi.fn(),
        enableVertexAttribArray: vi.fn(),
        disableVertexAttribArray: vi.fn(),
        vertexAttribPointer: vi.fn(),
        vertexAttribDivisor: vi.fn(),
        vertexAttrib3f: vi.fn(),
        depthFunc: vi.fn(),
        depthMask: vi.fn(),
        drawArraysInstanced: vi.fn(),
        uniform1f: vi.fn(),
      };
      const setMatrixUniforms = vi.fn();
      const rm = {
        engine: { gl },
        atmosphere: { rimLightColor: [0.2, 0.5, 1.0] },
        shaderProgram: {
          aVertexPosition: 0,
          aTextureCoord: 1,
          aVertexNormal: 2,
          aInstanceMatrix: 4,
          aInstanceUV: 8,
          uUseInstancing: {},
          setMatrixUniforms,
        },
        _spriteBatch: {
          vao: {},
          quadBuffer: {},
          transformBuffer: {},
          uvBuffer: {},
          maxInstances: 16,
        },
      };
      const ok = drawSpriteBatchForRenderManager(
        rm,
        {
          transformData: new Float32Array(16),
          uvData: new Float32Array(4),
          instanceCount: 1,
          vertexCount: 6,
          enableSilhouette: false,
        },
        { attach: vi.fn() }
      );
      expect(ok).toBe(true);
      expect(gl.disableVertexAttribArray).toHaveBeenCalledWith(2);
      expect(gl.vertexAttrib3f).toHaveBeenCalledWith(2, 0.0, -0.944, 0.33);
      expect(setMatrixUniforms).toHaveBeenCalledWith(
        expect.objectContaining({
          isBillboard: true,
          rimLightColor: [0.2, 0.5, 1.0],
        })
      );
    });
  });

  describe('2. Physics SpatialHash Split, Spatial DDA Raycast & Swept AABB CCD', () => {
    it('uses 4-unit tile cells and keeps staticSpatialHash persistent across ticks', () => {
      const pm = new PhysicsManager({});
      expect(pm.staticSpatialHash.cellSize).toBe(4);
      expect(pm.dynamicSpatialHash.cellSize).toBe(4);

      const wall = {
        id: 'wall1',
        getAABB: () => new AABB(new Vector(10, 0, 0), new Vector(11, 4, 2)),
      };
      pm.addStaticBody(wall);
      const clearSpy = vi.spyOn(pm.staticSpatialHash, 'clear');
      pm.update(1 / 60);
      pm.update(1 / 60);
      expect(clearSpy).not.toHaveBeenCalled();
      expect(pm.staticSpatialHash.cells.size).toBeGreaterThan(0);
    });

    it('prevents high-velocity bodies from tunneling through thin walls via swept AABB CCD', () => {
      const pm = new PhysicsManager({});
      const thinWall = {
        id: 'thin-wall',
        getAABB: () => new AABB(new Vector(5, -2, 0), new Vector(5.2, 2, 2)),
      };
      pm.addStaticBody(thinWall);

      const entity = { position: new Vector(1, 0, 0.5) };
      const bullet = new PhysicsBody(entity, 0.5, 0.5, { depth: 0.5 });
      bullet.position = entity.position;
      bullet.velocity = new Vector(200, 0, 0); // moves 20 units in 0.1s — far past thinWall at x=5!
      bullet.ccd = true;
      pm.addBody(bullet);

      pm.update(0.1);
      expect(bullet.position.x).toBeLessThanOrEqual(5.05);
      expect(bullet.velocity.x).toBe(0);
    });

    it('resolves raycast hits via SpatialHash DDA traversal without scanning distant cells', () => {
      const pm = new PhysicsManager({});
      const nearWall = {
        id: 'near',
        getAABB: () => new AABB(new Vector(4, -1, 0), new Vector(5, 1, 2)),
      };
      const farWall = {
        id: 'far',
        getAABB: () => new AABB(new Vector(20, -1, 0), new Vector(21, 1, 2)),
      };
      pm.addStaticBody(nearWall);
      pm.addStaticBody(farWall);

      const hit = pm.raycast(new Vector(0, 0, 1), new Vector(1, 0, 0), 10);
      expect(hit).not.toBeNull();
      expect(hit.body).toBe(nearWall);
      expect(hit.distance).toBeCloseTo(4, 3);
    });

    it('SpatialHash remove() cleans up cells in O(k) time', () => {
      const hash = new SpatialHash(4);
      const body = { getAABB: () => new AABB(new Vector(0, 0, 0), new Vector(5, 5, 1)) };
      hash.insert(body);
      expect(hash.cells.size).toBe(4);
      hash.remove(body);
      expect(hash.cells.size).toBe(0);
    });
  });

  describe('3. ScenePicker Exact 3D Ray-Picking & Async PBO Readback', () => {
    it('casts an exact inverse-VP 3D ray to pick sprites and ground tiles without readPixels', () => {
      const proj = perspective(Math.PI / 4, 1, 0.1, 100);
      const view = lookAt([0.5, -9.5, 10.5], [0.5, 0.5, 0.5], [0, 0, 1]);
      const spriteId = (1 << 22) | 42;
      const engine = {
        gl: {
          canvas: { width: 200, height: 200 },
          readPixels: vi.fn(),
        },
        renderManager: {
          uProjMat: proj,
          camera: { uViewMat: view },
        },
        spritz: {
          world: {
            currentZone: { objId: 1, bounds: [-10, -10], size: [20, 20] },
            spriteList: [{ objId: spriteId, pos: { x: 0, y: 0, z: 0 }, visible: true }],
            objectList: [],
          },
        },
      };
      const picker = new ScenePicker(engine);
      const hit = picker.pickByRay(100, 100); // center of viewport aims right at (0,0,0)
      expect(hit).not.toBeNull();
      expect(hit.kind).toBe('sprite');
      expect(hit.id).toBe(spriteId);
      expect(engine.gl.readPixels).not.toHaveBeenCalled();
    });

    it('supports non-blocking WebGL2 async PBO readback with fenceSync', () => {
      const gl = {
        PIXEL_PACK_BUFFER: 0x88eb,
        STREAM_READ: 0x88e1,
        RGBA: 0x1908,
        UNSIGNED_BYTE: 0x1401,
        SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
        ALREADY_SIGNALED: 0x911a,
        CONDITION_SATISFIED: 0x911c,
        createBuffer: vi.fn(() => ({ id: 'pbo' })),
        bindBuffer: vi.fn(),
        bufferData: vi.fn(),
        readPixels: vi.fn(),
        fenceSync: vi.fn(() => ({ id: 'sync' })),
        clientWaitSync: vi.fn(() => 0x911c),
        deleteSync: vi.fn(),
        deleteBuffer: vi.fn(),
        getBufferSubData: vi.fn((_t, _o, buf) => {
          buf[0] = 7;
          buf[1] = 0;
          buf[2] = 0x40;
          buf[3] = 255;
        }),
      };
      const picker = new ScenePicker({ gl });
      expect(picker.startAsyncPickReadback()).toBe(true);
      const picked = picker.pollAsyncPickReadback();
      expect(picked).toBe(7 + (0x40 << 16));
      picker.dispose();
    });
  });

  describe('4. WebGL Context Loss Recovery & Resource Rehydration', () => {
    it('rehydrates textures and rebuilds zone meshes on rehydrateContext()', () => {
      const gl = {
        isContextLost: () => false,
        createTexture: vi.fn(() => ({ id: 'tex-new' })),
        bindTexture: vi.fn(),
        texImage2D: vi.fn(),
        TEXTURE_2D: 0x0de1,
        RGBA: 0x1908,
        UNSIGNED_BYTE: 0x1401,
      };
      const colorTex = new ColorTexture([255, 0, 0, 255], { gl });
      const rebuildMeshes = vi.fn();
      const emit = vi.fn();
      const engine = {
        gl,
        fullscreen: false,
        _callbackManager: { emit },
        resourceManager: { textureCache: new Map([['red', colorTex]]) },
        spritz: {
          world: {
            zoneList: [
              { chunks: [{ _vaoCache: new Map([['k', {}]]) }], spriteList: [], rebuildMeshes },
            ],
          },
        },
      };
      const rm = new RenderManager(engine);
      rm.init = vi.fn();

      const result = rm.rehydrateContext();
      expect(result.ok).toBe(true);
      expect(result.texturesRehydrated).toBe(1);
      expect(result.zonesRebuilt).toBe(1);
      expect(rm.init).toHaveBeenCalledTimes(1);
      expect(rebuildMeshes).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith('renderer:context-restored', {
        texturesRehydrated: 1,
        zonesRebuilt: 1,
      });
    });
  });

  describe('5. Hardened Main-Thread PixoScript Execution Guards', () => {
    it('blocks unbounded recursion with stack-overflow code', async () => {
      await import('../src/engine/core/scene/Zone.js');
      const { default: PixoScriptInterpreter } =
        await import('../src/engine/scripting/PixoScriptInterpreter.js');
      const interp = new PixoScriptInterpreter({});
      interp.configurePolicy([], {}, { maxCallDepth: 24 });
      await expect(
        interp.run('local function f(n) return f(n + 1) end\nreturn f(1)')
      ).rejects.toMatchObject({ code: 'stack-overflow' });
    });

    it('blocks excessive loop iterations with iteration-limit code', async () => {
      await import('../src/engine/core/scene/Zone.js');
      const { default: PixoScriptInterpreter } =
        await import('../src/engine/scripting/PixoScriptInterpreter.js');
      const interp = new PixoScriptInterpreter({});
      interp.configurePolicy([], {}, { maxIterations: 100 });
      await expect(interp.run('local i = 0\nwhile true do i = i + 1 end')).rejects.toMatchObject({
        code: 'iteration-limit',
      });
    });
  });

  describe('6. Unified Transition Resolution & Validation', () => {
    it('recognizes all canonical pixel and shader transitions and emits unknown warnings', async () => {
      expect(isKnownTransition('bayer_fade')).toBe(true);
      expect(isKnownTransition('diamond_wipe')).toBe(true);
      expect(isKnownTransition('clock_wipe')).toBe(true);
      expect(isKnownTransition('totally_fake_fx')).toBe(false);
      expect(ALL_KNOWN_TRANSITIONS.length).toBeGreaterThan(25);

      const emit = vi.fn();
      const tm = new TransitionManager({
        engine: { _callbackManager: { emit } },
      });
      const p = tm.start({ effect: 'totally_fake_fx', duration: 0 });
      tm.stop();
      await p;
      expect(emit).toHaveBeenCalledWith('transition:unknown', {
        requestedEffect: 'totally_fake_fx',
        fallback: 'fade',
      });
    });
  });

  describe('7. Networking: Interpolation, Prediction Reconciliation & Reconnect', () => {
    it('interpolates remote avatar positions smoothly and snaps on large teleports', async () => {
      const { default: NetworkAvatarManager } =
        await import('../src/engine/core/scene/NetworkAvatarManager.js');
      const avatar = { pos: new Vector(0, 0, 0), loaded: true, id: 'p1', facing: 0 };
      const nam = new NetworkAvatarManager(
        { engine: {} },
        { interpolationDelayMs: 100, interpolate: true }
      );
      nam.remoteAvatars.set('c1', avatar);

      nam.updateRemoteAvatar('c1', { x: 0, y: 0, z: 0 }, { nowMs: 1000, immediate: true });
      nam.updateRemoteAvatar('c1', { x: 4, y: 0, z: 0 }, { nowMs: 1100 });

      // At render time 1150 -> renderTime = 1050 (halfway between t=1000 and t=1100)
      nam.tickInterpolation(1150);
      expect(avatar.pos.x).toBeCloseTo(2, 2);

      // Teleport > 8 tiles snaps immediately
      nam.updateRemoteAvatar('c1', { x: 30, y: 0, z: 0 }, { nowMs: 1200 });
      expect(avatar.pos.x).toBe(30);
    });

    it('tracks sequence-numbered prediction inputs and reconciles smoothly on rejection', () => {
      const avatar = { id: 'hero', pos: { x: 5, y: 2, z: 0 }, facing: 0 };
      const sent = [];
      const engine = {
        spritz: { world: { getAvatar: () => avatar } },
        eventSystem: { emit: vi.fn() },
      };
      const nm = new NetworkManager(engine);
      nm.ws = { readyState: 1, send: msg => sent.push(JSON.parse(msg)) };
      nm.isConnected = () => true;

      nm.updateAvatarPosition(avatar, { force: true });
      expect(sent[0].payload.seq).toBe(1);
      expect(nm._pendingInputs.length).toBe(1);

      nm.handleAvatarUpdateRejected({
        ackSeq: 1,
        authoritative: { x: 4.5, y: 2, z: 0 },
      });
      expect(nm._pendingInputs.length).toBe(0);
      expect(nm._reconcileBlend).not.toBeNull();
      expect(avatar.pos.x).toBe(4.5);
    });

    it('extracts string clientId from both Node server string and Edge ZoneRoomDO object handshakes', () => {
      const store = { set: vi.fn() };
      const nm = new NetworkManager({ store });

      nm.handleMessage(JSON.stringify({ type: 'connected', payload: 'c_node_1' }));
      expect(nm.clientId).toBe('c_node_1');
      expect(store.set).toHaveBeenCalledWith('clientId', 'c_node_1');

      nm.handleMessage(
        JSON.stringify({
          type: 'connected',
          payload: { clientId: 'c_do_42', zoneId: 'plaza', hostId: 'c_do_42', role: 'player' },
        })
      );
      expect(nm.clientId).toBe('c_do_42');
      expect(nm.zoneId).toBe('plaza');
      expect(store.set).toHaveBeenCalledWith('clientId', 'c_do_42');
    });
  });

  describe('8. AAA 2.5HD Polish: CSM Cascades, KTX2 Compression & Audio DSP', () => {
    it('computes 2-cascade texel-snapped directional shadow matrices', () => {
      const sm = new ShadowManager({
        engine: {},
        atmosphere: { sunDirection: [0.4, -0.5, 0.75] },
        camera: { lookAtTarget: { x: 4, y: 6, z: 0 } },
      });
      sm.configure({ cascades: 2, cascadeSplitRatio: 0.35, frustumHalfSize: 24 });
      sm.computeLightSpaceMatrix();
      expect(sm.cascadeMatrices.length).toBe(2);
      expect(sm.cascadeMatrices[0].halfExtent).toBeCloseTo(8.4, 2);
      expect(sm.cascadeMatrices[1].halfExtent).toBe(24);
    });

    it('parses KTX2 headers, detects compressed formats, and uploads compressed mip levels', () => {
      const header = new Uint8Array(80);
      header.set(KTX2_MAGIC, 0);
      const dv = new DataView(header.buffer);
      dv.setUint32(12, 157, true); // VK_FORMAT_ASTC_4x4_UNORM_BLOCK
      dv.setUint32(20, 512, true);
      dv.setUint32(24, 512, true);
      dv.setUint32(40, 4, true);
      const parsed = parseKtx2Header(header);
      expect(parsed.valid).toBe(true);
      expect(parsed.pixelWidth).toBe(512);
      expect(parsed.levelCount).toBe(4);

      const gl = {
        TEXTURE_2D: 0x0de1,
        TEXTURE_MAG_FILTER: 0x2800,
        TEXTURE_MIN_FILTER: 0x2801,
        LINEAR: 0x2601,
        LINEAR_MIPMAP_LINEAR: 0x2703,
        getExtension: name => (name === 'WEBGL_compressed_texture_astc' ? { ok: true } : null),
        createTexture: vi.fn(() => ({ id: 'ktx' })),
        bindTexture: vi.fn(),
        compressedTexImage2D: vi.fn(),
        texParameteri: vi.fn(),
      };
      expect(detectCompressedTextureFormats(gl).preferred).toBe('astc');
      const tex = new Texture(
        'sky.ktx2',
        { gl },
        {
          compressed: {
            internalFormat: 0x93b0,
            width: 64,
            height: 64,
            data: new Uint8Array(256),
          },
        }
      );
      expect(tex.loaded).toBe(true);
      expect(gl.compressedTexImage2D).toHaveBeenCalledTimes(1);
    });

    it('supports stem crossfading, reference-counted audio ducking, and lip-sync visemes', () => {
      const audio = new AudioSystem({});
      const musicGain = { gain: { value: 0.8 } };
      const dialGain = { gain: { value: 1.0 }, connect: vi.fn() };
      audio.channels.set('music', {
        name: 'music',
        gainNode: musicGain,
        volume: 0.8,
        muted: false,
      });
      audio.channels.set('dialogue', {
        name: 'dialogue',
        gainNode: dialGain,
        volume: 1.0,
        muted: false,
      });

      // Stem crossfade
      const baseStem = { gain: { gain: { value: 1 } }, weight: 1 };
      const combatStem = { gain: { gain: { value: 0 } }, weight: 0 };
      audio.stemGroups.set(
        'bgm',
        new Map([
          ['base', baseStem],
          ['combat', combatStem],
        ])
      );
      expect(audio.crossfadeStems('bgm', { base: 0.2, combat: 0.9 }, 0)).toBe(true);
      expect(baseStem.weight).toBeCloseTo(0.2);
      expect(combatStem.weight).toBeCloseTo(0.9);

      // Nested ducking
      audio.duckChannel('music', { amount: 0.25, attackSec: 0 });
      expect(musicGain.gain.value).toBeCloseTo(0.2);
      audio.duckChannel('music', { amount: 0.25, attackSec: 0 });
      audio.unduckChannel('music', 0);
      expect(musicGain.gain.value).toBeCloseTo(0.2); // still ducked by 2nd caller
      audio.unduckChannel('music', 0);
      expect(musicGain.gain.value).toBeCloseTo(0.8); // restored

      // Lip-sync viseme envelope
      audio.context = {
        createAnalyser: () => ({
          fftSize: 16,
          frequencyBinCount: 8,
          getFloatTimeDomainData: buf => buf.fill(0.25),
          getByteFrequencyData: buf => {
            buf.set([10, 10, 180, 190, 20, 15, 10, 10]); // strong mid band -> EE
          },
        }),
      };
      const env = audio.getLipSyncEnvelope('dialogue');
      expect(env.speaking).toBe(true);
      expect(env.viseme).toBe('EE');
      expect(env.mouthOpen).toBeGreaterThan(0.5);
    });
  });
});
