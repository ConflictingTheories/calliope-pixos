# PixoSpritz Engine Runtime Specification (v1.2.0)

This normative specification defines how any cross-platform PixoSpritz engine (WebGL2, native OpenGL/Vulkan/Metal, ARM handheld) must load, simulate, render, persist, and network a **Spritz (`.pxz`)** cartridge identically.

## 1. Unified Cartridge Invariant

**Everything is a Spritz (`.pxz`).** Games, visual novels, animated podcasts, diorama movies, and interactive stories share the exact same runtime contract, archive format, coordinate system, scripting VM, and save format. Runtimes MUST NOT branch core simulation or rendering behavior on a genre or editor focus label.

## 2. Canonical Coordinate System (Z-Up Right-Handed)

| Axis | Direction | Meaning                                      |
| :--- | :-------- | :------------------------------------------- |
| `+X` | East      | Horizontal tile column increasing right      |
| `+Y` | South     | Horizontal tile row increasing toward viewer |
| `+Z` | Up        | World elevation (1 tile = 1.0 world unit)    |

- All world positions, light positions, camera targets, physics AABBs, and tile vertices use this Z-up right-handed basis (`math/vector.spec.json`).
- Default camera up vector is `(0, 0, 1)`.
- Default projection clip planes are `zNear = 0.1`, `zFar = 160.0`.

## 3. Boot, Mode & Teardown Lifecycle

1. **Archive Inspection**: Open `.pxz` ZIP safely, rejecting any path containing `..` or absolute root prefixes (`SPRITZ_FORMAT.md` §1).
2. **Manifest Migration & Validation**: Run migrate-on-load to current `formatVersion`, then validate against `manifest.schema.json`. Reject newer major versions with a typed error — never boot partial state.
3. **Zone Loading**: Load each zone listed in `initialZones` (`maps/<id>/map.json` + optional sidecars `cells.json`, `heights.json`, `attributes.json`). Resolve transitive `tileset` / `tiles` / `geometry` `extends` chains before allocating GPU buffers.
4. **Mode Lifecycle**: For active mode `<name>`, execute `modes/<name>/setup.pxs` once, invoke `update.pxs` each frame while active, and invoke `teardown.pxs` once before switching away.
5. **Fixed-Step Simulation**: Drive physics and deterministic gameplay ticks with a 60 Hz fixed accumulator (`FixedStep`) and seeded `mulberry32` PRNG so replay hashes match across platforms (`conformance/physics.json`).
6. **Teardown & GPU Disposal**: Replacing a zone or closing the engine MUST dispose VBOs, textures, instanced sprite batches, and disconnect audio source nodes.

## 4. Rendering, Camera, Lighting & Post-FX

- **Orbital Camera (`math/camera.spec.json`)**:
  - `position.x = target.x + distance * cos(pitch) * sin(yaw)`
  - `position.y = target.y + distance * cos(pitch) * cos(yaw)`
  - `position.z = target.z + distance * sin(pitch)`
  - Exponential `dt`-independent smoothing (`1 - exp(-k * dt)`), deduplicated to one camera/frustum update per frame.
- **Lighting & Shadows (`shaders/common/lighting.glsl`)**:
  - Support up to `MAX_LIGHTS = 32` dynamic lights via UBO (directional, point, spot, ambient).
  - Support hemisphere sky/ground ambient + rim lighting from normalized `atmosphere` keys (`sunDirection`, `skyAmbient`, `groundAmbient`, `rimLightColor`, `rimLightStrength`; legacy aliases `sunDir`, `skyColor`, `groundColor`, `rimColor`, `rimIntensity` accepted).
  - Support Cook-Torrance GGX PBR shading and Lambert/Blinn-Phong fallback.
  - Support directional cascaded shadow maps and optional pixel-VFX contact shadows.
