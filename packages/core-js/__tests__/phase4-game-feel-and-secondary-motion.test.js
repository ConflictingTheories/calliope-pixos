import { describe, it, expect, vi, afterEach } from 'vitest';
import vs from '../src/engine/shaders/vs.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import PhysicsBody from '../src/engine/core/physics/PhysicsBody.js';
import Sprite from '../src/engine/core/scene/Sprite.js';
import DecalManager from '../src/engine/core/render/DecalManager.js';
import { resolveAtmosphereConfig } from '../src/engine/core/scene/atmospherePresets.js';
import { createRenderBindings } from '../src/engine/scripting/bindings/cameraVfxBindings.js';

describe('Phase 4: Animation Secondary Motion, VFX & Game Feel ("Juice")', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Input Buffering & Haptics (InputManager)', () => {
    it('buffers action presses within window and consumes them once', () => {
      const im = new InputManager({});
      im.bufferAction('jump', 1000);

      expect(im.isActionBuffered('jump', 150, 1080)).toBe(true);
      expect(im.consumeBufferedAction('jump', 150, 1100)).toBe(true);
      // Consuming again returns false
      expect(im.consumeBufferedAction('jump', 150, 1110)).toBe(false);

      // Expired buffer returns false
      im.bufferAction('attack', 2000);
      expect(im.isActionBuffered('attack', 120, 2200)).toBe(false);
    });

    it('clears buffered actions on flushTransientInput', () => {
      const im = new InputManager({});
      im.bufferAction('jump', 1000);
      im.flushTransientInput();
      expect(im.isActionBuffered('jump', 150, 1020)).toBe(false);
    });

    it('triggers gamepad dual-rumble haptics safely and falls back to navigator.vibrate', () => {
      const im = new InputManager({});
      const playEffect = vi.fn();
      vi.stubGlobal('navigator', {
        getGamepads: () => [{ vibrationActuator: { playEffect } }],
        vibrate: vi.fn(),
      });

      expect(im.triggerHaptics(0.8, 120)).toBe(true);
      expect(playEffect).toHaveBeenCalledWith(
        'dual-rumble',
        expect.objectContaining({
          duration: 120,
          strongMagnitude: 0.8,
        })
      );

      // Fallback to navigator.vibrate when no gamepad has an actuator
      const vibrate = vi.fn();
      vi.stubGlobal('navigator', {
        getGamepads: () => [],
        vibrate,
      });
      expect(im.triggerHaptics({ intensity: 0.6, durationMs: 90 })).toBe(true);
      expect(vibrate).toHaveBeenCalledWith(90);
      vi.unstubAllGlobals();
    });
  });

  describe('Coyote Time (PhysicsBody)', () => {
    it('permits a single jump within the coyote grace window after leaving ground', () => {
      const body = new PhysicsBody({ pos: { x: 0, y: 0, z: 0 } }, 1, 1, { coyoteTimeMs: 120 });
      body.setGrounded(true);
      expect(body.canCoyoteJump()).toBe(true);

      // Step off ledge
      body.setGrounded(false);
      body.updateCoyoteTimer(60);
      expect(body.canCoyoteJump()).toBe(true);

      // Consume coyote jump once — prevents mid-air double jump
      expect(body.consumeCoyoteJump()).toBe(true);
      expect(body.canCoyoteJump()).toBe(false);
      expect(body.consumeCoyoteJump()).toBe(false);

      // Window expires if not consumed in time
      body.setGrounded(true);
      body.setGrounded(false);
      body.updateCoyoteTimer(150);
      expect(body.canCoyoteJump()).toBe(false);
    });
  });

  describe('Sprite Squash & Stretch + Secondary Motion', () => {
    it('eases squash & stretch smoothly back to [1, 1] and resets after duration', () => {
      const sp = new Sprite({});
      expect(sp.getSquashScale(1000)).toEqual([1, 1]);

      sp.triggerSquashStretch(1.3, 0.7, 200, 1000);
      const [sx0, sy0] = sp.getSquashScale(1000);
      expect(sx0).toBeCloseTo(1.3, 3);
      expect(sy0).toBeCloseTo(0.7, 3);

      // Midpoint (t = 0.5 => decay = 0.25)
      const [sxMid, syMid] = sp.getSquashScale(1100);
      expect(sxMid).toBeGreaterThan(1.0);
      expect(sxMid).toBeLessThan(1.3);
      expect(syMid).toBeGreaterThan(0.7);
      expect(syMid).toBeLessThan(1.0);

      // Completed
      expect(sp.getSquashScale(1250)).toEqual([1, 1]);
    });

    it('wires squash_sprite and trigger_haptics in PixoScript bindings', () => {
      const triggerSquashStretch = vi.fn();
      const triggerHaptics = vi.fn(() => true);
      const bindings = createRenderBindings({
        engine: {
          inputManager: { triggerHaptics },
          spritz: {
            world: {
              avatar: { triggerSquashStretch },
              currentZone: { spriteList: [] },
            },
          },
        },
        toPlainVal: v => v,
        toLuaVal: v => v,
      });

      expect(bindings.squash_sprite('avatar', 0.82, 1.24, 150)).toBe(true);
      expect(triggerSquashStretch).toHaveBeenCalledWith(0.82, 1.24, 150);

      expect(bindings.trigger_haptics(0.7, 100)).toBe(true);
      expect(triggerHaptics).toHaveBeenCalledWith(0.7, 100);
    });
  });

  describe('GPU Foliage / Banner Wind Sway', () => {
    it('declares wind sway uniforms in canonical vertex shader and storm/mist presets', () => {
      const src = vs();
      expect(src).toContain('uniform float uWindTime;');
      expect(src).toContain('uniform float uWindStrength;');
      expect(src).toContain('uniform vec2 uWindDirection;');
      expect(src).toContain('uniform float uSwayWeight;');

      expect(resolveAtmosphereConfig('storm').windStrength).toBeCloseTo(0.85, 2);
      expect(resolveAtmosphereConfig('mist').windStrength).toBeCloseTo(0.25, 2);
    });
  });

  describe('DecalManager x/y/z shorthand', () => {
    it('accepts x/y/z shorthand in addDecal', () => {
      const dm = new DecalManager({});
      const d = dm.addDecal({ x: 3, y: 4, z: 0.1, shape: 'rune' });
      expect(d.pos).toEqual([3, 4, 0.1]);
    });
  });
});
