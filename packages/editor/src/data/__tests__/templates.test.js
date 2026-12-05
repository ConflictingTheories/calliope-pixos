// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateManifest, validateMap, validateSprite } from '../../../../specs/src/validator.js';

const templatesPath = path.resolve(__dirname, '../templates.json');
const templatesData = JSON.parse(fs.readFileSync(templatesPath, 'utf8'));

describe('Editor Templates Validation', () => {
  it('has 6 valid templates with non-empty 16-bit PNGs and spec-compliant manifests, maps, and sprites', () => {
    expect(Array.isArray(templatesData.templates)).toBe(true);
    expect(templatesData.templates.length).toBeGreaterThanOrEqual(6);

    for (const tmpl of templatesData.templates) {
      const files = tmpl.files || {};
      expect(files['manifest.json']).toBeDefined();

      const manifestRes = validateManifest(files['manifest.json']);
      const manifestErrs = manifestRes.issues.filter(i => i.severity === 'error');
      expect(manifestErrs, `Template ${tmpl.id} manifest errors`).toEqual([]);
      expect(manifestRes.valid).toBe(true);

      const mapEntries = Object.entries(files).filter(([p]) => p.endsWith('/map.json'));
      expect(mapEntries.length).toBeGreaterThan(0);
      for (const [p, mapJson] of mapEntries) {
        const res = validateMap(mapJson);
        const errs = res.issues.filter(i => i.severity === 'error');
        expect(errs, `Template ${tmpl.id} ${p} errors`).toEqual([]);
        expect(res.valid).toBe(true);
      }

      const spriteEntries = Object.entries(files).filter(
        ([p]) => p.startsWith('sprites/') && p.endsWith('.json')
      );
      expect(spriteEntries.length).toBeGreaterThan(0);
      for (const [p, spriteJson] of spriteEntries) {
        const res = validateSprite(spriteJson);
        const errs = res.issues.filter(i => i.severity === 'error');
        expect(errs, `Template ${tmpl.id} ${p} errors`).toEqual([]);
        expect(res.valid).toBe(true);
        expect(Array.isArray(spriteJson.hotspotOffset)).toBe(true);
      }

      const pngEntries = Object.entries(files).filter(([p]) => p.endsWith('.png'));
      expect(pngEntries.length).toBeGreaterThan(0);
      for (const [p, uri] of pngEntries) {
        expect(typeof uri, `Template ${tmpl.id} ${p} must be a data URI`).toBe('string');
        expect(uri.startsWith('data:image/png;base64,')).toBe(true);
        expect(uri.length).toBeGreaterThan(100);
      }
    }
  });
});
