/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '../../../shared/components/Toast.jsx';
import UnifiedMapEditor from '../UnifiedMapEditor.jsx';

const flatGeom = {
  vertices: [
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
    ],
    [
      [0, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  ],
  surfaces: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 1],
      [0, 1],
    ],
  ],
};

const tileset = {
  src: 'tilesets/test.png',
  tileSize: 16,
  sheetSize: [64, 64],
  textures: { FLOOR: [0, 0] },
};

const animatedGltfText = JSON.stringify({
  asset: { version: '2.0' },
  accessors: [
    { componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1.5] },
    { componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [3.0] },
  ],
  animations: [
    {
      name: 'Spin',
      samplers: [{ input: 0, output: 0 }],
      channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }],
    },
    {
      name: 'Idle',
      samplers: [{ input: 1, output: 1 }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
    },
  ],
});

const crateObjText = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n';

function createMockZip() {
  const files = {
    'models/crate.obj': crateObjText,
    'models/crate.mtl': 'newmtl wood\nKd 0.6 0.4 0.2\n',
    'models/windmill.gltf': animatedGltfText,
    'sprites/furniture/chair.json': '{}',
  };
  const makeEntry = (fullName, text) => ({
    name: fullName.split('/').pop(),
    fullName,
    directory: false,
    getText: async () => text,
    getUint8Array: async () => new TextEncoder().encode(text),
  });
  return {
    entries: () => Object.entries(files).map(([k, v]) => makeEntry(k, v)),
  };
}

describe('UnifiedMapEditor 3D model (.obj/.gltf) placement & animation support', () => {
  it('lists .obj and .gltf models in Objects mode, exposes GLTF animation clips, and persists edits on save', async () => {
    const onSave = vi.fn();
    const onOpenAsset = vi.fn();
    const zip = createMockZip();

    const mapContent = {
      name: 'Model Test Map',
      tileset: 'test',
      bounds: [0, 0, 3, 3],
      cells: [
        ['FLOOR', 'FLOOR', 'FLOOR'],
        ['FLOOR', 'FLOOR', 'FLOOR'],
        ['FLOOR', 'FLOOR', 'FLOOR'],
      ],
      heights: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
      sprites: [],
      objects: [{ id: 'mill_1', type: 'windmill', pos: [1, 1, 0], facing: 'Down' }],
      lights: [],
    };

    render(
      <ToastProvider>
        <UnifiedMapEditor
          content={mapContent}
          tileset={tileset}
          geometry={{ FLAT: flatGeom }}
          tiles={{ FLOOR: ['FLAT', 'FLOOR', 0] }}
          textureAtlas={null}
          zip={zip}
          documentPath="maps/model_test/map.json"
          entryName="map.json"
          onSave={onSave}
          onOpenAsset={onOpenAsset}
        />
      </ToastProvider>
    );

    // Switch to Objects mode
    fireEvent.click(screen.getByRole('tab', { name: /Objects/i }));

    // Model selector dropdown lists .obj, .gltf, and 2D prop assets
    const modelSelect = await screen.findByLabelText(/Model \/ Object Asset/i);
    const optionTexts = Array.from(modelSelect.querySelectorAll('option')).map(o => o.textContent);
    expect(optionTexts).toContain('crate [OBJ]');
    expect(optionTexts).toContain('windmill [GLTF]');
    expect(optionTexts).toContain('furniture/chair [2D]');

    // Selecting the .gltf model in the placement dock reveals its embedded animation clips
    fireEvent.change(modelSelect, { target: { value: 'windmill' } });
    const placementClipSelect = await screen.findByLabelText(/Default Clip/i);
    await waitFor(() => {
      const clipOptions = Array.from(placementClipSelect.querySelectorAll('option')).map(
        o => o.value
      );
      expect(clipOptions).toContain('Spin');
      expect(clipOptions).toContain('Idle');
    });

    // Click placed object "mill_1" to open the right contextual Object Inspector
    fireEvent.click(screen.getByText('mill_1'));

    const inspectorClipSelect = await screen.findByLabelText(/^Clip$/i);
    fireEvent.change(inspectorClipSelect, { target: { value: 'Spin' } });

    // Edit playback speed in the inspector
    const speedInput = screen.getByLabelText(/^GLTF animation speed$/i);
    fireEvent.change(speedInput, { target: { value: '1.5' } });

    // Save map and confirm animation metadata is persisted in mapData.objects
    fireEvent.click(screen.getByRole('button', { name: /save map/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.objects).toHaveLength(1);
    expect(saved.objects[0]).toMatchObject({
      id: 'mill_1',
      type: 'windmill',
      animation: 'Spin',
      animationAutoplay: true,
      animationLoop: true,
      animationSpeed: 1.5,
    });

    // Switch placed object to .obj model in inspector and verify companion .mtl & asset link
    const inspectorModelSelect = screen.getByLabelText(/Object model asset/i);
    fireEvent.change(inspectorModelSelect, { target: { value: 'crate' } });
    expect(screen.getByText(/crate\.mtl/i)).toBeTruthy();

    const openBtn = screen.getByTitle('Open models/crate.obj');
    fireEvent.click(openBtn);
    expect(onOpenAsset).toHaveBeenCalledWith('models/crate.obj');
  });
});
