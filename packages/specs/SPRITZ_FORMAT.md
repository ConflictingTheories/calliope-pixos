# Spritz Package Format — Specification v1.2.0

A **Spritz** (`.pxz`) is the distributable playable cartridge of the PixoSpritz ecosystem: a
single unified package format for 2.5HD games, visual novels, animated podcasts, diorama movies,
and interactive stories — authored in PixoSpritz Studio and executed identically by every
compatible PixoSpritz Console & engine implementation.

**Coordinate system:** Canonical **Z-up right-handed** world space (`+X` East, `+Y` South, `+Z` Up; 1 tile = 1 world unit).

This document is the normative spec for PixoSpritz cartridge packages (`manifest.json`, `.pxz`, `initialZones`, …).

**Version history:** v1.0.0 — initial versioned spec. v1.1.0 — adds the
`playables` array (playable embed blocks, §8); additive-only, old packages
migrate with no changes (§2.2). v1.2.0 — adds `genre`, `trophies`, `byoc`,
`player`, `shadows`, `postProcessing`, `locales`/`defaultLocale`, `permissions`,
`network`, `saveConfig`, `vfx`, and `map.vfxHooks` declarations (additive-only).

## 1. Package layout

A Spritz cartridge is a ZIP archive (`.pxz` extension, MIME `application/x-pixospritz+zip`)
with this layout:

```
example.pxz
├── manifest.json          # REQUIRED — package manifest (this spec, §2)
├── maps/                  # zone/map JSON files (map.schema.json)
├── sprites/               # sprite sheets + sprite JSON (sprite.schema.json)
├── tilesets/              # tileset images + JSON
├── audio/                 # music / sfx
├── scripts/               # pixoscript (.pxs) sources
├── cutscenes/             # cutscene definitions (.pxc)
├── shaders/               # custom GLSL
├── locales/               # localization JSON tables (<locale>.json)
└── assets/                # thumbnails, icons, splash, misc media
```

Paths inside the archive use forward slashes, are relative, and must not escape
the archive root (`..` segments are rejected by the validator, P1-03).

## 2. Manifest (`manifest.json`)

Validated by `packages/specs/formats/manifest.schema.json`.

