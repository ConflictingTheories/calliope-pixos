# PixoSpritz Format & Schema Specifications

The normative format specifications and JSON Schemas live in [`packages/specs`](../../packages/specs/README.md) so both WebGL (`core-js`) and native OpenGL (`core-c`) share one single source of truth.

## Normative References

- [Spritz Package Format v1.2.0 (`SPRITZ_FORMAT.md`)](../../packages/specs/SPRITZ_FORMAT.md) — `.pxz` archive layout, `manifest.json`, compatibility/migration rules, semantic validation rules, sandbox trust policy, portals, behaviors, GLTF models, and `.pxpack` asset packs.
- [Engine Runtime Specification (`ENGINE_RUNTIME_SPEC.md`)](./ENGINE_RUNTIME_SPEC.md) — Canonical Z-up right-handed coordinates, boot/teardown lifecycle, camera/lighting/shadows, two-pass physics, audio, persistence v2.0.0, and multiplayer wire protocol.
- [Maps, Tilesets & 2.5HD Geometry (`TILESET_AND_MAP_SPEC.md`)](./TILESET_AND_MAP_SPEC.md) — Map bundle & sidecars, tileset bundles, transitive `extends` rules, 3D bricks, and cliff auto-skirting.
- [PixoScript VM & Sandbox (`PIXOSCRIPT_VM_SPEC.md`)](./PIXOSCRIPT_VM_SPEC.md) — Execution modes, timeout budgets, capability gating, and deterministic RNG.
- [Schemas, Shaders & Conformance (`CONFORMANCE_AND_SCHEMAS.md`)](./CONFORMANCE_AND_SCHEMAS.md) — Direct catalog of all 19 JSON Schemas, math specs, constants, reference GLSL shaders, and conformance corpus.
- [2.5D HD Visual Style & Universal Asset Spec (`ASSET_STYLE_AND_SPEC.md`)](ASSET_STYLE_AND_SPEC.md) — Per-asset contract, Fantasy/Sci-Fi/Urban reference cards, brand palette groups, and modern RPG guardrails.
- [Shared Specs Package (`packages/specs/README.md`)](../../packages/specs/README.md) — JSON Schemas, math/camera specifications, constants, and C header code generation.

## Subsystem DSL & Feature Specifications

- [SpritzCut 2.0 Cutscene DSL (`.pxc`)](cutscenes.md) — Scripted scenes, portraits, backdrops, transitions, camera/action cues, and audio.
- [PixoFX Pixel VFX Assembly (`.pxfx`)](pxfx.md) — Unified dual-buffer pixel VFX assembly DSL, 27 native opcodes, screen-space weather, and the complete built-in effect library.
- [PixoScript (`.pxs`) API Reference](../scripting/PIXOSCRIPT_REFERENCE.md) — Host callbacks and sandboxed Lua scripting interface.
- [Universal Avatar / BYOC (`.pxa`)](UNIVERSAL_AVATAR_BYOC.md) — Portable character bundle layout, rig profiles, and cross-world compatibility.
- [Local-First AI Generator](ai-generator-local-first.md) — Provider layer, hardware profiler, specialist model catalog, and tool registry.
