// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateMap, validateSprite } from 'pixospritz-specs';

const demosDir = path.resolve('packages/demos');

/**
 * SPEC-01 — Demo map/sprite schema enforcement.
 *
 * Validates every demo map.json and sprite/*.json against the normative
 * schemas in packages/specs/formats/. Any error-level issue fails the test.
 * Unknown fields are reported as info (allowed per the additive-only
 * minor-version rule) and do not fail the test.
 */
function demoDirs() {
  return fs
    .readdirSync(demosDir, { withFileTypes: true })
    .filter(
      entry =>
        entry.isDirectory() &&
        !['packs', 'avatars', '__tests__', 'node_modules'].includes(entry.name)
    )
    .map(entry => entry.name)
    .sort();
}

function walkJson(dir, ext) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkJson(full, ext));
    else if (entry.isFile() && entry.name.endsWith(ext)) results.push(full);
  }
  return results;
}

function collectErrors(rel, validator, data) {
  const res = validator(data);
  return res.issues
    .filter(issue => issue.severity === 'error')
    .map(issue => `${rel}: ${issue.code} at ${issue.path || '<root>'} — ${issue.message}`);
}

describe('SPEC-01 · Demo map/sprite schema enforcement', () => {
  it('every demo map.json validates against the map schema with no errors', () => {
    const failures = [];
    let mapCount = 0;
    for (const id of demoDirs()) {
      const mapsDir = path.join(demosDir, id, 'maps');
      if (!fs.existsSync(mapsDir)) continue;
      for (const mapPath of walkJson(mapsDir, 'map.json')) {
        mapCount++;
        const rel = path.relative('packages', mapPath);
        const data = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
        failures.push(...collectErrors(rel, validateMap, data));
      }
    }
    expect(mapCount).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });

  it('every demo sprite JSON validates against the sprite schema with no errors', () => {
    const failures = [];
    let spriteCount = 0;
    for (const id of demoDirs()) {
      const spritesDir = path.join(demosDir, id, 'sprites');
      if (!fs.existsSync(spritesDir)) continue;
      for (const spritePath of walkJson(spritesDir, '.json')) {
        spriteCount++;
        const rel = path.relative('packages', spritePath);
        const data = JSON.parse(fs.readFileSync(spritePath, 'utf8'));
        failures.push(...collectErrors(rel, validateSprite, data));
      }
    }
    expect(spriteCount).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });
});
