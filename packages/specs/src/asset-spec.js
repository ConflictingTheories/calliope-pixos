/**
 * PixoSpritz Universal 2.5D HD Asset Spec Contract & Brand Visual Style Guide.
 *
 * Shared across `pixospritz-specs`, pack/template/demo generators, and
 * Studio/CI asset validation gates.
 */
import { validateAssetSpec as validateAssetSpecSchema } from './validator.js';

export const PIXOSPRITZ_BRAND_STYLE = Object.freeze({
  brandName: 'PixoSpritz',
  inkHex: '#181224',
  inkRgba: Object.freeze([24, 18, 36, 255]),
  keyLightRule: 'top-left 45 deg key light + world-space directional/point light response',
  canonicalTilePx: 32,
  renderedTilePx: 64,
  worldUnitsPerTile: 1.0,
  canonicalCharacterLogicalPx: Object.freeze([48, 64]),
  renderedCharacterPx: Object.freeze([96, 128]),
  defaultPivotAnchor: 'bottom_center_ground',
  signalColors: Object.freeze({
    obsidianBg: '#0a0a12',
    surface: '#0f0f1a',
    elevated: '#151520',
    primary: '#ececf1',
    teal: '#4ecdc4',
    gold: '#fbbf24',
    ember: '#f97316',
    pink: '#ff6b9d',
    success: '#22c55e',
    info: '#3b82f6',
  }),
});

export const FOOTSTEP_SURFACES = Object.freeze([
  'stone',
  'grass',
  'dirt',
  'wood',
  'metal',
  'asphalt',
  'wet_asphalt',
  'concrete',
  'metal_grate',
  'water',
  'crystal',
  'carpet',
  'snow',
]);

export const PIXOSPRITZ_PALETTE_GROUPS = Object.freeze({
  fantasy_verdant_01: Object.freeze({
    id: 'fantasy_verdant_01',
    genre: 'fantasy',
    ink: '#181224',
    shadow: '#1b301c',
    dark: '#2c542b',
    base: '#458038',
    light: '#6dad47',
    hi: '#a6db69',
    accent: '#4ecdc4',
    accentHi: '#a6fff4',
    altAccent: '#8c6239',
    altLight: '#b88a58',
  }),
  fantasy_citadel_01: Object.freeze({
    id: 'fantasy_citadel_01',
    genre: 'fantasy',
    ink: '#181224',
    shadow: '#1a1626',
    dark: '#2e2940',
    base: '#4e4866',
    light: '#736c8f',
    hi: '#a39cc2',
    accent: '#fbbf24',
    accentHi: '#ffe89e',
    altAccent: '#9b4de0',
  }),
  fantasy_ruins_01: Object.freeze({
    id: 'fantasy_ruins_01',
    genre: 'fantasy',
    ink: '#181224',
    shadow: '#252924',
    dark: '#42473e',
    base: '#6f7568',
    light: '#949b8c',
    hi: '#c2c9b8',
    accent: '#4ecdc4',
    accentHi: '#a6fff4',
    altAccent: '#4f7a3d',
  }),
  fantasy_celestial_01: Object.freeze({
    id: 'fantasy_celestial_01',
    genre: 'fantasy',
    ink: '#181224',
    shadow: '#121029',
    dark: '#23204a',
    base: '#4a4c7a',
    light: '#767ab0',
    hi: '#b5bbf0',
    accent: '#8a5cff',
    accentHi: '#d4c2ff',
    altAccent: '#4ecdc4',
  }),
  scifi_spaceport_01: Object.freeze({
    id: 'scifi_spaceport_01',
    genre: 'sci_fi',
    ink: '#181224',
    shadow: '#141b29',
    dark: '#222d40',
    base: '#4b5b73',
    light: '#7487a1',
    hi: '#a8bbd4',
    accent: '#4ecdc4',
    accentHi: '#9ef9f3',
    altAccent: '#6d4aff',
  }),
  scifi_magitek_01: Object.freeze({
    id: 'scifi_magitek_01',
    genre: 'sci_fi',
    ink: '#181224',
    shadow: '#241a15',
    dark: '#453126',
    base: '#6e5240',
    light: '#997358',
    hi: '#cc9f76',
    accent: '#38c97a',
    accentHi: '#9effc8',
    altAccent: '#f97316',
  }),
  urban_neon_dusk_01: Object.freeze({
    id: 'urban_neon_dusk_01',
    genre: 'urban',
    ink: '#181224',
    shadow: '#11131e',
    dark: '#202436',
    base: '#383e57',
    light: '#596280',
    hi: '#8994b5',
    accent: '#4ecdc4',
    accentHi: '#a6fff8',
    altAccent: '#ff6b9d',
    altLight: '#fbbf24',
  }),
  urban_daylight_neutral: Object.freeze({
    id: 'urban_daylight_neutral',
    genre: 'urban',
    ink: '#181224',
    shadow: '#1e222b',
    dark: '#353b4a',
    base: '#5a6275',
    light: '#828ba1',
    hi: '#b5bed1',
    accent: '#fbbf24',
    accentHi: '#fef08a',
    altAccent: '#4ecdc4',
    altLight: '#e2e8f0',
  }),
  shared_interactive_01: Object.freeze({
    id: 'shared_interactive_01',
    genre: 'shared',
    ink: '#181224',
    shadow: '#1c1714',
    dark: '#3b2d23',
    base: '#6e5038',
    light: '#9e7652',
    hi: '#d4aa7d',
    accent: '#fbbf24',
    accentHi: '#fff0a6',
    altAccent: '#4ecdc4',
  }),
});

