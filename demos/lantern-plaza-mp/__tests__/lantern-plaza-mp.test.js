// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  validateManifest,
  validateMap,
  validateSprite,
} from '../../../packages/specs/src/validator.js';

const DEMO_DIR = path.resolve(__dirname, '..');

describe('Lantern Plaza MP Demo Integrity', () => {
  it('validates manifest.json, network/BYOC config, maps, and sprites against specs', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(DEMO_DIR, 'manifest.json'), 'utf8'));
    const mRes = validateManifest(manifest);
    expect(mRes.issues.filter(i => i.severity === 'error')).toEqual([]);
    expect(mRes.valid).toBe(true);
    expect(manifest.format).toBe('spritz');
    expect(manifest.network?.enabled).toBe(true);
    expect(manifest.byoc?.enabled).toBe(true);
    expect(Array.isArray(manifest.trophies) && manifest.trophies.length > 0).toBe(true);

    for (const mapId of manifest.maps || []) {
      const mapPath = path.join(DEMO_DIR, 'maps', mapId, 'map.json');
      expect(fs.existsSync(mapPath), `Missing map.json for ${mapId}`).toBe(true);
      const mapDoc = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
      const res = validateMap(mapDoc);
      expect(res.issues.filter(i => i.severity === 'error')).toEqual([]);
      expect(res.valid).toBe(true);
    }

    for (const spriteId of manifest.sprites || []) {
      const spritePath = path.join(DEMO_DIR, 'sprites', `${spriteId}.json`);
      if (!fs.existsSync(spritePath)) continue;
      const spriteDoc = JSON.parse(fs.readFileSync(spritePath, 'utf8'));
      const res = validateSprite(spriteDoc);
      expect(res.issues.filter(i => i.severity === 'error')).toEqual([]);
      expect(res.valid).toBe(true);
    }
  });
});
