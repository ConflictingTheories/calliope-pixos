import { describe, it, expect } from 'vitest';
import {
  getDirectionList,
  sanitizeSpriteId,
  stylizeSpriteFrame,
  buildBakedSpriteDefinition,
  buildBlenderCommand,
  buildSpritePixoscriptDeclaration,
  mapClipToCanonicalAction,
  selectCoreRpgClips,
} from '../spriteBakerEngine.js';
import {
  parseGltfAsset,
  parseObjAsset,
  parse3DModelAsset,
  evaluateGltfPose,
  mergeBounds,
  findBoneByHint,
} from '../gltfWebGLRenderer.js';
import { generateProceduralGlb } from '../../../tools/ai-generator/services/proceduralGenerators.js';

/** Builds a minimal valid GLB v2 binary with 1 triangle + 1 translation animation clip. */
function makeMinimalAnimatedGlb() {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 1, 0]);
  const times = new Float32Array([0, 0.5, 1.0]);
  const translations = new Float32Array([0, 0, 0, 0, 0.5, 0, 0, 0, 0]);
  const totalBin = positions.byteLength + times.byteLength + translations.byteLength;
  const bin = new Uint8Array(Math.ceil(totalBin / 4) * 4);
  bin.set(new Uint8Array(positions.buffer), 0);
  bin.set(new Uint8Array(times.buffer), positions.byteLength);
  bin.set(new Uint8Array(translations.buffer), positions.byteLength + times.byteLength);

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'HeroRoot', mesh: 0 }],
    meshes: [{ name: 'HeroMesh', primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: times.byteLength },
      {
        buffer: 0,
        byteOffset: positions.byteLength + times.byteLength,
        byteLength: translations.byteLength,
      },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 3, type: 'SCALAR' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC3' },
    ],
    animations: [
      {
        name: 'sprint',
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
        samplers: [{ input: 1, interpolation: 'LINEAR', output: 2 }],
      },
    ],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPaddedLen = Math.ceil(jsonRaw.length / 4) * 4;
  const jsonChunk = new Uint8Array(jsonPaddedLen);
  jsonChunk.fill(0x20);
  jsonChunk.set(jsonRaw);

  const totalLen = 12 + 8 + jsonChunk.length + 8 + bin.length;
  const glb = new Uint8Array(totalLen);
  const view = new DataView(glb.buffer);
  // GLB Header: magic 'glTF', version 2, length
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  // JSON chunk
  view.setUint32(12, jsonChunk.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonChunk, 20);
  // BIN chunk
  const binOff = 20 + jsonChunk.length;
  view.setUint32(binOff, bin.length, true);
  view.setUint32(binOff + 4, 0x004e4942, true);
  glb.set(bin, binOff + 8);
  return glb;
}