| Field                                                                                                                                                                                              | Required                | Meaning                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`                                                                                                                                                                                           | no (default `"spritz"`) | Package kind identifier. Canonical value is `"spritz"`.                                                                                                                                                                                                                                                                                     |
| `formatVersion`                                                                                                                                                                                    | no (default `"1.2.0"`)  | **Package format version** (semver). Absent in pre-1.0 packages; the migration runner (P1-04) fills it.                                                                                                                                                                                                                                     |
| `title`                                                                                                                                                                                            | yes                     | User-facing title.                                                                                                                                                                                                                                                                                                                          |
| `version`                                                                                                                                                                                          | yes                     | Content version (semver). Independent of `formatVersion`.                                                                                                                                                                                                                                                                                   |
| `initialZones`                                                                                                                                                                                     | yes (≥1)                | Entry-point zone IDs for a new game.                                                                                                                                                                                                                                                                                                        |
| `author`, `description`, `website`, `license`, `genre`, `tags`                                                                                                                                     | no                      | Provenance and catalog metadata.                                                                                                                                                                                                                                                                                                            |
| `maps`, `sprites`, `tilesets`, `models`, `textures`, `audio`, `shaders`, `scripts`, `cutscenes`, `characters`, `vfx`, `triggers`, `modes`, `fonts`, `spriteAnimations`, `callbacks` _(deprecated)_ | no                      | Declared asset ID lists (see §4 semantic checks).                                                                                                                                                                                                                                                                                           |
| `thumbnail`, `icon`, `splash`                                                                                                                                                                      | no                      | Media paths (must be declared in the archive).                                                                                                                                                                                                                                                                                              |
| `settings`                                                                                                                                                                                         | no                      | Default settings (`resolution`, `aspectRatio`, `orientation`, `fullscreen`, volumes, `language`).                                                                                                                                                                                                                                           |
| `display`, `controls`, `hud`, `menus`                                                                                                                                                              | no                      | Viewport/scaling presets (`display`), action key/gamepad bindings (`controls`), HUD widget layout (`hud`), and declarative menu screens (`menus`).                                                                                                                                                                                          |
| `theme`                                                                                                                                                                                            | no                      | Project-wide HUD/dialogue UI theme (`preset`, `panelBg`, `panelBorder`, `textColor`, `accentColor`, `cursorGlyph`, `cursorSprite`, `borderImage`, `nineSlice`, `borderStyle`, `fontFamily`, `titleFontFamily`, `sfx`, `opacity`).                                                                                                           |
| `shadows`                                                                                                                                                                                          | no                      | Project-wide shadow configuration (`boolean` or `ShadowManager` config: `enabled`, `spriteShadowMode` default `"directional"` or `"pixel-vfx"`, `strength`, `ambientOcclusion`, `softness`, `resolution`, `bias`, `normalBias`, `billboardOffset`, `frustumHalfSize`, `castFromTerrain`, `castFromObjects`, `castFromSprites`, `pixelVfx`). |
| `postProcessing`                                                                                                                                                                                   | no                      | Default post-processing pipeline (`bloom`, `focalShift`, `colorGrade`, `vignette`, `chromaticAberration`, `filmGrain`, `crt`, `scanlines`, `pixelate`, `posterize`, `grayscale`, `sepia`, `thermal`, `radialBlur`).                                                                                                                         |
| `trophies`                                                                                                                                                                                         | no (default `[]`)       | Achievement/trophy definitions (`id`, `title`, `description`, `icon`, `rarity`).                                                                                                                                                                                                                                                            |
| `byoc`                                                                                                                                                                                             | no                      | Bring Your Own Character (`.pxa`) compatibility policy and stat/progression rules.                                                                                                                                                                                                                                                          |
| `player`                                                                                                                                                                                           | no                      | Party mode, starting party, leader swap, follower visibility, and BYOC binding target.                                                                                                                                                                                                                                                      |
| `gameFlags`, `compatibleSaves`, `portableItems`                                                                                                                                                    | no                      | Initial state flag definitions (`gameFlags`), cross-cartridge save import rules (`compatibleSaves`), and portable item whitelist (`portableItems`).                                                                                                                                                                                         |
| `universe`                                                                                                                                                                                         | no                      | Cross-cartridge portal federation descriptor (mirrors `universe.json`).                                                                                                                                                                                                                                                                     |
| `locales`, `defaultLocale`                                                                                                                                                                         | no                      | Supported localization codes and fallback locale matching `locales/<code>.json`.                                                                                                                                                                                                                                                            |
| `permissions`                                                                                                                                                                                      | no                      | Visibility, merge, fork, and live-session access control policies.                                                                                                                                                                                                                                                                          |
| `saveConfig`                                                                                                                                                                                       | no                      | Save slots / autosave configuration.                                                                                                                                                                                                                                                                                                        |
| `network`                                                                                                                                                                                          | no                      | Optional multiplayer WebSocket configuration (see §12).                                                                                                                                                                                                                                                                                     |
| `requirements`                                                                                                                                                                                     | no                      | `webgl` (`1 \| 2`), `audio`, `localStorage`, `indexedDB` flags.                                                                                                                                                                                                                                                                             |
| `scriptApiVersion`                                                                                                                                                                                 | no                      | Host scripting API version the package targets (see §5).                                                                                                                                                                                                                                                                                    |
| `capabilities`                                                                                                                                                                                     | no                      | Capability names the package's scripts require (see §5).                                                                                                                                                                                                                                                                                    |
| `consoleVersion` _(deprecated)_, `supportedConsoleVersions` _(deprecated)_                                                                                                                         | no                      | Legacy runtime version hints superseded by `formatVersion` and `scriptApiVersion`.                                                                                                                                                                                                                                                          |
| `playables`                                                                                                                                                                                        | no (default `[]`)       | Playable embed blocks: PixoSpritz game bundles playable inside this spritz (added in v1.1.0, see §8).                                                                                                                                                                                                                                       |
| `data`                                                                                                                                                                                             | no                      | Namespaced custom data (`additionalProperties: true`).                                                                                                                                                                                                                                                                                      |

### 2.1 Versioning

- `formatVersion` identifies the **format**, `version` identifies the **content**.
- Runtimes must reject packages whose `formatVersion` major is newer than the
  highest major they implement, with a typed error (never partial state).
- Minor/patch bumps are additive-only: older runtimes ignore unknown fields.

### 2.2 Compatibility policy — decided 2026-10-06 (P1-02)

The Spritz format is **backwards compatible and evolvable**:

- **Migrate-on-load is the default.** Packages older than the current format
  version are migrated at load time by the migration runner
  (`packages/specs/src/migrations/index.js`), then validated. There are no
  packages in the wild yet, so there is no migration risk in practice.
- **Major versions and legacy support are deferred.** v1 is the only major.
  When a v2 format is introduced, the support window for v1 packages will be
  decided then.
- **Newer majors are rejected.** Runtimes must refuse packages whose
  `formatVersion` major exceeds the highest implemented major, with a typed
  error — never partial state (see §2.1).
- **Minor/patch bumps are additive-only.** Unknown fields are allowed but
  reported as `unknown-field` info issues by the validator.

The policy is implemented in `packages/specs/src/compat.js`
(`DEFAULT_COMPAT_POLICY`, wired as the validator's default `compatPolicy`
option). Override per-call with an explicit `{ compatPolicy }`, or disable
with `compatPolicy: null`.

#### P1-02 note: format inventory deferred

P1-02 originally called for an inventory of package formats in the wild
before locking the policy. With zero legacy packages in existence, a deep
inventory would be speculative: there is nothing to be compatible _with_
yet. The inventory is deferred until real-world packages exist; the
migrate-on-load default above is designed to absorb whatever the inventory
finds.

## 3. Related schemas

- `map.schema.json` — zone/map documents (`tileset`, `bounds` required). Supports `extends`, `cells`, `heights`, `attributes`, `sprites`, `objects`, `portals`, `animatedTiles`, `lights` (`point`, `directional`, `spot`, `ambient` with `pos`, `direction`, `angle`, `color`, `intensity`/`density`, `range`/`radius`, `flicker`, `enabled`), `triggerVolumes` (and legacy `contactZones`, supporting `aabb` and `cylinder` shapes with `onEnter`/`onExit`/`onlyAvatar`), `onLoad`, `scripts`, `selectTrigger`, `connections`, `camera`, `skybox`/`skyboxShader`/`skyboxTexture`/`skyboxParams`, `atmosphere`, `fog`, `emitters`, `audioSrc`, `ambientSound`, `menu`, `vfxHooks`, and `dynamicState`.
- `sprite.schema.json` — sprite descriptors (`type`, `src`, `sheetSize`, `tileSize` required). Supports `extends`, `portraitSrc`, `frames`, `directions`, `animations`, `defaultAnimation`, `states`, `drawOffset`, `hotspotOffset`, `boundingBox`, `anchor`, `worldSize`, `worldScale`, `bindCamera`, `enableSpeech`, `cutouts`, `castShadow`, `receiveShadow`, `billboard`, `collisionType`, `interactable`, `blocking`, `walkable`, `sourceClips`, `sourceModel`, `rigProfile`, `layerSlot`, and `layerOrder`.
- `save.schema.json` — save-game documents **v2.0.0** (`version: "2.0.0"`, `format: "pxa-save"`, `gameId`, `timestamp`, `player` required). Stored inside a `.pxa` Memory Card (`saves/<universeId>/<gameId>/<slotId>.json`, see `memory-card.schema.json` v2.0.0). Supports `universeId`, `gameVersion`, `playTime`, `slotId`, `slotName`, `namespace`, `branch`, `parentId`, `label`, `avatarId`, `checksum`, `screenshot`, `character`, `party`, `flags`, `stateRegistry`, `zones`, and `quests`.
- `ui-theme.schema.json` — standalone HUD/menu theme files supporting `borderImage`, `nineSlice`, `cursorSprite`, `cursorSymbol`, `fontFamily`, `titleFontFamily`, `fontSize`, `borderRadius`, `borderWidth`, `colors`, and `sfx`.
- `character.schema.json` — RPG character & BYOC `.pxa` sheets supporting `classId`, `level`, `portraitSrc`, `rigProfile`, `appearance`, `stats`, `resources`, `equipment`, `statuses`, `skills`, `role`, `playability`, and `customization`.
- **Tileset Bundles (`tilesets/<name>/`)** — managed as a single unit combining `tileset.json` (atlas coordinates, `sideTextures`, `emissive`, `tileLights`, `tileEmitters`, `animations`), `tiles.json` (composite tile layer stacks `[geometry, texture, zOffset]`), and `geometry.json` (3D brick `vertices`, `surfaces`, `type` walkability mask, `walkPoly`, `heightProfile: { mode: 'constant' | 'linear' | 'ramp', minZ, maxZ, dir }`, and `cliffEdges: 'auto' | 'all' | 'none' | { N, S, E, W }`). All three files support recursive `extends` inheritance (single parent string or ordered parent array).

All core schemas compile into the single validator (`packages/specs/src/validator.js`,
P1-03) exposing `validateManifest` / `validateMap` / `validateSave` /
`validateSprite` with structured issue codes.

## 4. Semantic rules (enforced by P1-06)

1. Every ID referenced (`initialZones`, `maps`, `sprites`, …) is declared once.
2. `initialZones` ⊆ declared maps; every entry point is reachable.
3. Declared media paths exist in the archive; archive paths don't escape root.
4. `settings.resolution` is a sane `[w, h]` pair when present.
5. Scripts/cutscenes referenced by maps exist in the archive.

Violations yield path-addressed, stable issue codes (never bare strings).

## 5. Scripting (see also P4-07 / P4-08)

- Scripts are pixoscript (`.pxs`) sources.
- The host scripting API is versioned (`scriptApiVersion`, default `"1.0.0"`).
  Packages declare required `capabilities`; the runtime grants only those.
- Published scripts execute behind the **script execution boundary**: a
  message-passing API with time/error termination and no ambient host access.
- The **trust policy** is **sandbox-by-default** (decided 2026-10-06, ADR-0004): published scripts run with default-deny capabilities; host access (network, storage) requires explicit grants. The boundary mechanism enforces the policy.

## 6. Inspection without execution

Any tool may **inspect** a Spritz cartridge (validate, migrate, list assets, build the
asset graph) without executing its scripts. The runtime's inspection mode must
never evaluate script sources.

## 7. Determinism

The asset graph (`packages/specs/src/asset-graph.js`, P1-07) is deterministic:
nodes sorted by ID, FNV-1a content hashes. Two builds of the same source tree
produce the same graph.

## 8. Playable embeds (added in format v1.1.0)

A **playable embed block** lets a Spritz package contain playable PixoSpritz content —
a game, a playable tutorial step, an interactive diagram — built in
PixoSpritz Studio and embedded on the web or inside another Spritz.

Each entry of the `playables` array is a block with:

| Field                                                 | Required | Meaning                                                                                                                                                                                  |
| ----------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                  | yes      | Unique playable ID within this package.                                                                                                                                                  |
| `title`                                               | yes      | User-facing title.                                                                                                                                                                       |
| `description`                                         | no       | Short description shown alongside the embed.                                                                                                                                             |
| `poster`                                              | no       | Archive-relative image path shown before the player loads.                                                                                                                               |
| `playerVersion`                                       | yes      | **Pinned** PixoSpritz player version (semver, e.g. `"1.0.0"`) the bundle was built for. The runtime loads exactly this player version for the embed — no "it worked on my machine".      |
| `bundle.uri`                                          | yes      | Game bundle location: an archive-relative path (checked against the archive like other media) or an absolute `https:` URL for remote bundles.                                            |
| `bundle.manifestHash`                                 | yes      | Integrity hash of the bundle manifest: FNV-1a (8 lowercase hex chars, matching the asset graph) or SHA-256 (64 lowercase hex chars). The runtime verifies before executing.              |
| `dimensions.width` / `dimensions.height`              | no       | Embed viewport in CSS pixels.                                                                                                                                                            |
| `dimensions.aspect`                                   | no       | Aspect-ratio hint (`"16:9"`) used when width/height are absent.                                                                                                                          |
| `fallback.title` / `fallback.body` / `fallback.image` | no       | Content shown when the player cannot load (unsupported platform, blocked scripts, failed integrity check). A playable without a fallback renders a generic "content unavailable" notice. |

Rules:

- Playable IDs share the package's ID-uniqueness namespace (semantic check).
- `playerVersion` must be full semver (`major.minor.patch`); the runtime
  resolves the exact pinned player, never "latest".
- Remote (`https:`) bundle URIs skip archive path checks but the hash is
  still verified after download.
- Scripts inside an embedded bundle execute under the same script execution
  boundary and trust policy as the host package (§5) — embeds never widen
  the host's granted capabilities.

---

## §9 Portals (v1.1.0)

Portals link doorways between maps. Each portal specifies where it leads and where you arrive.

```json
{
  "portals": [
    {
      "id": "village-north-door",
      "x": 5,
      "y": 0,
      "targetMap": "dungeon-entrance",
      "targetPortal": "dungeon-south-door"
    }
  ]
}
```

| Field          | Required | Description                                                    |
| -------------- | -------- | -------------------------------------------------------------- |
| `id`           | yes      | Unique within the map.                                         |
| `x`, `y`       | yes      | Tile position.                                                 |
| `targetMap`    | yes      | Map ID to travel to.                                           |
| `targetPortal` | no       | Portal ID to arrive at. If omitted, uses map's `defaultSpawn`. |

Rules:

- Portal IDs share the map's ID-uniqueness namespace.
- If `targetPortal` is specified but not found, logs warning and uses `defaultSpawn`.
- Avatar is placed 1 tile away from target portal, facing it (prevents instant re-trigger).

## §10 Behaviors (v1.1.0)

Behaviors attach declarative or scripted logic to scene objects.

```json
{
  "id": "elder",
  "type": "characters/female",
  "pos": [5, 5, 0],
  "behaviors": {
    "wander": { "radius": 3, "speed": 1 },
    "dialog": { "greeting": "Hello!", "options": ["Hi", "Bye"] }
  },
  "scripts": {
    "onInteract": "elder_talk.pxs",
    "onEnter": "trap.pxs"
  }
}
```

### Built-in behaviors

| Behavior  | Params                | Description                       |
| --------- | --------------------- | --------------------------------- |
| `wander`  | `radius`, `speed`     | NPC moves randomly within radius. |
| `dialog`  | `greeting`, `options` | Talk interaction with choices.    |
| `chest`   | `items[]`, `locked`   | Openable container.               |
| `trigger` | `once`, `radius`      | Fires on player enter.            |
| `door`    | `portalId`            | Open/close, links to portal.      |

### Script hooks

| Hook         | When                                     |
| ------------ | ---------------------------------------- |
| `onInteract` | Player presses interact key near object. |
| `onEnter`    | Player enters object's tile/area.        |
| `onExit`     | Player leaves object's tile/area.        |
| `onUpdate`   | Every frame.                             |

Declarative behaviors run before scripts. Both can coexist.

## §11 GLTF Models (v1.1.0)

Maps can reference GLTF 2.0 models (`.gltf` or `.glb`) in `models/`.

```json
{
  "id": "statue",
  "type": "models/ancient-statue",
  "pos": [10, 10, 0]
}
```

The loader checks for `models/{type}.glb`, then `models/{type}.gltf`, then falls back to `.obj`.

Supported:

- Meshes: POSITION, NORMAL, TEXCOORD_0, indices
- Materials: PBR metallic-roughness (baseColor, metallic, roughness)
- Skins: joints, weights, inverse bind matrices
- Animations: translation, rotation, scale keyframes

Not supported: morph targets, extensions.

## §12 Multiplayer & Live Sessions (v1.1.0)

Packages can opt into real-time multiplayer synchronization via the `network` block in `manifest.json`:

```json
{
  "network": {
    "enabled": true,
    "url": "ws://localhost:8080",
    "authority": "server",
    "maxPlayers": 16,
    "tickRate": 20
  }
}
```

| Field          | Required | Description                                                               |
| -------------- | -------- | ------------------------------------------------------------------------- |
| `enabled`      | no       | Defaults to `false`. When `true`, `SpritzPlayer` connects before loading. |
| `url`          | yes\*    | WebSocket server endpoint (\*required when `enabled` is `true`).          |
| `authority`    | no       | `"server"` (default), `"client"`, or `"hybrid"`.                          |
| `allowedHosts` | no       | Optional hostname allowlist checked before connecting.                    |
| `maxPlayers`   | no       | Maximum concurrent players per zone instance (default `16`).              |
| `tickRate`     | no       | Position/state sync rate in Hz (default `20`, range `1..60`).             |

When connected, `NetworkManager` synchronizes zone membership (`join-zone` / `zone-joined`), avatar transforms (`update-avatar` / `avatar-updated`), custom gameplay actions (`action` / `custom-event`), and shared session state (`shared-data-*`). Disconnecting or switching zones cleanly disposes all remote avatar GPU buffers.

## §13 Asset Packs (`.pxpack`, v1.1.0)

An **asset pack** (`.pxpack`, ZIP archive with `pack.json`) bundles reusable sprites, 48×64 modular character overlays, tilesets, 3D props, audio loops, pixel-art VFX presets, or UI themes for import into PixoSpritz Studio or modding an existing `.pxz` world.

```
my-pack.pxpack
├── pack.json          # Pack metadata (format: "pixopack", id, name, version, genreTag, paletteGroup, contents{})
├── sprites/           # Optional sprite sheets & metadata
├── tilesets/          # Optional tileset atlases
├── audio/             # Optional OGG/WAV loops and SFX
├── vfx/               # Optional native pixel-art VFX presets
└── themes/            # Optional HUD/dialogue theme definitions
```

Asset packs are inspection-safe (no executable scripts run on import) and can be imported offline in Desktop Studio or downloaded from the PixoSpritz Asset Store.
