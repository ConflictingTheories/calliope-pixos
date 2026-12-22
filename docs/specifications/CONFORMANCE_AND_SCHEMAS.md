# Schemas, Shaders & Conformance Catalog

Every machine-readable artifact required to build and verify a fully compatible cross-platform PixoSpritz engine is published directly below. Click any link to view or download the raw file.

## 1. JSON Schemas (Draft-07)

| Schema             | Artifact                                                                                  | Purpose                                                       |
| :----------------- | :---------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| Manifest           | [manifest.schema.json](../../packages/specs/formats/manifest.schema.json)                 | `.pxz` package `manifest.json` (v1.2.0)                       |
| Map / Zone         | [map.schema.json](../../packages/specs/formats/map.schema.json)                           | Zone metadata, atmosphere, lights, sprites, portals, triggers |
| Map Sidecars       | [map-sidecars.schema.json](../../packages/specs/formats/map-sidecars.schema.json)         | `cells.json`, `heights.json`, `attributes.json` 2D grids      |
| Tileset            | [tileset.schema.json](../../packages/specs/formats/tileset.schema.json)                   | Atlas coordinates, cliff skirts, emissive, lights, emitters   |
| Composite Tiles    | [tiles.schema.json](../../packages/specs/formats/tiles.schema.json)                       | Layered `[geometry, texture, zOffset, flags?]` stacks         |
| 3D Brick Geometry  | [geometry.schema.json](../../packages/specs/formats/geometry.schema.json)                 | Modular 3D triangles, UVs, walkability mask, height profiles  |
| Sprite             | [sprite.schema.json](../../packages/specs/formats/sprite.schema.json)                     | 8-way sprite sheets, animations, rig profiles, layer slots    |
| Character Sheet    | [character.schema.json](../../packages/specs/formats/character.schema.json)               | Playable/NPC/cast definitions and `.pxa` sheets               |
| Character Schema   | [character-schema.schema.json](../../packages/specs/formats/character-schema.schema.json) | Custom stat/slot/status rule schemas                          |
| Save Slot (v2.0.0) | [save.schema.json](../../packages/specs/formats/save.schema.json)                         | Memory Card save slots (`format: "pxa-save"`)                 |
| Memory Card (.pxa) | [memory-card.schema.json](../../packages/specs/formats/memory-card.schema.json)           | Portable `.pxa` Memory Card `card.json` (v2.0.0)              |
| Avatar Bundle      | [avatar-bundle.schema.json](../../packages/specs/formats/avatar-bundle.schema.json)       | BYOC portable avatar manifest                                 |
| Asset Pack         | [pack.schema.json](../../packages/specs/formats/pack.schema.json)                         | `.pxpack` asset pack manifest (`format: "pixopack"`)          |
| Asset Spec         | [asset-spec.schema.json](../../packages/specs/formats/asset-spec.schema.json)             | Brand/style slot and palette specification                    |
| UI Theme           | [ui-theme.schema.json](../../packages/specs/formats/ui-theme.schema.json)                 | HUD/dialogue/menu styling and 9-slice frames                  |
| VFX Timeline       | [vfx.schema.json](../../packages/specs/formats/vfx.schema.json)                           | `.vfx.json` particle/shake/audio timeline                     |
| Universe           | [universe.schema.json](../../packages/specs/formats/universe.schema.json)                 | Cross-cartridge portal federation (`universe.json`)           |
| Locale             | [locale.schema.json](../../packages/specs/formats/locale.schema.json)                     | `locales/<code>.json` translation tables                      |
| Data Table         | [data-table.schema.json](../../packages/specs/formats/data-table.schema.json)             | `data/*.json` State & World Database tables                   |

## 2. Math Specifications (Z-Up Right-Handed)

| Spec   | Artifact                                                       | Scope                                            |
| :----- | :------------------------------------------------------------- | :----------------------------------------------- |
| Vector | [vector.spec.json](../../packages/specs/math/vector.spec.json) | Z-up basis, Vector2/3/4 operations and constants |
| Matrix | [matrix.spec.json](../../packages/specs/math/matrix.spec.json) | Column-major 4×4 transforms, lookAt, perspective |
| Camera | [camera.spec.json](../../packages/specs/math/camera.spec.json) | Orbital Z-up camera, `zNear=0.1`, `zFar=160`     |

## 3. Shared Constants

| Constants    | Artifact                                                              | Scope                                                 |
| :----------- | :-------------------------------------------------------------------- | :---------------------------------------------------- |
| Directions   | [directions.json](../../packages/specs/constants/directions.json)     | 8-way indices, 4-bit bitmasks, sprite sheet row order |
| Events       | [events.json](../../packages/specs/constants/events.json)             | Canonical engine & gameplay event identifiers         |
| Shader Types | [shader-types.json](../../packages/specs/constants/shader-types.json) | Core, effect, transition, skybox, particle shaders    |

## 4. Reference GLSL Shaders

| Shader Fragment | Artifact                                                               | Scope                                             |
| :-------------- | :--------------------------------------------------------------------- | :------------------------------------------------ |
| Transforms      | [transforms.glsl](../../packages/specs/shaders/common/transforms.glsl) | Z-up billboards, isometric projection, UV helpers |
| Lighting        | [lighting.glsl](../../packages/specs/shaders/common/lighting.glsl)     | `MAX_LIGHTS 32`, Lambert/Blinn-Phong + GGX PBR    |

## 5. Conformance Corpus & Running Checks

| Corpus   | Artifact                                                        | Verifies                                           |
| :------- | :-------------------------------------------------------------- | :------------------------------------------------- |
| Load     | [load.json](../../packages/specs/conformance/load.json)         | Manifest migration, validation, issue codes        |
| Script   | [script.json](../../packages/specs/conformance/script.json)     | `scriptApiVersion` parity & forbidden-API scanning |
| Save     | [save.json](../../packages/specs/conformance/save.json)         | v2.0.0 `pxa-save` schema validation                |
| Cutscene | [cutscene.json](../../packages/specs/conformance/cutscene.json) | Baseline cutscene step structure                   |
| Physics  | [physics.json](../../packages/specs/conformance/physics.json)   | Deterministic 60 Hz `FixedStep` state hash         |

Run the conformance suite from the repository root:

```bash
node packages/specs/conformance/runner.js
```

## Related Specifications

- [Engine Runtime Spec](./ENGINE_RUNTIME_SPEC.md)
- [Maps, Tilesets & 2.5HD Spec](./TILESET_AND_MAP_SPEC.md)
- [PixoScript VM & Sandbox Spec](./PIXOSCRIPT_VM_SPEC.md)
- [PXSL Shader Language](../../packages/core-js/src/engine/shaders/pxsl/README.md)
