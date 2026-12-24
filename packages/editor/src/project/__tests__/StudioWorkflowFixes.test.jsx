import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }) => (
    <textarea
      aria-label="Mock shader code editor"
      value={value}
      onChange={e => onChange?.(e.target.value)}
    />
  ),
  loader: { config: vi.fn() },
}));

vi.mock('../../monacoSetup.js', () => ({
  monaco: {
    languages: {
      register: vi.fn(),
      setMonarchTokensProvider: vi.fn(),
      setLanguageConfiguration: vi.fn(),
      registerCompletionItemProvider: vi.fn(),
      registerHoverProvider: vi.fn(),
      getLanguages: vi.fn(() => []),
    },
    editor: { defineTheme: vi.fn(), setTheme: vi.fn() },
  },
}));

import CutscenePlayer from '../../tools/cutscene-tool/CutscenePlayer.jsx';
import SkyboxEditor from '../../tools/skybox-editor/SkyboxEditor.jsx';
import ShaderEditor from '../../tools/shader-editor/ShaderEditor.jsx';
import { buildParametricShape } from '../../tools/tileset-studio/lib/geometryPresets.js';
import TilesetStudio from '../../tools/tileset-studio/TilesetStudio.jsx';

describe('Studio UX & Workflow Regression Fixes', () => {
  it('CutscenePlayer keeps high-contrast dark stage, clean scrubber, and sized transport buttons independent of theme', () => {
    const { container } = render(
      <CutscenePlayer scriptText={'HERO: Hello from the stage!\nwaitInput\n'} />
    );
    const stage = container.querySelector('[data-cutscene-stage="true"]');
    const controls = container.querySelector('.stageControls');
    const scrubber = container.querySelector('input[type="range"]');
    const playBtn = screen.getByRole('button', { name: 'Play' });
    expect(stage).toBeTruthy();
    expect(stage.className).toContain('cutscene-player__stage');
    expect(container.querySelector('.platform')).toBeNull();
    // Dialogue overlay stays cleanly hidden while idle (no "(press Play)" placeholder)
    expect(container.querySelector('.dialogueBox')).toBeNull();
    expect(controls.className).toContain('cutscene-player__controls');
    expect(scrubber.className).toContain('cutscene-player__scrub-range');
    expect(playBtn.className).toContain('ps-btn-small');
    expect(playBtn.className).toContain('cutscene-player__btn-play');
    expect(playBtn.className).not.toContain('ps-btn-sm ');
    // Scrubbing to the dialogue step mounts the styled dialogue overlay
    fireEvent.change(scrubber, { target: { value: '1' } });
    const dialogue = container.querySelector('.dialogueBox');
    expect(dialogue).toBeTruthy();
    expect(dialogue.className).toContain('cutscene-player__dialogue');
  });

  it('SkyboxEditor exposes Built-in Presets, Package Textures, and Custom Shaders modes', () => {
    const onApply = vi.fn();
    render(
      <SkyboxEditor
        maps={['town']}
        initialMapId="town"
        readMapSkybox={async () => ({ shader: 'cosmic', texture: '', timeScale: 1, tint: '' })}
        textures={[
          {
            name: 'sky_clouds.png',
            path: 'images/sky_clouds.png',
            uri: 'data:image/png;base64,AA==',
          },
        ]}
        shaders={[{ name: 'aurora.pxsl', path: 'shaders/aurora.pxsl' }]}
        readShader={async () => '@shader "Aurora"'}
        onApply={onApply}
      />
    );

    expect(screen.getByText(/Built-in Presets/i)).toBeTruthy();
    expect(screen.getByText(/Package Textures/i)).toBeTruthy();
    expect(screen.getByText(/Custom Shaders/i)).toBeTruthy();

    fireEvent.click(screen.getByText(/Package Textures/i));
    fireEvent.click(screen.getByText('sky_clouds.png'));
    fireEvent.click(screen.getByRole('button', { name: 'Apply to map' }));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        mapId: 'town',
        texture: 'images/sky_clouds.png',
      })
    );
  });

  it('ShaderEditor always shows package shader selector and Apply-to-Map bar', async () => {
    const onSave = vi.fn(async () => {});
    const onApplyToMap = vi.fn(async () => {});
    render(
      <ShaderEditor
        path="shaders/aurora.pxsl"
        content={'@shader "Aurora"'}
        shaders={[{ name: 'aurora.pxsl', path: 'shaders/aurora.pxsl' }]}
        maps={['town']}
        onSave={onSave}
        onApplyToMap={onApplyToMap}
      />
    );

    expect(screen.getByLabelText('Choose a shader asset')).toBeTruthy();
    expect(screen.getByLabelText('Target map')).toBeTruthy();
    expect(screen.getByLabelText('Shader usage slot')).toBeTruthy();

    fireEvent.click(screen.getByText('Save & Apply'));
    expect(onSave).toHaveBeenCalled();
  });

  it('buildParametricShape builds parametric box, ramp, and stepped shapes with auto UVs', () => {
    const box = buildParametricShape({
      mode: 'box',
      widthX: 0.5,
      depthY: 0.5,
      heightZ: 1,
      baseZ: 0,
    });
    expect(box.vertices.length).toBe(10);
    expect(box.surfaces.length).toBe(10);
    expect(box.type).toBe(0);

    const ramp = buildParametricShape({
      mode: 'ramp_n',
      widthX: 1,
      depthY: 1,
      heightZ: 1,
      baseZ: 0,
    });
    expect(ramp.vertices.length).toBe(6);
    expect(ramp.type).toBe(2);

    const steps = buildParametricShape({ mode: 'steps', steps: 4 });
    expect(steps.vertices.length).toBe(16);
    expect(steps.type).toBe(2);
  });

  it('TilesetStudio renders unified Atlas, Geometry, and Tile Composer tabs', () => {
    render(
      <TilesetStudio
        initialTilesetText={JSON.stringify({ tileSize: 32, textures: { FLOOR: [0, 0] } })}
        initialTilesText={JSON.stringify({ FLOOR: ['FLAT_ALL', 'FLOOR', 0] })}
        initialGeometryText={JSON.stringify({ FLAT_ALL: { vertices: [], surfaces: [], type: 15 } })}
        images={[]}
      />
    );
    expect(screen.getByRole('tab', { name: /Atlas & Materials/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Geometry Bricks/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Tile Composer/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /2\.5HD Sandbox/i })).toBeTruthy();
  });
});
