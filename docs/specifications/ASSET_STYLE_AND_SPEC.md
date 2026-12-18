# PixoSpritz 2.5D HD Visual Style & Universal Asset Spec Sheet

Normative style guide and per-asset contract for all **PixoSpritz** demos, `.pxpack` bundles, and Studio starter templates across **Fantasy**, **Sci-Fi**, **Urban**, and **Shared** genres.

Machine-readable schema: [`asset-spec.schema.json`](../../packages/specs/formats/asset-spec.schema.json) · Validator & brand constants: [`asset-spec.js`](../../packages/specs/src/asset-spec.js).

---

## 1. PixoSpritz Brand Visual Language

- **Canonical Pixel Resolution & 2× Crisp Sampling:** Base tile geometry operates at `32 px = 1.0 world unit` and ships as `2×` nearest-neighbor crisp `64×64` atlas cells (`512×512` or `1024×512` sheets). Base characters operate at `48×64` logical pixels (`2×` crisp `96×128` cells on `384×512` 8-dir (`hd2d_96x128_8dir` canonical; 4-dir compatibility profiles also supported) sheets).
- **Signature Ink & Silhouette Readability:** Playable sprites and interactive props use a unified `#181224` (dark obsidian-plum) 1-logical-pixel outline and sit cleanly above a grounded contact shadow at `anchor: [0.5, 0.92]`.
- **Top-Left 45° Key Light & Hue-Shifted Ramps:** Shading shifts highlights slightly warmer and shadows slightly cooler/plum-indigo so terrain recedes softly (`mid_ground_soft` / `bg_low_contrast`) while heroes and interactables pop (`hero_high_contrast` / `interactive_clear`).
- **Brand Signal Accents:** Aligned with [`tokens.css`](../../packages/tokens/tokens.css) — Obsidian `#0a0a12`, Teal `#4ecdc4`, Warm Gold `#fbbf24`, Ember `#f97316`, and Neon Rose `#ff6b9d`.
- **Watertight 2.5D Geometry & Surface-Aware Audio:** Tilesets pair crisp 2× pixel atlases with watertight 3D block geometry (`FLAT`, `WALL_*`, `STAIR_*`, `PILLAR_3D`, `ARCH_*`, `BRIDGE_DECK_3D`, `CONSOLE_3D`, `CURB_N_3D`) and `tileMetadata.<tile>.footstepSurface` (`stone`, `grass`, `dirt`, `wood`, `metal`, `asphalt`, `wet_asphalt`, `concrete`, `metal_grate`, `water`, `crystal`, `carpet`, `snow`).

---

## 2. Universal Asset Spec Sheet (Per-Asset Contract)

Every asset or asset family declares a JSON record validated by `validateAssetSpec` / `validateAssetSpecCollection` (stored in `data/asset-specs.json` for demos/templates and `assetSpecs[]` in `.pxpack` manifests):

```yaml
asset_id: '' # e.g., char_hero_vanguard_01 | tile_urban_asphalt_01 | prop_scifi_terminal_02
asset_type: '' # sprite_char | sprite_prop | tile_set | mesh_3d | vfx_system | ui_icon | ui_frame
genre_tag: '' # fantasy | sci_fi | urban | shared
layer_role: '' # playable_plane | background_3d | foreground_occluder | interactive_entity | vfx_overlay | ui_overlay
status: 'draft' # draft | art_approved | engine_integrated | qa_locked

# A. SCALE, GRID & SPATIAL RULES
canonical_tile_px: 32
world_units_per_tile: 1.0
target_texel_density: ''
dimensions_world_units: ''
dimensions_px: ''
pivot_anchor: '' # bottom_center_ground | center_mass | top_left | socket_name
socket_anchors: []
collision_shape: '' # capsule_2d | box_3d | cylinder | polygon_walkable | circle_2d | none
collision_offset_rules: ''

# B. VISUAL STYLE, LIGHTING & MATERIALS
shading_model: '' # pixel_lit_2d | unlit_emissive_2d | hybrid_pbr_3d | stylized_toon_pbr
key_light_rule: ''
palette_group: ''
maps_included: []
tiling_mode: '' # non_tileable | tile_xy | trim_sheet | atlas_cell_padded_2px | nine_slice
readability_tier: '' # hero_high_contrast | interactive_clear | mid_ground_soft | bg_low_contrast

# C. ANIMATION, STATE & GAMEPLAY HOOKS
anim_fps: 12
frame_grid_px: ''
states_and_loops: {}
gameplay_frame_events: []
vfx_hooks: []
audio_hooks: []

# D. ENGINE & PERFORMANCE BUDGET
lod_or_scale_tiers: ''
max_draw_calls_or_batches: ''
vram_target_kb: 0
```