export const ASSET_SPEC_EXAMPLES = Object.freeze({
  char_fantasy_ranger_01: Object.freeze({
    asset_id: 'char_fantasy_ranger_01',
    asset_type: 'sprite_char',
    genre_tag: 'fantasy',
    layer_role: 'playable_plane',
    status: 'art_approved',
    canonical_tile_px: 32,
    world_units_per_tile: 1.0,
    target_texel_density: '32 px/unit (2x crisp -> 64 px/unit)',
    dimensions_world_units: '0.8 x 0.8 x 1.75',
    dimensions_px: '96x128',
    pivot_anchor: 'bottom_center_ground',
    socket_anchors: ['hand_r', 'bow_nock', 'hat_crown', 'ground_shadow'],
    collision_shape: 'capsule_2d',
    collision_offset_rules:
      'Tight 0.45 x 0.45 unit circle/capsule at feet; exclude cape and bow overhang',
    shading_model: 'pixel_lit_2d',
    key_light_rule: PIXOSPRITZ_BRAND_STYLE.keyLightRule,
    palette_group: 'fantasy_verdant_01',
    maps_included: ['albedo', 'normal_2d', 'emissive'],
    tiling_mode: 'non_tileable',
    readability_tier: 'hero_high_contrast',
    anim_fps: 12,
    frame_grid_px: '96x128 per cell (2x crisp 48x64 logical), 8 directions (hd2d_96x128_8dir)',
    states_and_loops: {
      idle: 'loop',
      walk: 'loop',
      sprint: 'loop',
      bow_draw: 'once',
      bow_release: 'once',
      dodge: 'once',
      hit_stagger: 'once',
      ko: 'once',
    },
    gameplay_frame_events: ['frame 4: arrow_spawn', 'frame 4: sfx_bow_twang'],
    vfx_hooks: ['spawn_dust_on_step', 'bow_rune_glow'],
    audio_hooks: ['footstep_surface_query', 'sfx_bow_twang'],
    lod_or_scale_tiers: 'LOD0 full 2x crisp, shadow_proxy_simple',
    max_draw_calls_or_batches: '1 billboard draw call (instanced shadow proxy)',
    vram_target_kb: 128,
  }),

  prop_scifi_holo_console_01: Object.freeze({
    asset_id: 'prop_scifi_holo_console_01',
    asset_type: 'mesh_3d',
    genre_tag: 'sci_fi',
    layer_role: 'interactive_entity',
    status: 'art_approved',
    canonical_tile_px: 32,
    world_units_per_tile: 1.0,
    target_texel_density: '32 px/unit matched world texel density',
    dimensions_world_units: '1.0 x 0.6 x 1.4',
    dimensions_px: '64x64',
    pivot_anchor: 'bottom_center_ground',
    socket_anchors: ['screen_center', 'interaction_front', 'ground_shadow'],
    collision_shape: 'box_3d',
    collision_offset_rules:
      'Solid 1.0 x 0.6 x 1.4 chassis + separate 1.4 x 1.2 interaction trigger zone in front',
    shading_model: 'hybrid_pbr_3d',
    key_light_rule: PIXOSPRITZ_BRAND_STYLE.keyLightRule,
    palette_group: 'scifi_spaceport_01',
    maps_included: ['albedo', 'roughness', 'metallic', 'normal', 'emissive'],
    tiling_mode: 'non_tileable',
    readability_tier: 'interactive_clear',
    anim_fps: 10,
    frame_grid_px: '64x64 screen overlay strip',
    states_and_loops: {
      boot: 'once',
      active_scan: 'loop',
      alert_red: 'loop',
      powered_down: 'once',
    },
    gameplay_frame_events: ['frame 1: console_boot_chime'],
    vfx_hooks: ['vfx_spark_burst', 'point_light_floor_spill'],
    audio_hooks: ['sfx_console_beep', 'interact_chime'],
    lod_or_scale_tiers: 'LOD0 full chassis + animated screen, LOD1 static screen',
    max_draw_calls_or_batches: '1 static batch + 1 emissive screen overlay',
    vram_target_kb: 96,
  }),

  tile_urban_crosswalk_01: Object.freeze({
    asset_id: 'tile_urban_crosswalk_01',
    asset_type: 'tile_set',
    genre_tag: 'urban',
    layer_role: 'playable_plane',
    status: 'art_approved',
    canonical_tile_px: 32,
    world_units_per_tile: 1.0,
    target_texel_density: '32 px/unit (2x crisp -> 64 px/unit)',
    dimensions_world_units: '1.0 x 1.0 x 0.15',
    dimensions_px: '512x512',
    pivot_anchor: 'top_left',
    socket_anchors: ['curb_edge_n', 'curb_edge_s'],
    collision_shape: 'polygon_walkable',
    collision_offset_rules:
      'Ground tiles snap to (x, 0, z); curbs expose clean 0.15m (~5px) step edge',
    shading_model: 'pixel_lit_2d',
    key_light_rule: PIXOSPRITZ_BRAND_STYLE.keyLightRule,
    palette_group: 'urban_neon_dusk_01',
    maps_included: ['albedo', 'normal_2d', 'mask_wear', 'emissive'],
    tiling_mode: 'atlas_cell_padded_2px',
    readability_tier: 'mid_ground_soft',
    anim_fps: 10,
    frame_grid_px: '64x64 per cell, 8x8 atlas',
    states_and_loops: {
      static_road: 'loop',
      neon_sign: 'loop',
      traffic_signal: 'loop',
    },
    gameplay_frame_events: [],
    vfx_hooks: ['wet_asphalt_specular_glint', 'neon_puddle_spill'],
    audio_hooks: ['footstep_surface_query'],
    lod_or_scale_tiers: 'Single merged chunk mesh + mipmapped nearest sampling',
    max_draw_calls_or_batches: '1 chunk draw call per zone',
    vram_target_kb: 256,
  }),
});

