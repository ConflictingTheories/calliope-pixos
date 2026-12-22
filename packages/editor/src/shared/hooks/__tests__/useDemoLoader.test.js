import { describe, it, expect } from 'vitest';
import { DEMO_CATALOG, findDemoEntry, resolveSafeCartridgeUrl } from '../useDemoLoader.js';

describe('useDemoLoader catalog & URL guards (ED-08)', () => {
  it('registers all 21 public original demos and excludes private-library demos', () => {
    expect(DEMO_CATALOG.map(d => d.id)).toEqual([
      'emberfall-haven',
      'skyward-citadel',
      'verdant-sanctum',
      'aether-chronicles',
      'lantern-plaza-mp',
      'elemental-trials',
      'astral-sanctum',
      'yuletide-nocturne',
      'moonlit-conservatory-vn',
      'clockwork-elegy-cinema',
      'midnight-frequency-podcast',
      'clockwork-manor-pnc',
      'prism-sanctuary-puzzle',
      'maple-hearth-life',
      'harborcrest-builder',
      'ashen-cathedral-souls',
      'blackwood-asylum-horror',
      'velvet-heist-stealth',
      'horizon-drift-infinite',
      'starwing-corridor-rail',
      'neon-breach-fps',
    ]);
    expect(findDemoEntry('astral-sanctum')?.fileName).toBe('astral-sanctum.pxz');
    expect(findDemoEntry('yuletide-nocturne')?.fileName).toBe('yuletide-nocturne.pxz');
    expect(findDemoEntry('moonlit-conservatory-vn')?.fileName).toBe('moonlit-conservatory-vn.pxz');
    expect(findDemoEntry('neon-breach-fps')?.fileName).toBe('neon-breach-fps.pxz');
    expect(findDemoEntry('balamb-garden')).toBeNull();
    expect(findDemoEntry('traverse-town')).toBeNull();
    expect(findDemoEntry('example-spritz')?.id).toBe('elemental-trials');
    expect(findDemoEntry('EMBERFALL-HAVEN')?.id).toBe('emberfall-haven');
  });

  it('normalizes relative demo paths and rejects empty or unsupported schemes', () => {
    expect(resolveSafeCartridgeUrl('').ok).toBe(false);
    expect(resolveSafeCartridgeUrl('custom:demo.pxz').ok).toBe(false);

    expect(resolveSafeCartridgeUrl('demos/astral-sanctum/astral-sanctum.pxz')).toEqual({
      ok: true,
      url: '../demos/astral-sanctum/astral-sanctum.pxz',
    });
    expect(resolveSafeCartridgeUrl('/demos/lantern-plaza-mp/lantern-plaza-mp.pxz')).toEqual({
      ok: true,
      url: '../demos/lantern-plaza-mp/lantern-plaza-mp.pxz',
    });
  });
});
