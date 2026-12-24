import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import EditorShell from '../EditorShell.jsx';
import AssetCatalog from '../AssetCatalog.jsx';
import CutscenePlayer from '../../tools/cutscene-tool/CutscenePlayer.jsx';
import { classifyHmrPath, applyPlaytestHmrPatch } from '../../playtest/playtestHmr.js';
import { runPreflightValidation } from '../../core/validation/preflightValidator.js';
import {
  getGeometryMaxZ,
  buildViewportCameraMatrices,
  projectWorldToScreenPercent,
} from 'pixospritz-core/engine/core/render/viewport/ViewportMeshBuilder.js';
import { renderViewportParticles3D } from 'pixospritz-core/engine/core/render/viewport/viewportModels.js';
import { reduceCameraCommand } from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import { sampleCutsceneParticles3D } from '../../tools/cutscene-tool/cutscenePreviewHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHELL_CSS_PATH = path.resolve(__dirname, '../EditorShell.css');

describe('Studio Audit Upgrades (Layout, Format Cohesion, HMR Parity, Spec Validation & Perf)', () => {
  it('does not crush multi-column tool layouts with stale EditorShell.css portal overrides', () => {
    const css = fs.readFileSync(SHELL_CSS_PATH, 'utf8');
    expect(css).not.toContain('.editor-shell__tool-stage .char-builder__body');
    expect(css).not.toContain('.editor-shell__tool-stage .ps-hud-studio-body');
    expect(css).not.toContain('.editor-shell__tool-stage .sprite-editor__body');
    expect(css).not.toContain('.editor-shell__tool-stage .sprite-baker__body');
    expect(css).not.toContain('.editor-shell__tool-stage .ps-menu-editor__body');
    expect(css).not.toContain('.editor-shell__tool-stage .geo-editor__workspace');
    expect(css).not.toContain('.editor-shell__tool-stage .ps-tileset-editor__sheet-body');
  });

  it('keeps top workspace pills synced with active formatMode and provides a statusbar format switcher', () => {
    const onToolChange = vi.fn();
    const { getByRole, queryByRole } = render(
      <EditorShell
        project={{ zip: {}, manifest: { title: 'Demo' }, dirtyPaths: [] }}
        activeTool="map-editor"
        onToolChange={onToolChange}
      >
        <div>stage</div>
      </EditorShell>
    );

    expect(queryByRole('tab', { name: 'World & Zone Linkages' })).toBeTruthy();

    const formatBtn = getByRole('button', { name: /Studio format: Game/i });
    expect(formatBtn.textContent).toContain('Format: Game');

    fireEvent.click(formatBtn); // Visual Novel
    expect(formatBtn.textContent).toContain('Format: Visual Novel');

    fireEvent.click(formatBtn); // Movie (hides world-overview in world workspace)
    expect(formatBtn.textContent).toContain('Format: Movie');
    expect(queryByRole('tab', { name: 'World & Zone Linkages' })).toBeNull();
  });

  it('lazily mounts collapsed AssetCatalog categories so opening Assets never blocks on hidden thumbnails', () => {
    const categories = [
      {
        key: 'textures',
        title: 'Textures',
        items: [
          {
            path: 'textures/hero.png',
            name: 'hero.png',
            displayName: 'hero.png',
            category: 'textures',
            links: [],
            referencedBy: [],
          },
        ],
      },
    ];
    const thumbnails = new Map([['textures/hero.png', 'blob:mock-hero']]);
    const { container, getByRole } = render(
      <AssetCatalog categories={categories} selectedId={null} thumbnails={thumbnails} />
    );

    // Collapsed by default: zero thumbnail images mounted
    expect(container.querySelectorAll('img').length).toBe(0);

    // Expanding mounts the lazy async thumbnail image
    fireEvent.click(getByRole('button', { name: /Textures/i }));
    const imgs = container.querySelectorAll('img');
    expect(imgs.length).toBe(1);
    expect(imgs[0].getAttribute('loading')).toBe('lazy');
    expect(imgs[0].getAttribute('decoding')).toBe('async');
  });

  it('supports camera roll, move, orbit, zoom, and interactive Cutscene Stage controls', () => {
    const rolled = reduceCameraCommand(null, 'roll', ['15'], {});
    expect(rolled.roll).toBe(15);
    expect(rolled.rotate).toBe(15);

    const moved = reduceCameraCommand(rolled, 'move', ['12', '8'], {});
    expect(moved.focusX).toBe(12);
    expect(moved.focusY).toBe(8);

    const orbited = reduceCameraCommand(moved, 'orbit', ['45', '55'], { roll: -10, distance: 12 });
    expect(orbited.yaw).toBe(45);
    expect(orbited.pitch).toBe(55);
    expect(orbited.roll).toBe(-10);
    expect(orbited.distance).toBe(12);

    // Verify native 3D camera roll in WebGL2 viewMatrix & world-to-screen projection
    const flatCam = buildViewportCameraMatrices(
      { centerX: 5, centerY: 5, distance: 12, angleX: 0.7, angleY: 0, roll: 0 },
      '3D',
      640,
      360
    );
    const rolledCam = buildViewportCameraMatrices(
      { centerX: 5, centerY: 5, distance: 12, angleX: 0.7, angleY: 0, roll: Math.PI / 6 },
      '3D',
      640,
      360
    );
    expect(rolledCam.viewMatrix[1]).not.toBeCloseTo(flatCam.viewMatrix[1], 3);
    const centerProj = projectWorldToScreenPercent(
      5,
      5,
      0,
      flatCam.projectionMatrix,
      flatCam.viewMatrix
    );
    expect(centerProj.x).toBeCloseTo(50, 0);
    expect(centerProj.y).toBeCloseTo(50, 0);

    const onInsertDirective = vi.fn();
    const { getByRole, container } = render(
      <CutscenePlayer
        scriptText={'@mode live\n@sprite hero walk 1 1\nHERO: Camera test.'}
        liveMapData={{
          cells: [
            ['FLOOR', 'FLOOR'],
            ['FLOOR', 'FLOOR'],
          ],
          tiles: {},
          geometry: {},
        }}
        onInsertDirective={onInsertDirective}
      />
    );

    // In 3D WebGL mode, actors render in-scene (no flat 2D sprite overlay) and roll is native 3D
    const viewport = container.querySelector('[data-scene-viewport="true"]');
    expect(viewport.getAttribute('data-webgl-3d')).toBe('true');
    expect(container.querySelector('.cutscene-player__sprite-wrap')).toBeNull();

    // Open interactive Camera controls
    fireEvent.click(getByRole('button', { name: /^Camera$/i }));

    // Adjust Roll slider and verify native 3D camera roll updates without CSS transform distortion
    const rollSlider = getByRole('slider', { name: 'Camera roll' });
    fireEvent.change(rollSlider, { target: { value: '18' } });
    expect(viewport.getAttribute('data-camera-roll')).toBe('18');
    expect(viewport.style.transform || '').toBe('');

    // Nudge camera movement & zoom
    fireEvent.click(getByRole('button', { name: 'Move camera right' }));
    fireEvent.click(getByRole('button', { name: 'Zoom in' }));

    // Insert @camera keyframe into script
    fireEvent.click(getByRole('button', { name: /^Keyframe$/i }));
    expect(onInsertDirective).toHaveBeenCalledTimes(1);
    expect(onInsertDirective.mock.calls[0][0]).toContain('@camera focus');
    expect(onInsertDirective.mock.calls[0][0]).toContain('@camera roll 18');

    // Reset camera clears roll
    fireEvent.click(getByRole('button', { name: /^Reset$/i }));
    expect(viewport.getAttribute('data-camera-roll')).toBe('0');
  });

  it('supports live Playtest HMR for heights, attributes, post-processing, characters, and UI/themes', async () => {
    expect(classifyHmrPath('maps/town/heights.json')).toBe('map');
    expect(classifyHmrPath('maps/town/attributes.json')).toBe('map');
    expect(classifyHmrPath('characters/hero.json')).toBe('character');
    expect(classifyHmrPath('ui/theme.json')).toBe('ui');
    expect(classifyHmrPath('menus/main.json')).toBe('ui');

    const rebuildMeshes = vi.fn();
    const applyPostProcessing = vi.fn();
    const loadChars = vi.fn();
    const applyTheme = vi.fn();
    const loadMenus = vi.fn();
    const emit = vi.fn();

    const engine = {
      spritz: {
        world: {
          currentZone: { id: 'town', rebuildMeshes },
          characters: { loadFromZip: loadChars },
        },
      },
      renderManager: { applyPostProcessing },
      uiManager: { applyTheme },
      menuManager: { loadMenus },
      _callbackManager: { emit },
    };
    const zip = { file: vi.fn() };

    const hRes = await applyPlaytestHmrPatch(
      engine,
      zip,
      'maps/town/heights.json',
      '[[0,1],[1,2]]'
    );
    expect(hRes.ok).toBe(true);
    expect(engine.spritz.world.currentZone.heights).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(rebuildMeshes).toHaveBeenCalledTimes(1);

    const ppRes = await applyPlaytestHmrPatch(
      engine,
      zip,
      'maps/town/map.json',
      JSON.stringify({ postProcessing: { bloom: { enabled: true } } })
    );
    expect(ppRes.ok).toBe(true);
    expect(applyPostProcessing).toHaveBeenCalledWith({ bloom: { enabled: true } });

    const cRes = await applyPlaytestHmrPatch(
      engine,
      zip,
      'characters/hero.json',
      JSON.stringify({ id: 'hero', name: 'Hero' })
    );
    expect(cRes.ok).toBe(true);
    expect(loadChars).toHaveBeenCalledTimes(1);

    const uiRes = await applyPlaytestHmrPatch(
      engine,
      zip,
      'ui/theme.json',
      JSON.stringify({ preset: 'cobalt' })
    );
    expect(uiRes.ok).toBe(true);
    expect(applyTheme).toHaveBeenCalledWith({ preset: 'cobalt' });

    const menuRes = await applyPlaytestHmrPatch(
      engine,
      zip,
      'menus/main.json',
      JSON.stringify({ menus: { main: { title: 'Main', items: [] } } })
    );
    expect(menuRes.ok).toBe(true);
    expect(loadMenus).toHaveBeenCalledWith({ main: { title: 'Main', items: [] } });
  });

  it('catches missing character sprites, sprite sheet images, and tileset textures in preflight validation', async () => {
    const files = new Map([
      [
        'manifest.json',
        JSON.stringify({
          title: 'Spec Test',
          version: '1.0.0',
          initialZones: ['main'],
          maps: ['main'],
          modes: ['explore'],
        }),
      ],
      ['maps/main/map.json', JSON.stringify({ tileset: 'village', sprites: [] })],
      ['maps/main/cells.json', JSON.stringify({ cells: [['FLOOR']] })],
      [
        'characters/hero.json',
        JSON.stringify({ id: 'hero', name: 'Hero', sprite: 'characters/missing_hero' }),
      ],
      ['sprites/npc.json', JSON.stringify({ src: 'textures/missing_npc.png', tileSize: [16, 16] })],
      [
        'tilesets/village/tileset.json',
        JSON.stringify({ image: 'textures/missing_atlas.png', tileSize: 16 }),
      ],
    ]);

    const result = await runPreflightValidation(files);
    const codes = result.issues.map(i => i.code);
    expect(codes).toContain('missing-character-sprite');
    expect(codes).toContain('missing-sprite-sheet');
    expect(codes).toContain('missing-tileset-texture');
  });

  it('memoizes getGeometryMaxZ accurately per geometry definition', () => {
    const geometry = {
      block: {
        vertices: [
          [
            [0, 0, 0],
            [1, 0, 0],
            [1, 1, 1.5],
          ],
        ],
      },
    };
    expect(getGeometryMaxZ(geometry, 'block')).toBe(1.5);
    expect(getGeometryMaxZ(geometry, 'block')).toBe(1.5);
    expect(getGeometryMaxZ(geometry, 'missing')).toBe(0);
  });

  it('samples and renders in-scene 3D cutscene VFX particles in WebGL2 with depthMask and additive blending', () => {
    const particles = sampleCutsceneParticles3D(
      [
        {
          id: 1,
          preset: 'fire',
          mapX: 4,
          mapY: 6,
          z: 0.5,
          count: 12,
          seed: 2,
          startedAt: 1000,
          duration: 800,
        },
      ],
      1200,
      () => 1.0
    );
    expect(particles.length).toBe(22);
    expect(particles[0].additive).toBe(true);
    expect(particles[0].pos[2]).toBeGreaterThanOrEqual(1.0);

    expect(
      sampleCutsceneParticles3D(
        [{ id: 2, preset: 'fire', mapX: 4, mapY: 6, startedAt: 1000, duration: 500 }],
        1600
      ).length
    ).toBe(0);

    const calls = { depthMask: [], blendFunc: [], drawArrays: 0 };
    const mockGl = {
      ARRAY_BUFFER: 34962,
      DYNAMIC_DRAW: 35048,
      TRIANGLES: 4,
      FLOAT: 5126,
      SRC_ALPHA: 770,
      ONE: 1,
      ONE_MINUS_SRC_ALPHA: 771,
      createBuffer: () => ({}),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      enableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      uniformMatrix4fv: vi.fn(),
      uniformMatrix3fv: vi.fn(),
      uniform3f: vi.fn(),
      uniform4f: vi.fn(),
      uniform1f: vi.fn(),
      depthMask: flag => calls.depthMask.push(flag),
      blendFunc: (s, d) => calls.blendFunc.push([s, d]),
      drawArrays: () => {
        calls.drawArrays += 1;
      },
    };
    const state = {
      scratch: {
        positions: new Float32Array(3 * 6 * 6),
        normals: new Float32Array(3 * 6 * 6),
        uvs: new Float32Array(2 * 6 * 6),
        buffers: null,
        gl: null,
      },
    };
    const info = {
      aVertexPosition: 0,
      aVertexNormal: 1,
      aTextureCoord: 2,
      uModelMatrix: {},
      uNormalMatrix: {},
      scale: {},
      useSampler: {},
      uIsBillboard: {},
      uUnlit: {},
      uDiffuse: {},
      colorMultiplier: {},
    };
    const cam = buildViewportCameraMatrices(
      { centerX: 4, centerY: 6, distance: 12, angleX: 0.7, angleY: 0, roll: 0.25 },
      '3D',
      640,
      360
    );

    renderViewportParticles3D(state, mockGl, info, particles.slice(0, 3), cam.viewMatrix);
    expect(calls.drawArrays).toBe(3);
    expect(calls.depthMask).toEqual([false, true]);
    expect(calls.blendFunc).toEqual([
      [770, 1],
      [770, 771],
    ]);
  });
});
