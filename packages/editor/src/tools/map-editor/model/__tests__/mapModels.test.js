import { describe, expect, it } from 'vitest';
import {
  discoverPackageModels,
  extractGltfAnimations,
  parseObjPreviewMesh,
  parseGltfPreviewMesh,
  evaluateGLTFAnimation,
} from '../mapModels.js';

function makeMinimalAnimatedGltf() {
  // Single triangle (3 vec3 positions) + 2 keyframe times (0, 2) + 2 translations ([0,0,0], [0,2,0])
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const times = new Float32Array([0, 2]);
  const trans = new Float32Array([0, 0, 0, 0, 2, 0]);

  const totalBytes = pos.byteLength + times.byteLength + trans.byteLength;
  const combined = new Uint8Array(totalBytes);
  combined.set(new Uint8Array(pos.buffer), 0);
  combined.set(new Uint8Array(times.buffer), pos.byteLength);
  combined.set(new Uint8Array(trans.buffer), pos.byteLength + times.byteLength);

  let binary = '';
  for (let i = 0; i < combined.length; i++) binary += String.fromCharCode(combined[i]);
  const dataUri = `data:application/octet-stream;base64,${btoa(binary)}`;

  return JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ uri: dataUri, byteLength: totalBytes }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: times.byteLength },
      { buffer: 0, byteOffset: pos.byteLength + times.byteLength, byteLength: trans.byteLength },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [2] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC3' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ name: 'Root', mesh: 0, translation: [0, 0, 0] }],
    animations: [
      {
        name: 'FloatUp',
        samplers: [{ input: 1, output: 2, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
      },
    ],
  });
}

describe('mapModels helpers', () => {
  it('discovers .obj (with companion .mtl), .gltf, .glb (with format priority), and 2D prop sprites', () => {
    const entries = [
      { fullName: 'models/crate.obj' },
      { fullName: 'models/crate.mtl' },
      { fullName: 'models/windmill.gltf' },
      { fullName: 'models/windmill.obj' },
      { fullName: 'models/hero.glb' },
      { fullName: 'models/hero.gltf' },
      { fullName: 'sprites/furniture/chair.json' },
      { fullName: 'sprites/characters/player.json' },
    ];

    const found = discoverPackageModels(entries);
    expect(found.map(m => `${m.type}:${m.format}`)).toEqual([
      'crate:obj',
      'hero:glb',
      'windmill:gltf',
      'furniture/chair:sprite',
    ]);

    const crate = found.find(m => m.type === 'crate');
    expect(crate.mtl).toBe('crate.mtl');
    expect(crate.path).toBe('models/crate.obj');
  });

  it('extracts embedded animation clip metadata from .gltf JSON', () => {
    const gltfText = makeMinimalAnimatedGltf();
    const clips = extractGltfAnimations(gltfText, false);
    expect(clips).toEqual([{ index: 0, name: 'FloatUp', channels: 1, duration: 2 }]);
  });

  it('parses .obj geometry into canonical Y-up preview buffers matching ModelObject scale & MTL colors', () => {
    const objText = [
      'usemtl wood',
      'v 0 0 0',
      'v 2 0 0',
      'v 2 4 0',
      'v 0 4 0',
      'f 1 2 3 4',
    ].join('\n');
    const mtlText = 'newmtl wood\nKd 0.6 0.4 0.2\n';

    const mesh = parseObjPreviewMesh(objText, mtlText);
    expect(mesh).not.toBeNull();
    // Quad triangulated into 2 triangles = 6 vertices
    expect(mesh.vertexCount).toBe(6);
    expect(mesh.positions.length).toBe(18);
    expect(mesh.normals.length).toBe(18);
    // Matches ModelObject OBJ normalization: 1 / max(spanX=2, spanY=4, spanZ=0.001) = 0.25
    expect(mesh.modelSpace).toBe('y-up');
    expect(mesh.normScale).toBeCloseTo(0.25, 5);
    expect(mesh.submeshes).toHaveLength(1);
    expect(mesh.submeshes[0].baseColor).toEqual([0.6, 0.4, 0.2]);
  });

  it('parses .gltf preview mesh and evaluates LINEAR looping animations', () => {
    const gltfText = makeMinimalAnimatedGltf();
    const mesh = parseGltfPreviewMesh(gltfText, false);
    expect(mesh).not.toBeNull();
    expect(mesh.vertexCount).toBe(3);
    expect(mesh.animations).toHaveLength(1);

    // At t = 1.0s (midpoint of [0..2]), translation should be [0, 1, 0]
    const midPose = evaluateGLTFAnimation(mesh.animations, mesh.nodes, 'FloatUp', 1.0, true);
    expect(midPose.get(0).translation[1]).toBeCloseTo(1.0, 5);

    // Looping at t = 3.0s wraps to t = 1.0s
    const loopPose = evaluateGLTFAnimation(mesh.animations, mesh.nodes, 'FloatUp', 3.0, true);
    expect(loopPose.get(0).translation[1]).toBeCloseTo(1.0, 5);

    // Non-looping clamps at duration (t = 2.0s -> y = 2.0)
    const clampedPose = evaluateGLTFAnimation(mesh.animations, mesh.nodes, 'FloatUp', 5.0, false);
    expect(clampedPose.get(0).translation[1]).toBeCloseTo(2.0, 5);
  });
});
