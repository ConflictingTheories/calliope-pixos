// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateManifest, validateMap, validateSprite } from '../../../../specs/src/validator.js';

const templatesIndexPath = path.resolve(__dirname, '../templates-index.json');
const templatesDir = path.resolve(__dirname, '../templates');
const templatesIndex = JSON.parse(fs.readFileSync(templatesIndexPath, 'utf8'));
const templatesData = {
  ...templatesIndex,
  templates: (templatesIndex.templates || []).map(meta =>
    JSON.parse(fs.readFileSync(path.join(templatesDir, `${meta.id}.json`), 'utf8'))
  ),
};

describe('Editor Templates Validation', () => {
  it('has 7 valid templates with non-empty PNGs and spec-compliant manifests, maps, and sprites', () => {
    expect(Array.isArray(templatesData.templates)).toBe(true);
    expect(templatesData.templates.length).toBeGreaterThanOrEqual(7);

    for (const tmpl of templatesData.templates) {
      const files = tmpl.files || {};
      expect(files['manifest.json']).toBeDefined();

      const chunkSize = fs.statSync(path.join(templatesDir, `${tmpl.id}.json`)).size;
      expect(
        chunkSize,
        `Template ${tmpl.id}.json (${Math.round(chunkSize / 1024)} KB) must stay <= 400 KB`
      ).toBeLessThanOrEqual(400 * 1024);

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

  it('TM-01: every template declares a genre and action-platformer ships VFX/HUD', () => {
    const byId = Object.fromEntries(templatesData.templates.map(t => [t.id, t]));

    for (const tmpl of templatesData.templates) {
      const m = tmpl.files['manifest.json'];
      expect(typeof m.genre, `Template ${tmpl.id} manifest must declare genre`).toBe('string');
      expect(m.genre.length).toBeGreaterThan(0);
    }

    // action-platformer previously had no tags and promised VFX pickups without shipping any.
    const ap = byId['action-platformer'];
    const am = ap.files['manifest.json'];
    expect(Array.isArray(am.tags) && am.tags.length > 0).toBe(true);
    expect(Array.isArray(am.vfx) && am.vfx.length > 0).toBe(true);
    expect(Array.isArray(am.hud)).toBe(false);
    expect(typeof am.hud).toBe('object');
    expect(am.hud).not.toBeNull();
    expect(Object.keys(ap.files).some(p => p.startsWith('vfx/') && p.endsWith('.vfx.json'))).toBe(
      true
    );
    expect(Object.keys(ap.files).some(p => p.startsWith('hud/') && p.endsWith('.json'))).toBe(true);

    // tactical-grid-rpg previously shipped an empty tactics update loop.
    const tg = byId['tactical-grid-rpg'];
    const tacticsUpdate = tg.files['modes/tactics/update.pxs'];
    expect(tacticsUpdate).not.toMatch(/return function\(time, params\) end/);
    expect(tacticsUpdate.length).toBeGreaterThan(200);

    // blank now demonstrates a multi-zone portal transition.
    const blank = byId['blank'];
    const bm = blank.files['manifest.json'];
    expect(bm.maps).toContain('crypt');
    expect(bm.initialZones).toContain('crypt');
    expect(blank.files['maps/crypt/map.json']).toBeDefined();
    expect(blank.files['maps/crypt/cells.json']).toBeDefined();
    const mainPortals = blank.files['maps/main/map.json'].portals || [];
    expect(mainPortals.some(p => p.targetZone === 'crypt')).toBe(true);
  });
});
