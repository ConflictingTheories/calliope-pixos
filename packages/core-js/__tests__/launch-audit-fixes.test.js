import { describe, it, expect, vi } from 'vitest';
import GLEngine from '../src/engine/core/index.js';
import RenderManager from '../src/engine/core/render/RenderManager.js';
import NetworkManager from '../src/engine/core/net/NetworkManager.js';
import NetworkAvatarManager from '../src/engine/core/scene/NetworkAvatarManager.js';

describe('Core-JS Launch Audit Fixes', () => {
  it('RenderManager.dispose cleans up framebuffer, context listeners, and resets singleton', () => {
    const removed = [];
    const deleted = { fb: 0, tex: 0, rb: 0 };
    const canvas = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn((ev, fn) => removed.push({ ev, fn })),
      clientWidth: 640,
      clientHeight: 360,
      width: 640,
      height: 360,
    };
    const gl = {
      canvas,
      deleteFramebuffer: vi.fn(() => deleted.fb++),
      deleteTexture: vi.fn(() => deleted.tex++),
      deleteRenderbuffer: vi.fn(() => deleted.rb++),
    };
    const engine = { gl, fullscreen: false, spritz: { loaded: false } };

    // Ensure fresh singleton
    RenderManager._instance = null;
    const rm = new RenderManager(engine);
    rm._contextCanvas = canvas;
    rm._onContextLost = () => {};
    rm._onContextRestored = () => {};
    rm.framebuffer = { id: 'fb' };
    rm.pickerFBO = { id: 'pfb' };
    rm.pickerTexture = { id: 'ptex' };
    rm.pickerDepthBuffer = { id: 'prb' };
    rm.initializedWebGl = true;

    rm.dispose();

    expect(removed.map(r => r.ev)).toEqual(['webglcontextlost', 'webglcontextrestored']);
    expect(deleted).toEqual({ fb: 2, tex: 1, rb: 1 });
    expect(rm.initializedWebGl).toBe(false);
    expect(RenderManager._instance).toBeNull();
  });

  it('GLEngine.close disposes all loaded zones and clears pixel VFX buffers', () => {
    const z1 = { dispose: vi.fn() };
    const z2 = { dispose: vi.fn() };
    const engine = new GLEngine(null, null, null, null, null, 640, 360);
    engine.spritz = { world: { zoneList: [z1, z2], currentZone: z1 } };
    engine._activePixelEffects = [{ fx: {}, kind: 'spark', type: 'vfx' }];
    engine._pixelVfxFrame = { width: 320, height: 180 };

    engine.close();

    expect(z1.dispose).toHaveBeenCalledTimes(1);
    expect(z2.dispose).toHaveBeenCalledTimes(1);
    expect(engine._activePixelEffects).toEqual([]);
    expect(engine._pixelVfxFrame).toBeNull();
  });

  it('GLEngine.speechSynthesis does not throw when Web Speech API is unavailable', () => {
    const engine = new GLEngine(null, null, null, null, null, 640, 360);
    engine.voice = null;
    expect(() => engine.speechSynthesis('Hello world')).not.toThrow();
  });

  it('NetworkAvatarManager preserves z=0 updates and cleans up world dicts and WebGL buffers', () => {
    const deletedBuffers = [];
    const zone = { removeSprite: vi.fn() };
    const avatar = {
      id: 'hero-c1',
      zone,
      pos: { x: 1, y: 2, z: 5 },
      loaded: true,
      vertexPosBuf: { id: 'pos' },
      vertexTexBuf: { id: 'tex' },
      speechVerBuf: { id: 'spos' },
      speechTexBuf: { id: 'stex' },
    };
    const world = {
      engine: { gl: { deleteBuffer: vi.fn(b => deletedBuffers.push(b.id)) } },
      spriteDict: { 'hero-c1': avatar },
      spriteList: [avatar],
    };
    const mgr = new NetworkAvatarManager(world);
    mgr.remoteAvatars.set('c1', avatar);

    mgr.updateRemoteAvatar('c1', { x: 3, y: 4, z: 0 });
    expect(avatar.pos).toEqual({ x: 3, y: 4, z: 0 });

    mgr.removeRemoteAvatar('c1');
    expect(zone.removeSprite).toHaveBeenCalledWith('hero-c1');
    expect(world.spriteDict['hero-c1']).toBeUndefined();
    expect(world.spriteList).toHaveLength(0);
    expect(deletedBuffers).toEqual(['pos', 'tex', 'spos', 'stex']);
    expect(mgr.remoteAvatars.has('c1')).toBe(false);
  });

  it('NetworkManager handles missing avatar on joinZone and guards non-array players', () => {
    const sent = [];
    const engine = {
      spritz: { world: { getAvatar: () => null } },
      store: { set: vi.fn() },
      eventSystem: { emit: vi.fn() },
    };
    const nm = new NetworkManager(engine);
    nm.send = (type, payload) => sent.push({ type, payload });

    expect(nm.isConnected()).toBe(false);
    expect(() => nm.joinZone('plaza')).not.toThrow();
    expect(sent[0]).toMatchObject({ type: 'join-zone', payload: { zoneId: 'plaza' } });

    expect(() => nm.handleZoneJoined({ zoneId: 'plaza', players: null })).not.toThrow();
    expect(sent[1]).toMatchObject({ type: 'zone-state-request', payload: { zoneId: 'plaza' } });
  });
});
