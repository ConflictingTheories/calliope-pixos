import { describe, it, expect } from 'vitest';
import { DEMO_CATALOG, findDemoEntry, resolveSafeCartridgeUrl } from '../useDemoLoader.js';

describe('useDemoLoader catalog & URL guards (ED-08)', () => {
  it('registers all shipped demos including astral-sanctum, balamb-garden, traverse-town, and elemental-trials alias', () => {
    expect(DEMO_CATALOG.map(d => d.id)).toEqual([
      'emberfall-haven',
      'skyward-citadel',
      'verdant-sanctum',
      'aether-chronicles',
      'lantern-plaza-mp',
      'elemental-trials',
      'balamb-garden',
      'traverse-town',
      'astral-sanctum',
    ]);
    expect(findDemoEntry('astral-sanctum')?.fileName).toBe('astral-sanctum.pxz');
    expect(findDemoEntry('balamb-garden')?.fileName).toBe('balamb-garden.pxz');
    expect(findDemoEntry('example-spritz')?.id).toBe('elemental-trials');
    expect(findDemoEntry('EMBERFALL-HAVEN')?.id).toBe('emberfall-haven');
  });

  it('normalizes relative demo paths and rejects empty or unsupported schemes', () => {
    expect(resolveSafeCartridgeUrl('').ok).toBe(false);
    expect(resolveSafeCartridgeUrl('custom:demo.pxz').ok).toBe(false);

    expect(resolveSafeCartridgeUrl('demos/balamb-garden/balamb-garden.pxz')).toEqual({
      ok: true,
      url: '../demos/balamb-garden/balamb-garden.pxz',
    });
    expect(resolveSafeCartridgeUrl('/demos/lantern-plaza-mp/lantern-plaza-mp.pxz')).toEqual({
      ok: true,
      url: '../demos/lantern-plaza-mp/lantern-plaza-mp.pxz',
    });
  });
});
