# Maps, Tilesets & 2.5HD Geometry Specification

This specification defines the authoritative layout, inheritance semantics, and 2.5HD mesh construction rules for PixoSpritz maps (`maps/<id>/`) and tileset bundles (`tilesets/<name>/`).

## 1. Map Bundle Layout (`maps/<id>/`)

A zone directory contains `map.json` plus optional sidecar grid files validated by `map.schema.json` and `map-sidecars.schema.json`:

```text
maps/courtyard/
├── map.json          # Required: tileset, bounds, lights, sprites, objects, portals, atmosphere, triggers
├── cells.json        # Optional: 2D [y][x] array of composite tile IDs (or null)
├── heights.json      # Optional: 2D [y][x] array of Z-up elevation numbers
└── attributes.json   # Optional: 2D [y][x] array of cell flags (bridge, overpass, stairs, ladder, tags)
```

- `bounds` is `[minX, minY, maxX, maxY]` in tile coordinates (vertical Z defaults to `[-32, 100]` when unspecified during culling).
- Entities (`sprites`, `objects`, `portals`, `lights`, `emitters`) use canonical `pos: [x, y, z]` in Z-up world space (legacy `x`/`y` portal fields are normalized on load).
- `atmosphere` canonical keys are `sunDirection`, `skyAmbient`, `groundAmbient`, `rimLightColor`, `rimLightStrength` (legacy aliases `sunDir`, `skyColor`, `groundColor`, `rimColor`, `rimIntensity` are accepted).

## 2. Tileset Bundle Layout (`tilesets/<name>/`)

```text
tilesets/village/
├── tileset.json      # Atlas texture map [col, row], tileSize, sheetSize, sideTextures, lowerSideTextures, emissive, lights, emitters, animations
├── tiles.json        # Composite tile stacks mapping tileId -> [geometryId, textureId, zOffset?, flags?] (or array of layers)
├── geometry.json     # Modular 3D bricks: vertices, surfaces (UVs), type (4-bit walk mask), walkPoly, heightProfile, cliffEdges
└── atlas.png         # Pixel-art sprite atlas image (referenced by src/image)
```

## 3. Transitive `extends` Inheritance Rules

All three tileset files (`tileset.json`, `tiles.json`, `geometry.json`) support `extends` as either a single parent string or an ordered array of parent IDs:

1. Resolve parents recursively **depth-first**, tracking a `visited` set to safely skip cycles.
2. Merge ancestors from earliest base → most derived parent → child.
3. Child keys override parent keys cleanly; map sub-objects (`textures`, `sideTextures`, `lowerSideTextures`, `emissive`, `tileLights`, `tileEmitters`, `tileMetadata`, `animations`) shallow-merge by key.
4. Loaders MUST collect the full transitive ancestor chain for both `tiles.json` and `geometry.json` and deduplicate concurrent in-flight archive loads.

## 4. 3D Brick Geometry & Cliff Auto-Skirting

- Each brick in `geometry.json` stores:
  - `type`: 4-bit directional walkability mask (`E=1, N=2, W=4, S=8`, `15 = All`).
  - `vertices`: array of triangles, each 3 `[x, y, z]` vertices in Z-up tile-local space (`[0..1]`).
  - `surfaces`: matching array of triangles, each 3 `[u, v]` coordinates mapped inside the selected atlas cell (`[0..1]`).
  - `heightProfile` (optional): `{ mode: "constant" | "linear" | "ramp", minZ, maxZ, dir }`.
  - `cliffEdges` (optional): `"auto" | "all" | "none" | { N, S, E, W }`.
- When adjacent cell elevation drops below a cell's top Z, auto-skirting extrudes vertical cliff faces using `sideTextures[texName]` (upper strata) and `lowerSideTextures[texName]` (lower strata) when defined, falling back to the top texture.

## Related Specifications

- [Engine Runtime Spec](./ENGINE_RUNTIME_SPEC.md)
- [Asset Style & Rig Spec](./ASSET_STYLE_AND_SPEC.md)
- [Schemas, Shaders & Conformance](./CONFORMANCE_AND_SCHEMAS.md)
