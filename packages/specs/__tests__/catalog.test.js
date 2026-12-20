import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../../../scripts/build-catalog.mjs';

describe('PixoSpritz Hub catalog.json generator', () => {
  it('builds a valid catalog containing all showcase demos with SHA-256 digests', () => {
    const catalog = buildCatalog();
    expect(catalog.schemaVersion).toBe('1.0.0');
    expect(catalog.count).toBeGreaterThanOrEqual(6);
    expect(catalog.cartridges).toHaveLength(catalog.count);

    const ids = catalog.cartridges.map(c => c.id);
    expect(ids).toContain('emberfall-haven');
    expect(ids).toContain('verdant-sanctum');
    expect(ids).toContain('skyward-citadel');
    expect(ids).toContain('aether-chronicles');
    expect(ids).toContain('example-spritz');
    expect(ids).toContain('yuletide-nocturne');
    expect(ids).not.toContain('balamb-garden');
    expect(ids).not.toContain('traverse-town');

    for (const c of catalog.cartridges) {
      expect(c.title).toBeTruthy();
      expect(c.manifestUrl).toBe(`/packages/demos/${c.id}/manifest.json`);
      expect(c.manifestSha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });
});