/**
 * Builds a complete Universal Asset Spec Sheet record with PixoSpritz defaults.
 * @param {object} overrides
 * @returns {object}
 */
export function createAssetSpec(overrides = {}) {
  return {
    asset_id: 'asset_unnamed_01',
    asset_type: 'tile_set',
    genre_tag: 'shared',
    layer_role: 'playable_plane',
    status: 'engine_integrated',
    canonical_tile_px: PIXOSPRITZ_BRAND_STYLE.canonicalTilePx,
    world_units_per_tile: PIXOSPRITZ_BRAND_STYLE.worldUnitsPerTile,
    target_texel_density: '32 px/unit (2x crisp -> 64 px/unit)',
    dimensions_world_units: '1.0 x 1.0 x 1.0',
    dimensions_px: '64x64',
    pivot_anchor: PIXOSPRITZ_BRAND_STYLE.defaultPivotAnchor,
    socket_anchors: ['ground_shadow'],
    collision_shape: 'box_3d',
    collision_offset_rules: 'Separate gameplay footprint from visual overhang/limbs',
    shading_model: 'pixel_lit_2d',
    key_light_rule: PIXOSPRITZ_BRAND_STYLE.keyLightRule,
    palette_group: 'shared_interactive_01',
    maps_included: ['albedo', 'emissive'],
    tiling_mode: 'non_tileable',
    readability_tier: 'interactive_clear',
    anim_fps: 12,
    frame_grid_px: '64x64 per cell',
    states_and_loops: { idle: 'loop' },
    gameplay_frame_events: [],
    vfx_hooks: [],
    audio_hooks: [],
    lod_or_scale_tiers: 'LOD0 full 2x crisp, shadow_proxy_simple',
    max_draw_calls_or_batches: '1 batched draw call',
    vram_target_kb: 128,
    ...overrides,
  };
}

/**
 * Validates a single Universal Asset Spec document against `asset-spec.schema.json`.
 * @param {object} doc
 * @param {object} [opts]
 * @returns {{ valid: boolean, issues: Array }}
 */
export function validateAssetSpec(doc, opts = {}) {
  return validateAssetSpecSchema(doc, opts);
}

/**
 * Validates an array of Asset Spec documents, enforcing unique `asset_id`s.
 * @param {Array<object>} docs
 * @param {object} [opts]
 * @returns {{ valid: boolean, issues: Array }}
 */
export function validateAssetSpecCollection(docs, opts = {}) {
  const issues = [];
  if (!Array.isArray(docs)) {
    return {
      valid: false,
      issues: [
        {
          code: 'wrong-type',
          path: '',
          severity: 'error',
          message: 'Asset specs collection must be an array',
        },
      ],
    };
  }
  const seen = new Set();
  docs.forEach((doc, idx) => {
    const res = validateAssetSpecSchema(doc, opts);
    for (const issue of res.issues) {
      issues.push({
        ...issue,
        path: issue.path ? `[${idx}].${issue.path}` : `[${idx}]`,
      });
    }
    if (doc && typeof doc.asset_id === 'string') {
      if (seen.has(doc.asset_id)) {
        issues.push({
          code: 'duplicate-asset-id',
          path: `[${idx}].asset_id`,
          severity: 'error',
          message: `Duplicate asset_id "${doc.asset_id}"`,
        });
      }
      seen.add(doc.asset_id);
    }
  });
  return {
    valid: !issues.some(i => i.severity === 'error'),
    issues,
  };
}
