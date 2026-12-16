# PixoSpritz Format & Schema Specifications

The normative format specifications and JSON Schemas live in [`packages/specs`](../../packages/specs/README.md) so both WebGL (`core-js`) and native OpenGL (`core-c`) share one single source of truth.

## Normative References

- [Spritz Package Format v1.2.0 (`SPRITZ_FORMAT.md`)](../../packages/specs/SPRITZ_FORMAT.md) — `.pxz` archive layout, `manifest.json`, compatibility/migration rules, semantic validation rules, sandbox trust policy, portals, behaviors, and GLTF models.
- [2.5D HD Visual Style & Universal Asset Spec (`ASSET_STYLE_AND_SPEC.md`)](ASSET_STYLE_AND_SPEC.md) — Per-asset contract, Fantasy/Sci-Fi/Urban reference cards, brand palette groups, and modern RPG guardrails.
- [Shared Specs Package (`packages/specs/README.md`)](../../packages/specs/README.md) — JSON Schemas (`manifest.schema.json`, `map.schema.json`, `sprite.schema.json`, `save.schema.json`, `asset-spec.schema.json`), math/camera specifications, constants, and C header code generation.

## Subsystem DSL References

- [SpritzCut 2.0 Cutscene DSL (`.pxc`)](cutscenes.md) — Scripted scenes, portraits, backdrops, transitions, camera/action cues, and audio.
- [PixoScript (`.pxs`) API Reference](../scripting/PIXOSCRIPT_REFERENCE.md) — Host callbacks and sandboxed Lua scripting interface.