describe('3D-to-2.5HD Sprite Baker Engine', () => {
  it('maps 4-way and 8-way turntable directions matching the Blender utility convention', () => {
    const d4 = getDirectionList(4);
    expect(d4.map(d => d.id)).toEqual(['S', 'W', 'E', 'N']);
    expect(d4.map(d => d.angleDeg)).toEqual([0, 90, 270, 180]);

    const d8 = getDirectionList(8);
    expect(d8.map(d => d.id)).toEqual(['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']);
    expect(d8.map(d => d.angleDeg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
  });

  it('stylizeSpriteFrame applies crisp alpha cutout, cel quantization, and 1px dark outline', () => {
    const buf = new Uint8ClampedArray(5 * 5 * 4);
    const setPx = (x, y, r, g, b, a) => {
      const i = (y * 5 + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = a;
    };
    setPx(2, 2, 130, 200, 60, 240);
    setPx(1, 2, 130, 200, 60, 40);

    const out = stylizeSpriteFrame(buf, 5, 5, {
      alphaThreshold: 110,
      posterizeLevels: 8,
      outline: true,
      outlineColor: [20, 22, 34, 255],
      groundShadow: false,
    });

    const cIdx = (2 * 5 + 2) * 4;
    expect(out[cIdx + 3]).toBe(255);
    expect(out[cIdx]).toBe(146);

    for (const [nx, ny] of [
      [1, 2],
      [3, 2],
      [2, 1],
      [2, 3],
    ]) {
      const i = (ny * 5 + nx) * 4;
      expect(out[i]).toBe(20);
      expect(out[i + 1]).toBe(22);
      expect(out[i + 2]).toBe(34);
      expect(out[i + 3]).toBe(255);
    }
    expect(out[3]).toBe(0);
  });

  it('maps raw 3D clip names to canonical RPG actions and selects core RPG clips', () => {
    expect(mapClipToCanonicalAction('sprint')?.action).toBe('run');
    expect(mapClipToCanonicalAction('attack-melee-right')?.action).toBe('attack');
    expect(mapClipToCanonicalAction('die')?.action).toBe('die');

    const kenneyClips = [
      'static',
      'idle',
      'walk',
      'sprint',
      'jump',
      'fall',
      'die',
      'attack-melee-left',
      'attack-melee-right',
      'interact-right',
      'wheelchair-sit',
    ];
    const core = selectCoreRpgClips(kenneyClips, 6);
    expect(core).toContain('idle');
    expect(core).toContain('walk');
    expect(core).toContain('sprint');
    expect(core).toContain('attack-melee-right');
    expect(core).not.toContain('static');
  });

  it('buildBakedSpriteDefinition emits PixoSpritz v2 JSON with linked action aliases and PixoScript declaration', () => {
    const def = buildBakedSpriteDefinition({
      spriteId: 'Knight Hero.glb',
      cellWidth: 96,
      cellHeight: 128,
      dirCount: 8,
      clips: [
        { name: 'idle', frameCount: 4, fps: 4 },
        { name: 'sprint', frameCount: 6, fps: 10 },
        { name: 'attack-melee-right', frameCount: 4, fps: 12 },
      ],
    });

    expect(def.src).toBe('sprites/knight_hero.png');
    expect(def.tileSize).toEqual([96, 128]);
    expect(def.sheetSize).toEqual([14 * 96, 8 * 128]);
    expect(Object.keys(def.directions)).toEqual(['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']);
    expect(def.animations.idle).toEqual({ frames: [0, 1, 2, 3], speed: 4, loop: true });
    expect(def.animations.sprint).toEqual({
      frames: [4, 5, 6, 7, 8, 9],
      speed: 10,
      loop: true,
    });
    expect(def.animations.run).toMatchObject({
      frames: [4, 5, 6, 7, 8, 9],
      aliasOf: 'sprint',
    });
    expect(def.animations.attack).toMatchObject({
      frames: [10, 11, 12, 13],
      loop: false,
      aliasOf: 'attack-melee-right',
    });
    expect(def.actions).toEqual({
      idle: 'idle',
      run: 'sprint',
      attack: 'attack-melee-right',
    });

    const pxs = buildSpritePixoscriptDeclaration('knight_hero', def);
    expect(pxs).toContain('SPRITE_DECLARATIONS["knight_hero"]');
    expect(pxs).toContain('attack = "attack-melee-right"');
    expect(pxs).toContain('function play_knight_hero_action(actionName)');
  });

  it('parseGltfAsset and evaluateGltfPose decode binary GLB and interpolate animation keyframes', () => {
    const glb = makeMinimalAnimatedGlb();
    const asset = parseGltfAsset(glb);
    expect(asset.meshes).toHaveLength(1);
    expect(asset.animations).toHaveLength(1);
    expect(asset.animations[0].name).toBe('sprint');
    expect(asset.animations[0].duration).toBeCloseTo(1.0, 5);

    const p0 = evaluateGltfPose(asset, 'sprint', 0.0);
    const pMid = evaluateGltfPose(asset, 'sprint', 0.5);
    expect(p0.worldMatrices[0][13]).toBeCloseTo(0, 5);
    expect(pMid.worldMatrices[0][13]).toBeCloseTo(0.5, 5);
  });

  it('parseObjAsset and parse3DModelAsset decode Wavefront .obj + .mtl + texture references cleanly', () => {
    const obj = `
mtllib coin.mtl
usemtl colormap
v 0 0 0
v 1 0 0
v 0.5 1 0
vt 0 0
vt 1 0
vt 0.5 1
f 1/1 2/2 3/3
`;
    const mtl = `
newmtl colormap
Kd 1.0 0.85 0.2
map_Kd Textures/colormap.png
`;
    const asset = parse3DModelAsset(obj, { fileName: 'coin-gold.obj', mtlText: mtl });
    expect(asset.format).toBe('obj');
    expect(asset.meshes).toHaveLength(1);
    expect(asset.meshes[0].primitives[0].vertCount).toBe(3);
    expect(asset.materials[0].name).toBe('colormap');
    expect(asset.materials[0].baseColorFactor).toEqual([1.0, 0.85, 0.2, 1.0]);
    expect(asset.externalTextures).toEqual(['Textures/colormap.png']);
    expect(parseObjAsset(obj, mtl).bounds.size[0]).toBeCloseTo(1, 5);
  });

  it('buildBlenderCommand generates a valid headless Blender CLI invocation', () => {
    const cmd = buildBlenderCommand({
      blendFile: 'RPG Maker Character-Pixeled.blend',
      spriteId: 'Aurelia 3D',
      cellWidth: 96,
      cellHeight: 128,
      dirCount: 8,
      framesPerClip: 4,
      actions: ['Idle', 'Walk', 'Attack'],
      pixelate: true,
      outline: true,
      posterizeLevels: 12,
    });
    expect(cmd).toContain('blender -b "RPG Maker Character-Pixeled.blend"');
    expect(cmd).toContain('tools/blender/pixospritz_sprite_baker.py');
    expect(cmd).toContain('--name aurelia_3d');
    expect(cmd).toContain('--size 96x128');
    expect(cmd).toContain('--dirs 8');
    expect(cmd).toContain('--frames 4');
    expect(cmd).toContain('--actions Idle,Walk,Attack');
    expect(cmd).toContain('--pixelate');
    expect(cmd).toContain('--outline');
    expect(cmd).toContain('--posterize 12');
    expect(sanitizeSpriteId('Hero (v2).glb')).toBe('hero_v2');
  });

  it('supports modular --layers and --lock-bounds flags plus rigProfile/layerSlot metadata', () => {
    const cmd = buildBlenderCommand({
      blendFile: 'ModularHero.blend',
      spriteId: 'hero',
      layers: [
        { name: 'BodyMesh', slot: 'body' },
        { name: 'CapeMesh', slot: 'back' },
        { name: 'SwordMesh', slot: 'weapon' },
      ],
      lockBounds: true,
    });
    expect(cmd).toContain('--layers "BodyMesh:body,CapeMesh:back,SwordMesh:weapon"');
    expect(cmd).toContain('--lock-bounds');

    const overlayDef = buildBakedSpriteDefinition({
      spriteId: 'hero_cape',
      cellWidth: 96,
      cellHeight: 128,
      dirCount: 8,
      layerSlot: 'back',
      srcPath: 'sprites/overlays/back/hero_cape.png',
    });
    expect(overlayDef.layerSlot).toBe('back');
    expect(overlayDef.src).toBe('sprites/overlays/back/hero_cape.png');
    expect(overlayDef.rigProfile.id).toBe('rig_96x128_8dir');
  });

  it('mergeBounds, findBoneByHint, and generateProceduralGlb interoperate with parse3DModelAsset', () => {
    const combined = mergeBounds([
      { min: [-1, 0, -1], max: [1, 2, 1] },
      { min: [0.5, 1.5, -0.5], max: [2.5, 3, 0.5] },
    ]);
    expect(combined.min).toEqual([-1, 0, -1]);
    expect(combined.max).toEqual([2.5, 3, 1]);

    const mockAsset = {
      nodes: [{ name: 'Root' }, { name: 'Head' }, { name: 'Hand_R' }],
    };
    expect(findBoneByHint(mockAsset, 'weapon')).toBe(2);
    expect(findBoneByHint(mockAsset, 'hat')).toBe(1);

    const { glbBytes } = generateProceduralGlb({
      kind: 'sword',
      name: 'steel_sword',
      color: '#60a5fa',
    });
    const parsed = parse3DModelAsset(glbBytes, { fileName: 'steel_sword.glb' });
    expect(parsed.format).toBe('glb');
    expect(parsed.meshes).toHaveLength(1);
    expect(parsed.meshes[0].primitives[0].vertCount).toBeGreaterThan(0);
  });
});
