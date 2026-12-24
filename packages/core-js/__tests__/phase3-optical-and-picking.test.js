import { describe, it, expect, vi } from 'vitest';
import ScenePicker from '../src/engine/core/render/ScenePicker.js';
import Mouse from '../src/engine/core/input/Mouse.js';
import {
  buildViewportCameraMatrices,
  pickViewportTarget,
  projectWorldToScreenPercent,
} from '../src/engine/core/render/viewport/ViewportMeshBuilder.js';
import { snapWorldToTexelGrid } from '../src/engine/core/scene/sprite/spriteDraw.js';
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

  it('aligns HiDPI (dpr=2) buffer-pixel picking and CSS client-point picking onto the same sprite, 3D object, and elevated tile', () => {
    const cssW = 800;
    const cssH = 600;
    const dpr = 2;
    const camera = {
      centerX: 7,
      centerY: 6,
      centerZ: 0,
      distance: 18,
      fov: 45,
      angleX: 0.78,
      angleY: 0,
    };
    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(camera, '3D', cssW, cssH);

    const spriteObjId = (1 << 22) | 11;
    const objectObjId = (2 << 22) | 22;
    const canvas = {
      width: cssW * dpr,
      height: cssH * dpr,
      getBoundingClientRect: () => ({ left: 100, top: 50, width: cssW, height: cssH }),
    };

    const engine = {
      _freecamActive: false,
      gl: { canvas },
      canvas,
      renderManager: {
        uProjMat: projectionMatrix,
        camera: { uViewMat: viewMatrix, target: { x: 7, y: 6, z: 0 }, distance: 18, fov: 45 },
      },
      inputManager: {
        isActionPressed: () => false,
        mouse: { position: { x: 0, y: 0 } },
      },
      spritz: {
        world: {
          currentZone: {
            id: 'manor_study',
            objId: 1,
            bounds: [0, 0, 14, 12],
            size: [14, 12],
            getHeight: (x, y) => (x >= 7 && x <= 8 && y >= 2 && y <= 3 ? 1.5 : 0),
          },
          zoneList: [{ id: 'manor_study', objId: 1 }],
          spriteList: [
            {
              id: 'desk_clue',
              objId: spriteObjId,
              pos: { x: 3, y: 5, z: 0 },
              _worldSize: [1.0, 1.4],
              getGroundAnchorWorldPos: () => [3.5, 5.5, 0],
            },
          ],
          objectList: [
            {
              id: 'study_shelf_c',
              objId: objectObjId,
              pos: { x: 7, y: 1, z: 1 },
              scale: 1.25,
              rotation: Math.PI / 4,
            },
          ],
        },
      },
    };

    const picker = new ScenePicker(engine);

    // Project the sprite's chest (world [3.5, 5.5, 0.7]) to CSS and Retina buffer coordinates
    const spScreen = projectWorldToScreenPercent(3.5, 5.5, 0.7, projectionMatrix, viewMatrix);
    const spCssX = (spScreen.x / 100) * cssW;
    const spCssY = (spScreen.y / 100) * cssH;

    const hitByClient = picker.pickByClientPoint(100 + spCssX, 50 + spCssY);
    const hitByBuffer = picker.pickByRay(spCssX * dpr, spCssY * dpr, { isBufferPixels: true });
    expect(hitByClient?.kind).toBe('sprite');
    expect(hitByClient?.entityId).toBe('desk_clue');
    expect(hitByBuffer?.kind).toBe('sprite');
    expect(hitByBuffer?.entityId).toBe('desk_clue');

    // Project the 3D bookcase center (world [7.5, 1.5, 1.6])
    const objScreen = projectWorldToScreenPercent(7.5, 1.5, 1.6, projectionMatrix, viewMatrix);
    const objHit = picker.pickByClientPoint(
      100 + (objScreen.x / 100) * cssW,
      50 + (objScreen.y / 100) * cssH
    );
    expect(objHit?.kind).toBe('object');
    expect(objHit?.entityId).toBe('study_shelf_c');

    // Project an elevated tile top (cell (7, 2) at z = 1.5)
    const tileScreen = projectWorldToScreenPercent(7.5, 2.5, 1.5, projectionMatrix, viewMatrix);
    const tileHit = picker.pickByClientPoint(
      100 + (tileScreen.x / 100) * cssW,
      50 + (tileScreen.y / 100) * cssH
    );
    expect(tileHit?.kind).toBe('tile');
    expect(tileHit?.cell?.x).toBe(7);
    expect(tileHit?.cell?.y).toBe(2);
    expect(tileHit?.cell?.z).toBe(1.5);
  });

  it('keeps hudCanvas mousedown (1x CSS) aligned with Retina WebGL canvas (2x DPR) and real ModelObject getAABB()', () => {
    const cssW = 1000;
    const cssH = 600;
    const dpr = 2;
    const camera = {
      centerX: 6,
      centerY: 6,
      centerZ: 0,
      distance: 16,
      fov: 45,
      angleX: 0.72,
      angleY: 0.55,
    };
    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(camera, '3D', cssW, cssH);

    const glCanvas = {
      width: cssW * dpr,
      height: cssH * dpr,
      getBoundingClientRect: () => ({ left: 40, top: 20, width: cssW, height: cssH }),
    };
    // HUD overlay canvas sits on top at 1x CSS resolution and receives DOM mouse events
    const hudCanvas = {
      width: cssW,
      height: cssH,
      getBoundingClientRect: () => ({ left: 40, top: 20, width: cssW, height: cssH }),
    };

    const objId = (2 << 22) | 77;
    const spId = (1 << 22) | 88;
    // ModelObject with normalized scale = 0.025 (for a 50-unit mesh), userScale = 1.25, and getAABB()
    const realModelObj = {
      id: 'clockwork_desk',
      objId,
      pos: { x: 4, y: 3, z: 0 },
      drawOffset: { x: 0.5, y: 0.5, z: 0 },
      size: { x: 50, y: 40, z: 60 },
      scale: { x: 0.025, y: 0.025, z: 0.025 },
      userScale: [1.25, 1.25, 1.25],
      rotation: { x: 0, y: 30, z: 0 },
      getAABB: () => ({
        min: { x: 4.5 - 0.625, y: 3.5 - 0.5, z: 0 },
        max: { x: 4.5 + 0.625, y: 3.5 + 0.5, z: 1.5 },
      }),
    };
    const realSprite = {
      id: 'detective_npc',
      objId: spId,
      pos: { x: 8, y: 6, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      _quadBounds: { left: -0.45, right: 0.45, bottom: 0, top: 1.35 },
      getGroundAnchorWorldPos: () => [8.5, 6.5, 0],
    };

    const selectedCalls = [];
    const engine = {
      _freecamActive: false,
      gl: { canvas: glCanvas },
      canvas: glCanvas,
      hudCanvas,
      renderManager: {
        uProjMat: projectionMatrix,
        camera: { uViewMat: viewMatrix, target: { x: 6, y: 6, z: 0 }, distance: 16, fov: 45 },
      },
      modeManager: {
        handleSelect: (_zone, entity, _cell, kind) => {
          selectedCalls.push({ kind, id: entity?.id });
          return true;
        },
      },
      spritz: {
        world: {
          currentZone: {
            id: 'study',
            objId: 1,
            bounds: [0, 0, 12, 12],
            size: [12, 12],
            getHeight: () => 0,
            spriteList: [realSprite],
            objectList: [realModelObj],
          },
          zoneList: [{ id: 'study', objId: 1 }],
          spriteList: [realSprite],
          objectList: [realModelObj],
          spriteDict: { detective_npc: realSprite },
          objectDict: { clockwork_desk: realModelObj },
        },
      },
    };
    const picker = new ScenePicker(engine);
    const mouse = new Mouse(engine);
    engine.scenePicker = picker;
    engine.inputManager = {
      mouse,
      isActionPressed: action => action === 'select',
    };

    // Click the 3D ModelObject through hudCanvas (1x CSS) while glCanvas is 2x Retina
    const objScreen = projectWorldToScreenPercent(4.5, 3.5, 0.8, projectionMatrix, viewMatrix);
    const objClientX = 40 + (objScreen.x / 100) * cssW;
    const objClientY = 20 + (objScreen.y / 100) * cssH;
    mouse.onMouseDown({
      target: hudCanvas,
      clientX: objClientX,
      clientY: objClientY,
      button: 0,
      preventDefault: () => {},
    });

    expect(mouse.position.x).toBeCloseTo((objScreen.x / 100) * cssW * dpr, 3);
    expect(mouse.clickedTarget?.kind).toBe('object');
    expect(mouse.clickedTarget?.id).toBe('clockwork_desk');
    expect(picker.getSelectedObject('sprite|object|tile')).toBe(objId);
    expect(selectedCalls[0]).toEqual({ kind: 'object', id: 'clockwork_desk' });

    // Click the billboard sprite at yaw=0.55 rad
    const spScreen = projectWorldToScreenPercent(8.5, 6.5, 0.7, projectionMatrix, viewMatrix);
    mouse.onMouseDown({
      target: hudCanvas,
      clientX: 40 + (spScreen.x / 100) * cssW,
      clientY: 20 + (spScreen.y / 100) * cssH,
      button: 0,
      preventDefault: () => {},
    });
    expect(mouse.clickedTarget?.kind).toBe('sprite');
    expect(mouse.clickedTarget?.id).toBe('detective_npc');
    expect(picker.getSelectedObject('sprite|object|tile')).toBe(spId);
    expect(selectedCalls[1]).toEqual({ kind: 'sprite', id: 'detective_npc' });
  });

  it('aligns Studio pickViewportTarget with Y-up 3D models and billboard sprites', () => {
    const cssW = 800;
    const cssH = 600;
    const camera = {
      centerX: 5,
      centerY: 5,
      centerZ: 0,
      distance: 14,
      fov: 45,
      angleX: 0.7,
      angleY: 0.4,
    };
    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(camera, '3D', cssW, cssH);
    const canvas = {
      width: cssW * 2,
      height: cssH * 2,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: cssW, height: cssH }),
    };

    const cells = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => 'FLOOR'));
    const modelMeshCache = new Map([
      [
        'props/pillar',
        {
          modelSpace: 'y-up',
          normScale: 0.1,
          vertexCount: 2,
          positions: new Float32Array([-5, 0, -5, 5, 18, 5]),
        },
      ],
    ]);
    const spritePreviewCache = new Map([
      ['npc/guard', { worldSize: [1.0, 1.5], scale: [1, 1, 1], aspectRatio: 0.67 }],
    ]);
    const scene = {
      cells,
      heights: [],
      tiles: {},
      geometry: {},
      viewMode: '3D',
      objects: [{ id: 'pillar_a', type: 'props/pillar', pos: [3, 4, 0], rotation: [0, 45, 0] }],
      sprites: [{ id: 'guard_1', type: 'npc/guard', pos: [7, 5, 0] }],
      lights: [],
      modelMeshCache,
      spritePreviewCache,
    };

    const objProj = projectWorldToScreenPercent(3.5, 4.5, 1.0, projectionMatrix, viewMatrix);
    const objPick = pickViewportTarget(
      (objProj.x / 100) * cssW,
      (objProj.y / 100) * cssH,
      camera,
      canvas,
      scene
    );
    expect(objPick.entity?.kind).toBe('object');
    expect(objPick.entity?.id).toBe('pillar_a');

    const spProj = projectWorldToScreenPercent(7.5, 5.5, 0.8, projectionMatrix, viewMatrix);
    const spPick = pickViewportTarget(
      (spProj.x / 100) * cssW,
      (spProj.y / 100) * cssH,
      camera,
      canvas,
      scene
    );
    expect(spPick.entity?.kind).toBe('sprite');
    expect(spPick.entity?.id).toBe('guard_1');
  });
});
