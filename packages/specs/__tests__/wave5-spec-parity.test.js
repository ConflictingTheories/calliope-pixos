import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  constants,
  formats,
  math,
  validateDataTable,
  validateGeometry,
  validateLocale,
  validateMapSidecars,
  validateTiles,
  validateTileset,
  validateUniverse,
  validateVfx,
} from '../index.js';
import { Direction } from '../../core-js/src/engine/utils/enums.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const specsRoot = resolve(__dirname, '..');
const repoRoot = resolve(specsRoot, '..', '..');

describe('Wave 5 — Normative Spec Parity & Schemas', () => {
  it('locks Z-up right-handed constants across vector, camera, and transforms.glsl', () => {
    expect(math.vector.coordinateSystem.upAxis).toBe('+Z');
    expect(math.vector.coordinateSystem.handedness).toBe('right-handed');
    expect(math.vector.constants.UP).toEqual({ x: 0, y: 0, z: 1 });
    expect(math.vector.constants.DOWN).toEqual({ x: 0, y: 0, z: -1 });
    expect(math.vector.constants.FORWARD).toEqual({ x: 0, y: -1, z: 0 });
    expect(math.vector.constants.BACK).toEqual({ x: 0, y: 1, z: 0 });

    expect(math.camera.defaults.up).toEqual({ x: 0, y: 0, z: 1 });
    expect(math.camera.defaults.far).toBe(160);

    const transformsGlsl = readFileSync(join(specsRoot, 'shaders/common/transforms.glsl'), 'utf8');
    expect(transformsGlsl).toContain('up = vec3(0.0, 0.0, 1.0);');
    expect(transformsGlsl).toContain('worldPos.x - worldPos.y');
  });

  it('aligns lighting.glsl to MAX_LIGHTS 32 with Cook-Torrance GGX PBR helpers', () => {
    const lightingGlsl = readFileSync(join(specsRoot, 'shaders/common/lighting.glsl'), 'utf8');
    expect(lightingGlsl).toContain('#define MAX_LIGHTS 32');
    expect(lightingGlsl).toContain('distributionGGX');
    expect(lightingGlsl).toContain('geometrySmith');
    expect(lightingGlsl).toContain('fresnelSchlick');
    expect(lightingGlsl).toContain('calculateLightPBR');
  });

  it('matches directions.json bitmask to core-js Direction enum', () => {
    expect(constants.directions.bitmask.E).toBe(Direction.Right);
    expect(constants.directions.bitmask.N).toBe(Direction.Up);
    expect(constants.directions.bitmask.W).toBe(Direction.Left);
    expect(constants.directions.bitmask.S).toBe(Direction.Down);
    expect(constants.directions.bitmask.ALL).toBe(Direction.All);
    expect(constants.directions.spriteSheetRowOrder).toEqual([
      'S',
      'SW',
      'W',
      'NW',
      'N',
      'NE',
      'E',
      'SE',
    ]);
  });

  it('generate-c-headers.cjs emits SHADER_SPRITE and UNIFORM_MAT4 from shader-types.json', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'px-headers-'));
    try {
      execFileSync(
        process.execPath,
        [join(specsRoot, 'generate-c-headers.cjs'), '--output-dir', outDir],
        {
          cwd: specsRoot,
          stdio: 'pipe',
        }
      );
      const header = readFileSync(join(outDir, 'shader_types.h'), 'utf8');
      expect(header).toContain('SHADER_SPRITE');
      expect(header).toContain('UNIFORM_MAT4');
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('validates all 8 new normative JSON schemas and rejects invalid docs', () => {
    expect(formats.tileset.$id).toContain('tileset.schema.json');
    expect(validateTileset({ textures: { FLOOR: [0, 0] }, tileSize: 16 }).valid).toBe(true);
    expect(validateTileset({ tileSize: 16 }).valid).toBe(false);

    expect(validateTiles({ FLOOR: ['FLAT', 'FLOOR', 0] }).valid).toBe(true);
    expect(validateTiles({ FLOOR: 'not-an-array' }).valid).toBe(false);

    expect(
      validateGeometry({
        FLAT: {
          type: 15,
          vertices: [
            [
              [0, 0, 0],
              [1, 0, 0],
              [1, 1, 0],
            ],
          ],
          surfaces: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
            ],
          ],
        },
      }).valid
    ).toBe(true);
    expect(validateGeometry({ BAD: { type: 15 } }).valid).toBe(false);

    expect(validateMapSidecars({ cells: [['FLOOR']], heights: [[0]] }).valid).toBe(true);
    expect(validateVfx({ id: 'nova', durationMs: 600 }).valid).toBe(true);
    expect(validateVfx({ durationMs: 600 }).valid).toBe(false);

    expect(validateUniverse({ id: 'pixoverse', name: 'Pixoverse' }).valid).toBe(true);
    expect(validateUniverse({ id: 'INVALID UPPER', name: 'Bad' }).valid).toBe(false);

    expect(validateLocale({ locale: 'en', messages: { hello: 'Hi' } }).valid).toBe(true);
    expect(validateDataTable([{ id: 'potion', name: 'Potion' }]).valid).toBe(true);
    expect(validateDataTable({ entries: [{ name: 'Missing ID' }] }).valid).toBe(false);
  });

  it('documents all SpritzCut runtime directives and removes nonexistent aliases', () => {
    const doc = readFileSync(join(repoRoot, 'docs/specifications/cutscenes.md'), 'utf8');
    for (const directive of ['@voice', '@emotion', '@subtitle', '@branch', '@script', '@jump']) {
      expect(doc).toContain(directive);
    }
    for (const badAlias of ['@set_backdrop', '@show_cutout', '@load_zone']) {
      expect(doc).not.toContain(badAlias);
    }
  });
});