- **Sprites & Billboards**:
  - Instanced 8-way billboard quads with optional `normalMap` and `emissiveMap` bindings.
  - Canonical sprite sheet row order: `["S", "SW", "W", "NW", "N", "NE", "E", "SE"]`.
- **Post-Processing & Transitions**:
  - HDR bloom, tilt-shift depth-of-field (`focalShift`), vignette, color grading, film grain, CRT/scanlines, pixelate, posterize, grayscale, sepia, radial blur, chromatic aberration, and zone transitions (`fade`, `wipe`, `dissolve`, `iris`, `blur`, `zoom`, pixel transitions).

## 5. Physics, Movement & Pathfinding

- **Two-Pass Physics Step**:
  1. Integrate velocities, positions, and swept CCD against the pre-step spatial hash.
  2. Rebuild the dynamic spatial hash post-integration, resolve AABB overlaps symmetrically, and emit deduplicated collision/trigger callbacks.
- **4-Bit Directional Walkability Mask (`constants/directions.json`)**:
  - `E = 1`, `N = 2`, `W = 4`, `S = 8` (`All = 15`, `None = 0`).
- **Movement Modes**:
  - `'tile'` basis (default): quantize camera yaw to 45° (8-way) or 90° (4-way) locked tile offsets.
  - `'camera'` basis: continuous rotation by exact camera yaw.
- **Pathfinding**: A\* over grid coordinates (converting world coordinates via `worldToGrid`), supporting line-of-sight and AoE patterns.

## 6. Audio, HUD, Menus, i18n & Persistence

- **Audio**: Separate channels (`music`, `sfx`, `dialogue`, `ambient`) with ducking restoration on stop/reset, 3D listener defaulting to Z-up `(0, 0, 1)`, and decoded buffer deduplication.
- **HUD & Menus**: Declarative `manifest.hud`, `manifest.menus`, and `ui-theme.schema.json`.
- **Localization**: Resolve strings from `locales/<locale>.json` with fallback to `manifest.defaultLocale`.
- **Saves & `.pxa` Memory Cards (v2.0.0)**: Persist slots at `saves/<universeId>/<gameId>/<slotId>.json` (`format: "pxa-save"`, `version: "2.0.0"`) with SHA-256 checksums, party snapshots, flags, `stateRegistry`, and per-zone state.

## 7. Multiplayer WebSocket Wire Protocol

When `manifest.network.enabled === true`, engines connect over WebSocket (`allowedHosts` checked first) at `tickRate` Hz (default `20`, range `1..60`):

| Message Type     | Direction       | Payload Summary                                   |
| :--------------- | :-------------- | :------------------------------------------------ |
| `join-zone`      | Client → Server | `{ zoneId, avatar, sessionId }`                   |
| `zone-joined`    | Server → Client | `{ zoneId, players[], sharedData }`               |
| `update-avatar`  | Client → Server | `{ pos: [x,y,z], facing, anim, state }`           |
| `avatar-updated` | Server → Client | `{ playerId, pos: [x,y,z], facing, anim, state }` |
| `action`         | Bidirectional   | `{ playerId, actionId, args }`                    |
| `custom-event`   | Bidirectional   | `{ name, payload }`                               |
| `chat:message`   | Bidirectional   | `{ senderId, text, channel, timestamp }`          |
| `shared-data-*`  | Bidirectional   | Shared zone/session key-value sync                |

Disconnecting or switching zones MUST dispose all remote avatar GPU resources.

## Related Specifications

- [Spritz Package Format (`.pxz`)](../../packages/specs/SPRITZ_FORMAT.md)
- [Maps, Tilesets & 2.5HD Spec](./TILESET_AND_MAP_SPEC.md)
- [PixoScript VM & Sandbox Spec](./PIXOSCRIPT_VM_SPEC.md)
- [SpritzCut (`.pxc`) Spec](./cutscenes.md)
- [Schemas, Shaders & Conformance](./CONFORMANCE_AND_SCHEMAS.md)
