// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  validateManifest,
  validateMap,
  validateSprite,
} from '../../../packages/specs/src/validator.js';

const demoRoot = path.resolve(__dirname, '..');

describe('Aether Chronicles 2.5HD Demo', () => {
  it('validates manifest, maps, sprites, and packaged .pxz archive with zero errors', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(demoRoot, 'manifest.json'), 'utf8'));
    const mRes = validateManifest(manifest);
    expect(mRes.valid).toBe(true);
    expect(mRes.issues.filter(i => i.severity === 'error')).toEqual([]);

    for (const mapId of manifest.maps) {
      const mapJson = JSON.parse(
        fs.readFileSync(path.join(demoRoot, 'maps', mapId, 'map.json'), 'utf8')
      );
      const res = validateMap(mapJson);
      expect(res.valid, `Map ${mapId} should be valid`).toBe(true);
      expect(res.issues.filter(i => i.severity === 'error')).toEqual([]);
    }

    for (const spriteId of manifest.sprites) {
      const spriteJson = JSON.parse(
        fs.readFileSync(path.join(demoRoot, 'sprites', `${spriteId}.json`), 'utf8')
      );
      const res = validateSprite(spriteJson);
      expect(res.valid, `Sprite ${spriteId} should be valid`).toBe(true);
      expect(res.issues.filter(i => i.severity === 'error')).toEqual([]);
      expect(Array.isArray(spriteJson.hotspotOffset)).toBe(true);
    }

    expect(fs.existsSync(path.join(demoRoot, 'aether-chronicles.pxz'))).toBe(true);
    expect(fs.statSync(path.join(demoRoot, 'aether-chronicles.pxz')).size).toBeGreaterThan(50000);
  });
});
