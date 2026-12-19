import { describe, it, expect, vi } from 'vitest';
import ScenePicker from '../src/engine/core/render/ScenePicker.js';
import { snapWorldToTexelGrid } from '../src/engine/core/scene/spriteDraw.js';
import { effects, EFFECT_NAMES, getEffectDefaults } from '../src/engine/shaders/effects/index.js';
import {
  createScopedEventTarget,
  dispatchEngineEvent,
} from '../src/engine/core/utils/eventTarget.js';
import * as headless from '../src/headless.js';

describe('Phase 3: 2.5HD Optical Shaders, Non-Stalling Picking & Headless Core', () => {
  it('avoids synchronous gl.readPixels stalls during hover in ScenePicker', () => {
    const readPixels = vi.fn();
    const spriteObjId = (1 << 22) | 42;
    const engine = {
      _freecamActive: false,
      gl: {
        readPixels,
        canvas: { width: 640, height: 360 },
      },
      renderManager: {
        camera: { target: { x: 5, y: 5, z: 0 }, distance: 16, fov: 45 },
      },
      inputManager: {
        isActionPressed: () => false,
        mouse: { position: { x: 320, y: 180 } },
      },
      spritz: {
        world: {
          currentZone: { id: 'town' },
          zoneList: [{ id: 'town', objId: 1 }],
          spriteList: [{ id: 'hero', objId: spriteObjId, pos: { x: 4.5, y: 4.5, z: 0 } }],
          objectList: [],
        },
      },
    };

    const picker = new ScenePicker(engine);
    const hoveredId = picker.getSelectedObject();
    expect(readPixels).not.toHaveBeenCalled();
    expect(hoveredId).toBe(spriteObjId);
  });

  it('couples focalShift miniature blur band to camera pitch and registers planar waterReflection', () => {
    const focalDefaults = getEffectDefaults('focalShift');
    expect(focalDefaults.uCameraPitch).toBeGreaterThan(0);
    expect(focalDefaults.uPitchCoupling).toBeGreaterThan(0);
    expect(effects.focalShift.fs).toContain('uCameraPitch');
    expect(effects.focalShift.fs).toContain('uPitchCoupling');

    expect(EFFECT_NAMES).toContain('waterReflection');
    expect(EFFECT_NAMES).toContain('lightShafts');
    const waterDefaults = getEffectDefaults('waterReflection');
    expect(waterDefaults.uWaterLevelY).toBeGreaterThan(0);
    expect(waterDefaults.uReflectivity).toBeGreaterThan(0);
    expect(effects.waterReflection.fs).toContain('reflectUV');
  });

  it('snaps world coordinates to virtual texel increments to prevent sprite shimmer', () => {
    const snapped = snapWorldToTexelGrid([3.13, 7.89, 0.02], 16);
    expect(snapped[0]).toBe(Math.round(3.13 * 16) / 16);
    expect(snapped[1]).toBe(Math.round(7.89 * 16) / 16);
    expect(snapped[2]).toBe(0);
  });

  it('isolates multi-viewport engine events on scoped EventTarget when mirrorEventsToWindow is false', () => {
    const engineA = { events: createScopedEventTarget(), mirrorEventsToWindow: false };
    const engineB = { events: createScopedEventTarget(), mirrorEventsToWindow: false };
    const seenA = [];
    const seenB = [];
    engineA.events.addEventListener('pixos:world-ready', e => seenA.push(e.detail));
    engineB.events.addEventListener('pixos:world-ready', e => seenB.push(e.detail));

    dispatchEngineEvent(engineA, 'pixos:world-ready', { world: 'A' });
    expect(seenA).toEqual([{ world: 'A' }]);
    expect(seenB).toEqual([]);
  });

  it('exposes framework-agnostic headless core entrypoint without React components', () => {
    expect(typeof headless.UnifiedWebGLRenderer).toBe('function');
    expect(typeof headless.RenderManager).toBe('function');
    expect(typeof headless.ScenePicker).toBe('function');
    expect(typeof headless.DeterministicFrameExporter).toBe('function');
    expect(typeof headless.PxcPlayer).toBe('function');
    expect(typeof headless.SaveManager).toBe('function');
    expect(typeof headless.snapWorldToTexelGrid).toBe('function');
    expect(headless.TacticalHudOverlay).toBeUndefined();
    expect(headless.WebGLView).toBeUndefined();
  });
});
