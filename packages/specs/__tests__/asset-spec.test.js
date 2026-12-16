import { describe, expect, it } from 'vitest';
import {
  ASSET_SPEC_EXAMPLES,
  FOOTSTEP_SURFACES,
  PIXOSPRITZ_BRAND_STYLE,
  PIXOSPRITZ_PALETTE_GROUPS,
  RIG_PROFILES,
  createAssetSpec,
  validateAssetSpec,
  validateAssetSpecCollection,
} from '../index.js';

describe('PixoSpritz Universal Asset Spec Sheet Contract', () => {
  it('validates canonical Fantasy, Sci-Fi, and Urban reference asset specs', () => {
    expect(Object.keys(ASSET_SPEC_EXAMPLES)).toEqual([
      'char_fantasy_ranger_01',
      'prop_scifi_holo_console_01',
      'tile_urban_crosswalk_01',
    ]);
    for (const [id, spec] of Object.entries(ASSET_SPEC_EXAMPLES)) {
      const res = validateAssetSpec(spec);
      expect(
        res.issues.filter(i => i.severity === 'error'),
        id
      ).toEqual([]);
      expect(res.valid).toBe(true);
    }
    expect(PIXOSPRITZ_BRAND_STYLE.canonicalTilePx).toBe(32);
    expect(PIXOSPRITZ_BRAND_STYLE.renderedTilePx).toBe(64);
    expect(PIXOSPRITZ_PALETTE_GROUPS.urban_neon_dusk_01).toBeDefined();
    expect(FOOTSTEP_SURFACES).toContain('asphalt');
    expect(RIG_PROFILES.rig_96x128_4dir).toBeDefined();
  });

  it('rejects invalid asset specs and duplicate asset_id collections', () => {
    const bad = validateAssetSpec({
      asset_id: 'BAD ID',
      asset_type: 'unknown',
      genre_tag: 'invalid',
    });
    expect(bad.valid).toBe(false);
    expect(bad.issues.length).toBeGreaterThanOrEqual(3);

    const dup = validateAssetSpecCollection([
      createAssetSpec({ asset_id: 'tile_dup_01' }),
      createAssetSpec({ asset_id: 'tile_dup_01' }),
    ]);
    expect(dup.valid).toBe(false);
    expect(dup.issues.some(i => i.code === 'duplicate-asset-id')).toBe(true);
  });

  it('constructs valid default specs via createAssetSpec', () => {
    const spec = createAssetSpec({
      asset_id: 'prop_scifi_crate_01',
      asset_type: 'sprite_prop',
      genre_tag: 'sci_fi',
      palette_group: 'scifi_spaceport_01',
    });
    const res = validateAssetSpec(spec);
    expect(res.valid).toBe(true);
  });
});