---

## 3. Concrete Genre Reference Cards

### Example A: Fantasy Playable Character (`char_fantasy_ranger_01`)

- **Genre & Role:** `fantasy` | `playable_plane` | `sprite_char`
- **Scale & Grid:** `32 px` base tile, `1.0` world unit/tile; `1.75` units tall inside `64×64` / `96×128` 2×-crisp cells across directions.
- **Pivot & Hitboxes:** `bottom_center_ground`, grounded contact shadow at `y = 0`, tight `0.45 × 0.45` unit circle/capsule collider at feet (excluding cape/bow overhang).
- **Lighting & Maps:** `pixel_lit_2d` with `albedo`, `normal_2d`, `emissive`.
- **Animation & Events:** `12 FPS` stepped feel with `60 FPS` movement interpolation; `bow_release` emits `arrow_spawn` and `sfx_bow_twang` on frame 4.

### Example B: Sci-Fi Interactive Terminal (`prop_scifi_holo_console_01`)

- **Genre & Role:** `sci_fi` | `interactive_entity` | `mesh_3d` (`CONSOLE_3D`) + `sprite_prop` screen overlay
- **Scale & Grid:** `1.0 × 0.6 × 1.4` world units footprint so characters stand naturally in front without clipping.
- **Lighting & Maps:** `hybrid_pbr_3d` chassis + `unlit_emissive_2d` screen graphic + floor point-light spill.
- **Animation & Events:** `10 FPS` UI states (`boot`, `active_scan`, `alert_red`, `powered_down`), emitting `sfx_console_beep` and `vfx_spark_burst`.

### Example C: Urban Modular Street & Facade (`tile_urban_crosswalk_01`)

- **Genre & Role:** `urban` | `playable_plane` | `tile_set` (`urban-neon-district` / `urban-neon-rpg`)
- **Scale & Grid:** `32 px` base (`64 px` 2× crisp) = `1.0m` unit; `0.15m` (`CURB_N_3D`) sidewalk curb step.
- **Lighting & Maps:** `pixel_lit_2d` asphalt, wet reflections, crosswalk, and curb tiles with `footstepSurface` (`asphalt`, `wet_asphalt`, `concrete`, `metal_grate`).

---

## 4. Modern RPG vs. Retro Inspirations Guardrails

1. **Preserve Retro Soul, Remove Retro Friction:** Keep crisp nearest-neighbor pixel sampling, expressive poses, hit-stop, and tactile foley while enforcing readable silhouettes, clean foot colliders, and responsive cancelable controls.
2. **Separate Art Resolution from Screen Resolution:** Render at native 1080p/1440p/4K with `NEAREST` pixel sampling on sprites/tiles paired with modern directional shadows, HDR bloom, filmic color grading, and crisp typography.
3. **One Rule for Cross-Genre Assets:** Shared interactables (chests, doors, crates, pickups) preserve a unified bounding box, bevel silhouette, and interactive highlight rule across Fantasy, Sci-Fi, and Urban zones while swapping only the material/palette skin.
