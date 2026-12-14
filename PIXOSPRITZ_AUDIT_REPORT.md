# PixoSpritz Comprehensive Technical & UX Audit

**Scope**: `packages/editor`, `packages/core-js`, `packages/console`, `packages/demos`, `packages/specs`, `packages/website`, `packages/server`, `docs/creator/tutorials`, and project templates (`packages/editor/src/data/templates.json`).  
**Verification Baseline**: Static contract and lint checks pass (`node scripts/check-contracts.mjs`: 10/10 workspaces; `node scripts/lint-budget.mjs`: 0 errors, 0 warnings). All findings below are grounded directly in inspected source files, schemas, templates, and demo packages.

---

## Priority Definitions

| Priority          | Meaning                                                                                                                                      |
| :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| **P0 — Critical** | Data loss, silent overwrite, broken core workflows, or severe preview/runtime defects that directly block authoring or playback.             |
| **P1 — High**     | Major UX friction, broken mental models, severe feature fragmentation, misleading ecosystem/store surfaces, or major showcase/template gaps. |
| **P2 — Medium**   | Structural inconsistencies, missing polish, incomplete tutorial coverage, architectural bloat, or non-blocking spec drift.                   |
| **P3 — Low**      | Naming hygiene, code de-duplication, minor UI inconsistencies, and annotation/documentation cleanup.                                         |

---

## 1. Cutscene Tool & Preview Player

**Files**: `packages/editor/src/cutscene-tool/CutscenePlayer.jsx` (1,519 lines), `packages/editor/src/cutscene-tool/index.jsx` (1,787 lines), `packages/core-js/src/engine/core/cutscene/PxcPlayer.js` (2,287 lines)

### 1.1 Camera Transforms Warp UI Controls & Destroy State on Shake — **P0**

- **Reference**: `packages/editor/src/cutscene-tool/CutscenePlayer.jsx` (`applyStageCamera`, lines 336–398; stage container transform, line 759).
- **Justification**: `transform: translate(${cameraTransform.x}px, ${cameraTransform.y}px) scale(${cameraTransform.scale}) rotate(...)` is applied to the outer `stageRef` wrapper rather than an inner viewport layer. `@camera pan` shifts the dialogue box, scrub slider, and Play/Stop/Skip controls off-screen; `@camera zoom` scales the HUD controls; `@camera shake` shakes the controls and unconditionally resets `cameraTransform` to `{ x: 0, y: 0, scale: 1, rotate: 0 }` when the shake timer ends, erasing any active pan or zoom.
- **Suggested Improvement**: Separate the stage into an overflow-hidden inner scene viewport (receiving camera CSS transforms) and a sibling HUD/controls overlay layer outside the transform container. Compose shake as an additive offset so restoring shake returns to the active pan/zoom state.

### 1.2 Timeline Scrubbing Is Incomplete, Non-Reactive During Playback, and Disconnected from Storyboard — **P0**

- **Reference**:
  - `packages/editor/src/cutscene-tool/CutscenePlayer.jsx` (`scrubToEvent`, lines 167–224; `buildStageCallbacks`, lines 403–523; `useEffect([scriptText])`, lines 111–126).
  - `packages/editor/src/cutscene-tool/index.jsx` (`StoryboardEditor` timeline range input, lines 480–495).
- **Justification**:
  1. `scrubToEvent` only evaluates `mode`, `live3d`, `sprite`, `bubble`, `dialogue`, and `text`. It ignores `backdrop`, `portrait`, `cutin`, `camera`, `vfx`, `transition`, `audio`, `set`, and `choice` (out of 43 `PxcPlayer` command cases). Scrubbing never reflects backdrops, portraits, cut-ins, camera framing, or transitions.
  2. Actor X coordinates in `scrubToEvent` compute `(Number(params[0]) % 20) * 3.8`, causing wraparound for any coordinate `>= 20`.
  3. `buildStageCallbacks` tracks `processedEvents` only for video export progress and never updates `scrubIndex`, leaving the player scrubber stuck at `0/N` during playback.
  4. In `StoryboardEditor`, the timeline `<input type="range">` calls `setSelectedIndex(Number(e.target.value))` directly instead of `selectIndex(...)`, bypassing `onSelectEvent` and never calling `cutscenePlayerRef.current.scrubToEvent`.
- **Suggested Improvement**: Build a deterministic reducer/evaluator shared with `PxcPlayer` directive semantics that computes cumulative stage state (`backdrop`, `portraits`, `actors`, `camera`, `transition`, `dialogue`, `mode`) up to index `i`. Wire `buildStageCallbacks` to update `scrubIndex` per executed event, replace modulo-20 math with map-dimension scaling, and call `selectIndex` from the Storyboard scrubber.

### 1.3 Preview Playback Interaction, VFX Rendering & Caching Bugs — **P1**

- **Reference**: `packages/editor/src/cutscene-tool/CutscenePlayer.jsx` (`waitStageInput`, lines 303–334; `damage` popup removal, line 489; VFX preview, lines 479–482 & 932–967; `resourceCache`, lines 226–287; `new PxcPlayer(null, ...)`, line 534).
- **Justification**:
  1. `waitStageInput` listens on `stageRef.current.contains(e.target)`, so clicking Stop, Skip, or the scrubber while waiting for input inadvertently advances the cutscene.
  2. Damage popup expiration executes `setDamagePopups(prev => prev.slice(0, -1))`, removing the newest popup instead of the expired oldest popup.
  3. `@vfx` preview ignores `(x, y, z)`, overwrites concurrent effects via single-object state (`setActiveVFX`), and draws a static centered `#fbbf24` CSS circle instead of rendering `PixelVfxLibrary` / `.vfx.json`.
  4. `resourceCache.current` caches resolved asset URLs and fallback placeholder SVGs indefinitely and never invalidates when project assets are edited or replaced.
  5. `new PxcPlayer(null, ...)` passes a `null` engine, depriving preview of audio, flag state, and zone context.
- **Suggested Improvement**: Gate `waitStageInput` to clicks on the scene canvas/dialogue box (excluding `[data-player-control]`). Key damage popups by unique ID and filter by ID on timeout. Render preview VFX using a lightweight canvas overlay backed by `PixelVfxLibrary` supporting concurrent instances and projected coordinates. Invalidate `resourceCache` on asset revision or document switch, and provide a lightweight mock/preview engine adapter for audio and flags.

### 1.4 Silent Parse Error Swallowing, Conflicting Branch Syntax & Per-Keystroke History Flooding — **P1**

- **Reference**: `packages/editor/src/cutscene-tool/index.jsx` (`StoryboardEditor.updateEvent`, lines 272–278; action quick-insert `@choice`, lines 382–390 vs `Quick Insert Commands` `?`, lines 988–991; `useEffect` parse catch block, lines 674–696).
- **Justification**:
  1. In `useEffect([documentPath, content])`, the `catch` block sets `setError('Failed to parse cutscene: ' + err.message)` (line 686) and then immediately clears it with `setError(null)` (line 694), silently hiding malformed `.pxc` files.
  2. `StoryboardEditor` inserts `@choice "Yes" -> yes_branch | "No" -> no_branch` while `CutsceneTool`'s Quick Insert panel inserts `? Ready to go -> ready_branch`, presenting contradictory DSL syntax in the same tool.
  3. `StoryboardEditor.updateEvent` pushes a deep-cloned history snapshot on every keystroke, bloating undo stacks and making Undo revert one character at a time.
- **Suggested Improvement**: Remove the erroneous `setError(null)` inside the `catch` block. Standardize all quick-insert templates on the canonical `PxcPlayer` choice syntax. Debounce history snapshots (e.g., 350ms or on blur) for text inputs.

---

## 2. Tileset, Tile & Geometry Authoring Pipeline

**Files**: `packages/editor/src/tileset-editor/TilesetEditor.jsx` (2,065 lines), `packages/editor/src/tile-editor/index.jsx` (1,900 lines), `packages/editor/src/shell/perspectives.js`, `packages/editor/src/shell/toolRegistry.js`

### 2.1 Silent Metadata Loss & Per-Keystroke Undo Corruption on Texture Rename — **P0**

- **Reference**: `packages/editor/src/tileset-editor/TilesetEditor.jsx` (`renameTexture`, lines 362–389; input `onChange`, lines 696 & 1007).
- **Justification**:
  1. `renameTexture` migrates keys in `textures` and `animations`, but does **not** migrate `sideTextures`, `tileMetadata`, `emissive`, `tileLights`, or `tileEmitters`. Renaming any texture silently orphans its collision flags, emissive glow, point lights, side faces, and particle emitters, and leaves dangling references in `tiles.json`.
  2. The texture name `<Input>` invokes `renameTexture` on every keystroke (`onChange`), pushing a full deep clone into undo history per character, rejecting intermediate edits when a prefix collides with an existing name, and blocking clearing the field (`if (!clean || clean === from) return`).
- **Suggested Improvement**: Edit texture names in local draft state and commit on `Enter` / `onBlur` (or explicit Rename button). Atomically migrate keys across all dependent maps (`textures`, `animations`, `sideTextures`, `tileMetadata`, `emissive`, `tileLights`, `tileEmitters`) and offer a cross-file reference update for `tiles.json`.

### 2.2 Destructive Click-to-Overwrite Canvas & Inefficient Drag Behavior — **P0**

- **Reference**: `packages/editor/src/tileset-editor/TilesetEditor.jsx` (atlas click handler, lines 422–432; drag-rectangle handler, lines 336–348; suppressed context menu, line 614).
- **Justification**:
  1. Clicking any cell on the spritesheet immediately executes `assign(cell[0], cell[1], ...)` for the currently selected texture. Clicking on an already-mapped tile (e.g., `WATER`) to inspect it silently overwrites the previously selected tile (e.g., `GRASS`) with `WATER`'s coordinates.
  2. Dragging across multiple cells generates garbage entries named `${selectedTexture}_${c}_${r}` instead of selecting a multi-cell region for batch property editing (e.g., marking a row of tiles solid or emissive).
  3. Right-click is blocked (`e.preventDefault()`) without providing a context menu.
- **Suggested Improvement**: Default atlas interaction to **Select** mode (click selects the tile mapped at that cell, or highlights an unmapped cell with a quick "Create Tile Here" action), paired with an explicit **Assign / Pick Cell** toggle. Make drag-rectangle perform multi-cell selection with a bulk inspector for collision/flags/emissive/emitter properties, and add a right-click context menu (Select, Assign, Clear Cell, Duplicate, Delete).

### 2.3 Split/Duplicated Tabs, StrictMode State Bug & 3-Tool Fragmentation — **P1**

- **Reference**: `packages/editor/src/tileset-editor/TilesetEditor.jsx` (`commitData`, lines 106–120; `Sheet` vs `Textures` tabs); `packages/editor/src/tile-editor/index.jsx`; `packages/editor/src/shell/perspectives.js`.
- **Justification**:
  1. `Sheet` and `Textures` tabs duplicate the texture list, 3D preview, and name/col/row editors while splitting unique controls awkwardly across tabs (`sideTextures`, flags, `emissive`, `animations`, `tileLights`, `tileEmitters` live on `Sheet`, while `Sheet Y`, `3D layer` picker, and `Place on sheet` live on `Textures`).
  2. `commitData` calls `setHistoryIndex` inside a `setHistory` updater using closed-over `historyIndex`, violating React state purity under StrictMode.
  3. Authoring a single map tile requires bouncing across three separate Craft tools (`TilesetEditor` for `tileset.json`, `TileEditor` for `tiles.json`, and `GeometryEditor3D` for `geometry.json`).
- **Suggested Improvement**: Consolidate `Sheet` and `Textures` into a single master-detail layout (atlas canvas + searchable tile list + tabbed inspector for Mapping / 3D Faces / Lighting & VFX / Animation). Fix `commitData` to track history index via ref or a single `{ entries, index }` reducer. Link `TilesetEditor`, `TileEditor`, and `GeometryEditor3D` via a unified "Tile Pipeline" breadcrumb/sub-view or deep-link jump buttons ("Edit Tile Definition →", "Edit Block Geometry →").

---

## 3. Character Management & Mental Model Fragmentation

**Files**: `packages/editor/src/character-builder/CharacterBuilderTool.jsx` (1,684 lines), `packages/editor/src/rpg-database/RPGDatabaseEditor.jsx` (771 lines), `packages/editor/src/shell/perspectives.js`, `README.md`

### 3.1 Silent Overwrite of Status Definitions Between `character-schema.json` and `statuses.json` — **P0**

- **Reference**: `packages/editor/src/character-builder/CharacterBuilderTool.jsx` (load override, lines 214–216; `handleSaveSchemaOnly` & `handleSaveCharacter`, lines 536–560).
- **Justification**: On load, `CharacterBuilderTool` overwrites `schema.statuses` with `data/statuses.json` whenever that file exists. However, saving from Character Builder's Game Schema tab writes statuses only to `data/character-schema.json` and never updates `data/statuses.json`. Any status edits made in Character Builder are silently discarded on the next reload.
- **Suggested Improvement**: Establish a single source of truth (`data/statuses.json` for status definitions, owned by RPG Database) and either remove duplicate status editing from `CharacterBuilderTool` (replacing it with a read-only summary + "Edit in RPG Database" link) or write back directly to `data/statuses.json`.

### 3.2 Confusing Character Lifecycle, Implicit File Forking & Asymmetric Save Behavior — **P1**

- **Reference**: `packages/editor/src/character-builder/CharacterBuilderTool.jsx` (character switcher & ID field; save logic, lines 533–545).
- **Justification**:
  1. There is no explicit **New Character**, **Duplicate**, or **Rename** action. Changing `charData.id` and clicking Save silently creates a new `characters/<cleanId>.json` file while leaving the old file behind as an orphan.
  2. Save side effects depend on how the tool was opened: in `isFileMode` (opened from Asset Catalog), Save writes only the single character file via `onSave`; in non-file mode (opened from Craft rail), Save writes both `characters/<cleanId>.json` and `data/character-schema.json`.
- **Suggested Improvement**: Add explicit **New Character**, **Duplicate**, and **Rename** (which updates the filename and references) controls. Separate "Save Character" from "Save Character Schema" with clear dirty indicators on each.

### 3.3 Five-Way Split of Character Concepts & Missing Characters Table in RPG Database — **P1**

- **Reference**: `packages/editor/src/shell/perspectives.js`; `packages/editor/src/rpg-database/RPGDatabaseEditor.jsx` (`TABLE_SCHEMAS`, lines 9–151); `README.md`.
- **Justification**: A single "Character" spans five separate tools across three perspectives: `CharacterBuilderTool` (Craft: `characters/*.json` + `data/character-schema.json`), `RPGDatabaseEditor` (Story: `classes`, `items`, `skills`, `statuses`, `outfits`), `SpriteEditor` (Craft: `sprites/*.json`), `AvatarArchiveViewer` (Craft: `.pxa`), and `MapEditor` (World: `maps/*/map.json` `sprites[]`). Meanwhile, `RPGDatabaseEditor` defines 10 tables (`flags`, `objects`, `items`, `state-schema`, `stages`, `outfits`, `classes`, `skills`, `statuses`, `factions`) with **no `characters` / `party` / `enemies` table**, contradicting `README.md`'s description ("RPG Database Editor (characters, jobs, items, skills, enemies, senators)").
- **Suggested Improvement**: Add a unified **Cast / Roster** overview (either as a table in `RPGDatabaseEditor` or as the landing sidebar of `CharacterBuilderTool`) that indexes all `characters/*.json` with linked sprite preview, class, starting skills, and map placements, with one-click deep links to edit each linked asset. Align `README.md` with the actual supported tables.

---

## 4. Database Management & Save Management

**Files**: `packages/editor/src/rpg-database/RPGDatabaseEditor.jsx`, `packages/editor/src/components/ProjectSettings.jsx`, `packages/editor/src/shell/EditorShell.jsx`, `packages/core-js/src/engine/core/persistence/SaveManager.js`, `packages/console/src/components/SaveAvatarDrawer.jsx`

### 4.1 Save Management Is Buried, Fragmented Across 4 Surfaces, and Terminologically Ambiguous — **P1**

- **Reference**:
  - `packages/editor/src/rpg-database/RPGDatabaseEditor.jsx` (`state-schema` tab labeled "Save Links").
  - `packages/editor/src/components/ProjectSettings.jsx` (`Display, Audio & Saves` tab -> `manifest.saveConfig`).
  - `packages/editor/src/shell/EditorShell.jsx` (header & status bar "Save (N)" / "Autosave: On/Off" for in-memory ZIP documents vs Export `.pxz`).
  - `packages/core-js/src/engine/core/persistence/SaveManager.js` (`forkSave`, `getTree`, `namespace`, `branch`, checksums, `StateRegistry`).
- **Justification**:
  1. "Save" means three different things in Studio without visual distinction: (a) committing an open editor tab into the in-memory project archive, (b) exporting a `.pxz` file to disk, and (c) configuring the player's runtime save slots (`manifest.saveConfig`).
  2. Game save configuration is hidden inside a secondary tab of the `ProjectSettings` modal, separated from `state-schema.json` ("Save Links") in `RPGDatabaseEditor`.
  3. `SaveManager.js` implements rich runtime capabilities (branching save trees via `forkSave`/`getTree`, checksums, `compatibleSaves`, `portableItems`, BYOC sync), yet Studio provides **zero** Save Inspector / Slot Tester to preview serialized state, test save/load round-trips, or inspect `StateRegistry` keys during Playtest.
- **Suggested Improvement**: Create a dedicated **Data & Saves** section (or unify `ProjectSettings` save config + `state-schema.json` + `flags.json` under a coherent "Game State & Saves" workspace) and add a Playtest **Save & State Inspector** panel showing live flags, `StateRegistry` payloads, and mock save slots. Distinguish Studio's top-bar action labels clearly (e.g., "Commit Changes" vs "Export .pxz" vs "Game Save Settings").

### 4.2 Raw JSON Textareas in RPG Database & Unconfirmed Save Deletion in Console — **P1**

- **Reference**:
  - `packages/editor/src/rpg-database/RPGDatabaseEditor.jsx` (nested fields `stats`, `overlayLayer`, `modifiers`, `defaultState`).
  - `packages/console/src/components/SaveAvatarDrawer.jsx` (delete slot buttons, lines 48–68 & 118–126).
- **Justification**:
  1. Core RPG fields (`stats`, `modifiers`, `overlayLayer`, `defaultState`) fall back to raw JSON textareas in `RPGDatabaseEditor`, exposing creators to syntax errors and hidden schema keys.
  2. In Console's `SaveAvatarDrawer`, clicking delete on Autosave (Slot 0) or any manual save slot immediately deletes the save with no confirmation dialog or undo.
- **Suggested Improvement**: Replace raw JSON textareas in `RPGDatabaseEditor` with structured key-value/stat editors backed by `data/character-schema.json` stat keys and asset pickers. Add an inline two-step confirmation ("Confirm Delete?") in `SaveAvatarDrawer` before erasing any save slot.

---

## 5. VFX Authoring & Application Complexity

**Files**: `packages/editor/src/vfx-skill-editor/VFXSkillEditor.jsx` (1,674 lines), `packages/editor/src/tileset-editor/TilesetEditor.jsx`, `packages/editor/src/map-editor/panels/MapLayerInspector.jsx` (1,650 lines), `packages/editor/src/components/BehaviorEditor.jsx`, `packages/core-js/src/engine/core/vfx/PixelVfxLibrary.js` (2,285 lines), `packages/core-js/src/engine/scripting/bindings/cameraVfxBindings.js` (402 lines)

### 5.1 Five Disconnected VFX Pathways & Zero Declarative VFX Attachment for Maps, Entities, Triggers, and Behaviors — **P0**

- **Reference**:
  - `packages/editor/src/vfx-skill-editor/VFXSkillEditor.jsx` (authors `.vfx.json` timelines on a hardcoded 8×8 synthetic grid with fixed caster `(2,5)` and target `(5,5)`).
  - `packages/editor/src/tileset-editor/TilesetEditor.jsx` (`tileEmitters` limited to 7 hardcoded presets: `fountain`, `fireflies`, `embers`, `petals`, `pollen`, `sparks`, `water`).
  - `packages/editor/src/map-editor/panels/MapLayerInspector.jsx` (`skybox` mode `emitters`, lines 725–800: same 7 hardcoded presets, always spawns at map center `[cx, cy, 3]` with no X/Y/Z coordinate inputs or click-to-place on map).
  - `packages/editor/src/components/BehaviorEditor.jsx` (5 declarative behaviors, zero VFX hooks; scripts are raw text fields).
- **Justification**: Creators have no unified way to attach a custom `.vfx.json` or `PixelVfxLibrary` preset to a map cell, placed sprite, 3D object, trigger zone, skill, or behavior event (`onInteract`, `onEnter`, `onExit`). Map emitters cannot even be positioned visually or numerically in `MapLayerInspector`—they are stuck at the map center. Using any custom `.vfx.json` outside of a `.pxc` cutaway requires hand-writing PixoScript (`pixos.play_pixel_vfx(...)`, `pixos.add_emitter(...)`) with manually memorized preset names and coordinates.
- **Suggested Improvement**:
  1. Introduce a shared **`VfxPicker`** component that lists both built-in `PixelVfxLibrary` presets and project `vfx/*.vfx.json` timelines with a live canvas thumbnail preview.
  2. Add declarative **VFX Hooks** (`onEnter`, `onInteract`, `onTrigger`, `ambient`) directly inside `MapLayerInspector` (for cells, sprites, objects, and triggers) and `BehaviorEditor`, emitting standard metadata consumed by `Zone` at runtime.
  3. Add click-to-place and X/Y/Z coordinate controls for map emitters in `MapLayerInspector`, and allow `VFXSkillEditor` to preview against an actual project map/sprite rather than only a synthetic 8×8 grid.

---

## 6. Editor UI/UX, Layout & Mental Model Alignment

**Files**: `packages/editor/src/shell/EditorShell.jsx` (1,404 lines), `packages/editor/src/shell/IconRail.jsx`, `packages/editor/src/shell/AssetCatalog.jsx`, `packages/editor/src/shell/perspectives.js`, `packages/editor/src/shell/toolRegistry.js`, `packages/editor/src/shell/useToolOpeners.jsx` (2,427 lines), `packages/editor/src/components/TriggerReferenceDrawer.jsx`, `packages/editor/src/components/MenuEditor.jsx`, `packages/editor/src/menu-editor/MenuEditorTool.jsx`

### 6.1 Perspective & Navigation Mental Model Friction — **P1**

- **Reference**: `packages/editor/src/shell/perspectives.js`, `packages/editor/src/shell/IconRail.jsx`, `packages/editor/src/shell/AssetCatalog.jsx`, `packages/editor/src/shell/EditorModals.jsx` (line 559) vs `packages/editor/src/shell/useToolOpeners.jsx` (lines 1437, 1984, 2002).
- **Justification**:
  1. Related authoring tasks are split across perspectives without cross-links: characters live in **Craft** while classes/skills/items/statuses live in **Story**; map layout lives in **World** while tile definitions and collision flags live in **Craft**; `MenuEditor` opens both as a modal (`EditorModals.jsx:559` via `components/MenuEditor.jsx` wrapper) and as a workspace tab (`MenuEditorTool.jsx` via `useToolOpeners.jsx:1437`), creating two different save flows and layouts for the same concept.
  2. `AssetCatalog` groups files by filesystem folder rather than game-entity relationships, forcing creators to know internal paths (`data/character-schema.json`, `maps/<id>/cells.json`, `modes/<id>/mode.json`).
  3. `EditorShell.jsx` (1,404 lines) and `useToolOpeners.jsx` (2,427 lines) centralize tool wiring, modal orchestration, and dirty-state synchronization across custom DOM events (`px:tool-dirty`, `px:shell-save`), leading to fragile cross-tool synchronization.
- **Suggested Improvement**: Standardize `MenuEditor` on a single tab-based entry point (retiring the modal duplicate). Add contextual "Jump to Linked Asset" buttons in every inspector (e.g., from Map Sprite → Character/Sprite Editor; from Map Tileset → Tileset Editor; from Skill → VFX Editor). Replace implicit DOM event buses (`px:tool-dirty`) with a typed workspace store/context.

### 6.2 Fragmented UI Primitive Libraries Within Editor — **P1**

- **Reference**: 39 files in `packages/editor/src` import from local `../ui` (`packages/editor/src/ui/*`) while 28 files import from `@pixospritz/ui` (`packages/ui/src/index.jsx`).
- **Justification**: Two parallel component libraries coexist inside the editor, with mismatched prop contracts (`appearance` vs `variant` on buttons, divergent modal/input/tab styling and keyboard accessibility). This directly causes the clunky, inconsistent look-and-feel across tools.
- **Suggested Improvement**: Complete the migration of the remaining 39 files from `packages/editor/src/ui` to `@pixospritz/ui` and remove `packages/editor/src/ui` once all consumers are unified.

### 6.3 Overloaded Monolithic Inspector & Tool Views — **P2**

- **Reference**: `packages/editor/src/map-editor/panels/MapLayerInspector.jsx` (1,650 lines), `packages/editor/src/tileset-editor/TilesetEditor.jsx` (2,065 lines), `packages/editor/src/tile-editor/index.jsx` (1,900 lines), `packages/editor/src/sprite-editor/index.jsx` (1,868 lines), `packages/editor/src/vfx-skill-editor/VFXSkillEditor.jsx` (1,674 lines).
- **Justification**: Core editor tools pack canvas rendering, serialization, undo/redo history, and deeply nested inline-styled inspector forms into 1,500–2,000+ line single files. Complex inline styles override design tokens inconsistently and make layout regressions difficult to prevent.
- **Suggested Improvement**: Decompose each tool into `state/` (hooks/reducers), `canvas/` (renderer), and `panels/` (focused sub-panels using `@pixospritz/ui` primitives and CSS variables).

---

## 7. Core-JS Engine & Specification Adherence

**Files**: `packages/core-js/src/spritz/player.js`, `packages/core-js/src/engine/core/cutscene/PxcPlayer.js` (2,287 lines), `packages/core-js/src/engine/core/scene/zone.js` (1,967 lines), `packages/core-js/src/engine/core/vfx/PixelVfxLibrary.js` (2,285 lines), `packages/specs/formats/manifest.schema.json`

### 7.1 Default Viewport Mismatch Between `SpritzPlayer.mountBundle` and Console Player — **P1**

- **Reference**: `packages/core-js/src/spritz/player.js` (`mountBundle`, lines 464–465: `width = 480, height = 640`) vs `packages/console/src/hooks/useCartridgeLoader.js` (`resolveViewportDimensions`, line 41: `{ width: 1280, height: 720 }`).
- **Justification**: Embedded bundles mounted via `SpritzPlayer.mountBundle` without explicit dimensions default to portrait `480×640` and ignore `manifest.settings.resolution`, whereas Console Player defaults to widescreen `1280×720` and honors `manifest.settings.resolution` / `aspectRatio`. The same `.pxz` renders at drastically different aspect ratios depending on host.
- **Suggested Improvement**: Export a single shared `resolveViewportDimensions(manifest, defaults)` helper from `pixospritz-specs` or `pixospritz-core` and use it in both `SpritzPlayer.mountBundle` and `useCartridgeLoader`.

### 7.2 Specification & Format Version Drift Across Demos and Schema — **P2**

- **Reference**: `packages/specs/formats/manifest.schema.json` (deprecation notes referencing `1.2.0` for `consoleVersion`, `supportedConsoleVersions`, `callbacks`); `packages/demos/*/manifest.json`; `packages/demos/example-spritz/manifest.json`.
- **Justification**:
  1. `packages/demos/example-spritz/manifest.json` still declares deprecated `consoleVersion` and `supportedConsoleVersions` fields.
  2. All 8 demos declare `formatVersion: "1.1.0"` while `manifest.schema.json` documents `1.2.0` deprecations without updating demo manifests or setting `default` to `1.2.0`.
  3. `manifest.schema.json` defines `hud` and `trophies` schemas in detail, yet **0 of 8** demos exercise `hud` or `trophies`.
- **Suggested Improvement**: Remove deprecated fields from `example-spritz/manifest.json`, align `formatVersion` defaults and demo manifests with the active spec version, and add a CI check in `scripts/check-contracts.mjs` that warns on deprecated fields in first-party demos and templates.

### 7.3 Engine Monoliths & Mixed Naming Conventions in `core-js` — **P2**

- **Reference**: `packages/core-js/src` (186 `.js` files: 64 `PascalCase`, 116 `camelCase`, 4 `kebab-case`, 2 other; e.g., `zone.js` alongside `ZoneMeshBuilder.js`, `sprite.js` alongside `SpriteLayerStack.js`, `camera.js` alongside `CameraEffects.js`). Monoliths: `PxcPlayer.js` (2,287 lines), `PixelVfxLibrary.js` (2,285 lines), `zone.js` (1,967 lines).
- **Justification**: Mixed file naming makes imports unpredictable across packages, and multi-thousand-line engine classes (`PxcPlayer`, `PixelVfxLibrary`, `Zone`) conflate parsing, state management, and WebGL/DOM rendering in single modules—making it harder for Editor preview tools to reuse engine logic cleanly (which directly caused `CutscenePlayer.jsx` to re-implement partial scrubbing and placeholder VFX).
- **Suggested Improvement**: Extract pure parser/evaluator modules from `PxcPlayer.js` (so Editor `CutscenePlayer` and runtime `PxcPlayer` share one AST/state evaluator) and split `PixelVfxLibrary.js` into preset data vs. particle simulation/renderer. Standardize new and refactored modules on one naming convention (e.g., `PascalCase.js` for classes, `camelCase.js` for pure utility modules).

---

## 8. Console Player

**Files**: `packages/console/src/App.jsx` (765 lines), `packages/console/src/components/PlayingView.jsx` (394 lines), `packages/console/src/components/LauncherView.jsx` (401 lines), `packages/console/src/components/SaveAvatarDrawer.jsx` (186 lines), `packages/console/src/components/AccountModal.jsx`, `packages/console/src/hooks/useCartridgeLoader.js`

### 8.1 Desktop "Remix in Studio" Drops Active Cartridge Context — **P1**

- **Reference**: `packages/console/src/components/PlayingView.jsx` (lines 240–254).
- **Justification**: In web mode, clicking `Remix in Studio ↗` navigates to `remixUrl` containing `?pxz=<activePxzUrl>`. In desktop mode (`window.pixosDesktop?.openStudioWindow`), the button calls `window.pixosDesktop.openStudioWindow()` with **no arguments**, discarding `activePxzUrl` and opening an empty Studio window.
- **Suggested Improvement**: Pass `{ pxz: activePxzUrl, manifestUrl }` (or the local file path when loaded via `loadLocalPath`) to `window.pixosDesktop.openStudioWindow(...)` so desktop remixing opens the active cartridge directly.

### 8.2 Embed Mode Strips Controls Help & Save/Avatar Access — **P2**

- **Reference**: `packages/console/src/components/PlayingView.jsx` (lines 285–325).
- **Justification**: When `embedMode` is active, both `SaveAvatarDrawer` and `Controls Help` are suppressed (`{!embedMode && ...}`), leaving players of embedded games with no way to discover key bindings or manage saves/BYOC avatars.
- **Suggested Improvement**: Add compact toggle icons for Controls Help and Saves & Avatar inside `.embed-floating-controls` (configurable via query flag such as `controls=0` if an embed host explicitly wants them hidden).

### 8.3 Account Modal Advertises Unimplemented Cloud Purchases & Sync — **P1**

- **Reference**: `packages/console/src/components/AccountModal.jsx` (lines 89–92).
- **Justification**: The modal invites players to sign in to _"link purchased `.pxz` spritzes from the PixoSpritz Hub"_ and sync trophies/saves, even though the website store explicitly states no payments or real Hub sign-in exist yet and all catalog games are free (`priceCents: 0`).
- **Suggested Improvement**: Align `AccountModal` copy with actual local/self-hosted server capabilities (local profile, optional self-hosted sync server URL, and local `.pxa` avatar management), removing references to unavailable purchases.

---

## 9. Project Templates Audit (`packages/editor/src/data/templates.json`)

| Template ID           | Manifest Genre      | HUD | SaveConfig | BYOC | VFX | Triggers (manifest) | Characters / Data / Audio | Modes        |
| :-------------------- | :------------------ | :-: | :--------: | :--: | :-: | :-----------------: | :-----------------------: | :----------- |
| `blank`               | Adventure / Starter | No  |    Yes     |  No  |  0  |          0          |           None            | `explore`    |
| `tactical-grid-rpg`   | Tactical RPG        | No  |    Yes     |  No  |  0  |          0          |           None            | `tactical`   |
| `hello-world`         | Tutorial            | No  |    Yes     |  No  |  0  |          0          |           None            | `explore`    |
| `dialogue-sequence`   | Visual Novel        | No  |    Yes     |  No  |  0  |          0          |           None            | `explore`    |
| `pixel-art-challenge` | Pixel Art Showcase  | No  |    Yes     |  No  |  0  |          0          |           None            | `explore`    |
| `space-shooter`       | Arcade Shooter      | No  |    Yes     |  No  |  0  |          0          |           None            | `explore`    |
| `action-platformer`   | Action Platformer   | Yes |   **No**   |  No  |  1  |          0          |           None            | `platformer` |

### 9.1 Templates Fail to Showcase Core Engine & Editor Features — **P1**

- **Reference**: `packages/editor/src/data/templates.json`.
- **Justification**:
  1. **6 of 7 templates** have no HUD, no VFX, and no declared triggers. **All 7 templates** have zero audio, zero `characters/*.json`, zero `data/` RPG database files, and zero BYOC configuration.
  2. `space-shooter`, `pixel-art-challenge`, and `dialogue-sequence` all reuse the generic `modes/explore/*` mode rather than genre-appropriate mechanics (e.g., projectile/wave loop for `space-shooter`, stage-driven branching VN mode for `dialogue-sequence`).
  3. `tactical-grid-rpg` lacks characters, `data/classes.json`, `data/skills.json`, `data/items.json`, HUD unit cards/turn order, cutscenes, and skill VFX—meaning a creator starting a tactical RPG starts with an empty database and no combat feedback.
  4. `action-platformer` is the only template with HUD and VFX, yet it is the **only** template missing `saveConfig`.
- **Suggested Improvement**:
  - Give every template a minimal, playable genre-authentic loop with working audio (at least 1 SFX + 1 BGM stub), a configured `hud`, `saveConfig`, and at least 1 interactive trigger + 1 VFX example.
  - Populate `tactical-grid-rpg` with starter `characters/`, `data/classes.json`, `data/skills.json`, `data/items.json`, `hud.unitCards` + `hud.turnOrder`, and 1 skill `.vfx.json`.
  - Give `space-shooter` a dedicated arcade shooter mode with movement/firing/score HUD and hit VFX, and give `dialogue-sequence` a branching `.pxc` cutscene using `@choice`, `@backdrop`, `@camera`, and portraits.

---

## 10. Demos Audit (`packages/demos/*`)

| Demo                | Format  | HUD | SaveConfig | BYOC | VFX Files | `characters/` & `data/` | `.pxc` Files | Dialogue Lines | `@camera` | `@vfx` | `@transition` | `@choice` | `@live3d` |
| :------------------ | :-----: | :-: | :--------: | :--: | :-------: | :---------------------: | :----------: | :------------: | :-------: | :----: | :-----------: | :-------: | :-------: |
| `aether-chronicles` |  1.1.0  | No  |    Yes     |  No  |     0     |           No            |      2       |       9        |     4     |   0    |       0       |     0     |     0     |
| `astral-sanctum`    |  1.1.0  | No  |     No     |  No  |    >0     |           Yes           |      4       |       7        |     5     |   12   |       3       |     0     |     3     |
| `balamb-garden`     |  1.1.0  | No  |     No     |  No  |    >0     |           Yes           |      6       |       17       |     1     |   1    |       0       |     0     |     0     |
| `emberfall-haven`   |  1.1.0  | No  |    Yes     | Yes  |    >0     |           Yes           |      3       |       5        |     6     |   1    |       0       |     0     |     0     |
| `example-spritz`    | 1.1.0\* | No  |     No     |  No  |     0     |           No            |      13      |     1,070      |     0     |   0    |      37       |     0     |     0     |
| `lantern-plaza-mp`  |  1.1.0  | No  |     No     |  No  |     0     |           No            |      1       |       2        |     2     |   1    |       1       |     0     |     0     |
| `skyward-citadel`   |  1.1.0  | No  |     No     |  No  |     0     |           No            |      2       |       4        |     0     |   0    |       0       |     0     |     0     |
| `verdant-sanctum`   |  1.1.0  | No  |    Yes     |  No  |     0     |           No            |      2       |       4        |     0     |   0    |       0       |     0     |     0     |

_\*`example-spritz` still includes deprecated `consoleVersion` and `supportedConsoleVersions`._

### 10.1 Severe Cross-Demo Inconsistency & Thin Narrative/Cinematic Presentation — **P1**

- **Reference**: `packages/demos/*/manifest.json`, `packages/demos/*/cutscenes/*.pxc`, `packages/website/data/ecosystem.json`.
- **Justification**:
  1. **Zero branching narrative across all 8 demos**: `@choice` count is `0` in every demo—directly contradicting `ecosystem.json`, which advertises `aether-chronicles` as featuring _"multi-character branching cutscenes"_.
  2. **Zero HUD configuration (`manifest.hud`) and zero trophies** across all 8 demos.
  3. **Cinematography & VFX disparity**: `skyward-citadel` (4 dialogue lines) and `verdant-sanctum` (4 dialogue lines) have zero camera directives, zero VFX, zero transitions, and zero `@live3d`. `example-spritz` has 1,070 dialogue lines with zero camera movement, zero VFX, and zero `@live3d`. Only `astral-sanctum` showcases `@vfx` (12) and `@live3d` (3), yet it has only 7 lines of dialogue and no `saveConfig`.
  4. **Inconsistent RPG & persistence coverage**: 5 of 8 demos lack `saveConfig`, 5 of 8 lack `characters/` and `data/`, and 7 of 8 lack `byoc`.
- **Suggested Improvement**: Define a **Showcase Quality Bar** applied uniformly across all flagship demos:
  - Every demo configures `manifest.hud` (styled with a genre-matched theme), `saveConfig`, and at least 1 interactive quest/story arc with a real `@choice` branch that sets a game flag (`@do setFlag`) affecting subsequent dialogue or world state.
  - Upgrade `skyward-citadel`, `verdant-sanctum`, `aether-chronicles`, and `emberfall-haven` cutscenes to combine establishing `@camera` pans/zooms, `@transition` wipes/fades, ambient/combat `@vfx`, and expressive portraits.
  - Modernize or clearly label `example-spritz` (removing deprecated manifest fields and adding camera/VFX/branching beats) so it does not read as an outdated legacy outlier.

---

## 11. Tutorials & Creator Onboarding

**Files**: `docs/creator/TUTORIALS.md`, `docs/creator/tutorials/01-first-world.md` (42 lines), `02-npcs-and-dialogue.md` (50 lines), `03-cutscenes-and-vfx.md` (49 lines), `04-custom-modes-and-hud.md` (52 lines), `05-multiplayer-and-byoc.md` (43 lines), `packages/editor/src/onboarding/HelpHub.jsx`

### 11.1 Shallow Tutorials & Broken VFX Workflow Example — **P1**

- **Reference**: `docs/creator/tutorials/03-cutscenes-and-vfx.md` (Step 3); all 5 files in `docs/creator/tutorials/`.
- **Justification**:
  1. All 5 tutorials are 42–52 lines long—acting as high-level checklists rather than step-by-step walkthroughs with concrete file paths, expected screenshots/outcomes, and troubleshooting notes.
  2. `03-cutscenes-and-vfx.md` instructs the creator to build `vfx/ember_burst.vfx.json` in Craft → VFX Editor, then immediately shows `pixos.play_pixel_vfx("sparkle", { count = 24 })`—never explaining how to actually invoke `vfx/ember_burst.vfx.json` in a cutscene, map trigger, or skill.
  3. Entire core workflows have **no tutorial at all**: Tileset → Tile → 3D Block Geometry authoring; Character Designer + RPG Database + Save System setup; attaching triggers/behaviors/VFX to map entities; and Playtest debugging.
- **Suggested Improvement**: Expand each tutorial into a complete, verifiable end-to-end guide with exact UI click paths, complete working snippets, and "Verify in Playtest" checkpoints. Fix `03-cutscenes-and-vfx.md` to wire the authored `.vfx.json` directly into both a cutscene and a map/skill trigger. Add dedicated tutorials for (a) Tileset & 3D Block Pipeline, (b) Characters, RPG Database & Saves, and (c) Map Triggers, Behaviors & Debugging. Surface deep links to each tutorial inside `HelpHub.jsx` keyed to the currently active Editor tool.

---

## 12. Ecosystem, Store & Portal Congruity

**Files**: `packages/website/store.html`, `packages/website/games.html`, `packages/website/creator.html`, `packages/website/data/ecosystem.json`, `packages/editor/src/components/CreatorAccountGate.jsx`, `packages/console/src/components/AccountModal.jsx`, `packages/server/src/ecosystem/stripeGateway.js`, `packages/specs/src/ecosystem.js`

### 12.1 Contradictory Storefront, Payment & Account Messaging — **P1**

- **Reference**:
  - `packages/website/store.html` (`#checkoutModal`: _"Asset Store purchases open with the PixoSpritz Hub launch — no payment is processed today"_).
  - `packages/website/creator.html` (lines 38–40, 56–58: _"Preview dashboard — accounts and purchases are stored in this browser only. No real sign-in or payment yet."_).
  - `packages/website/games.html` (nav calls it _"Game Store"_, H1 calls it _"Game Gallery"_, banner says _"All .pxz games are free to play at launch"_, yet page includes `#checkoutModal`).
  - `packages/website/data/ecosystem.json` (all 5 `.pxpack` asset packs and all 8 games have `priceCents: 0`).
  - `packages/editor/src/components/CreatorAccountGate.jsx` (lines 180–225: advertises _"unlock full saving, publishing, and Storefront listings"_).
  - `packages/server/src/ecosystem/stripeGateway.js` (implements Stripe Checkout for platform-owned `.pxpack` bundles).
- **Justification**: Users encounter conflicting narratives depending on where they enter the ecosystem: Studio's `CreatorAccountGate` and Console's `AccountModal` imply live paid storefronts and gated saving/publishing, `games.html` is labeled "Game Store" in the navbar while its body says "Game Gallery (free)", `creator.html` shows a full registration/publishing form that only writes to browser `localStorage`, and `store.html` shows checkout modals that cannot process payments.
- **Suggested Improvement**: Align all surfaces (Website nav, `store.html`, `games.html`, `creator.html`, `CreatorAccountGate.jsx`, `AccountModal.jsx`) around the **actual current offering**:
  - Rename nav items consistently to **Asset Library** (or **Starter Packs**) and **Game Gallery** until live commerce is enabled.
  - Remove dead checkout modals from free-only pages (`games.html`, free packs in `store.html`) and replace them with direct **Download `.pxpack`** / **Play in Console** / **Remix in Studio** actions.
  - Remove misleading _"unlock full saving"_ copy from `CreatorAccountGate.jsx` (local `.pxz` export and editing work offline without an account).

### 12.2 Catalog Claims & Shared Universes Out of Sync with Repository Assets — **P2**

- **Reference**: `packages/website/data/ecosystem.json` vs `packages/demos/*`.
- **Justification**:
  1. `ecosystem.json` advertises `game-aether-chronicles` as having _"multi-character branching cutscenes"_ while its `.pxc` scripts contain 0 `@choice` branches.
  2. `ecosystem.json` lists 3 Shared Universes (`uni-emberfall`, `uni-verdant-isles`, `uni-aether-frontier`) with curators, while only 2 demos (`emberfall-haven`, `verdant-sanctum`) contain `universe.json` files.
- **Suggested Improvement**: Generate `ecosystem.json` game capability badges and universe memberships programmatically in `scripts/build-catalog.mjs` from actual demo `manifest.json`, `universe.json`, and `.pxc` AST inspection so catalog metadata can never drift from shipped demos.

---

## 13. Codebase Cleanliness, De-duplication & Consistency

**Files**: `packages/editor/src/**`, `packages/core-js/src/**`, `packages/console/src/**`, `scripts/lint-budget.mjs`

### 13.1 Oversized Monolith Files Requiring Decomposition — **P2**

- **Reference** (verified line counts):
  - `packages/editor/src/shell/useToolOpeners.jsx` — **2,427 lines**
  - `packages/core-js/src/engine/core/cutscene/PxcPlayer.js` — **2,287 lines**
  - `packages/core-js/src/engine/core/vfx/PixelVfxLibrary.js` — **2,285 lines**
  - `packages/editor/src/tileset-editor/TilesetEditor.jsx` — **2,065 lines**
  - `packages/core-js/src/engine/core/scene/zone.js` — **1,967 lines**
  - `packages/editor/src/tile-editor/index.jsx` — **1,900 lines**
  - `packages/editor/src/sprite-editor/index.jsx` — **1,868 lines**
  - `packages/editor/src/cutscene-tool/index.jsx` — **1,787 lines**
  - `packages/editor/src/character-builder/CharacterBuilderTool.jsx` — **1,684 lines**
  - `packages/editor/src/vfx-skill-editor/VFXSkillEditor.jsx` — **1,674 lines**
  - `packages/editor/src/map-editor/panels/MapLayerInspector.jsx` — **1,650 lines**
  - `packages/editor/src/cutscene-tool/CutscenePlayer.jsx` — **1,519 lines**
  - `packages/editor/src/shell/EditorShell.jsx` — **1,404 lines**
- **Justification**: High file size concentrates unrelated responsibilities (data migration, state history, canvas rendering, modal orchestration, and UI layout), leading to duplicated patterns (e.g., manual JSON deep-clone undo stacks re-implemented independently in `TilesetEditor`, `CutsceneTool`, and other tools).
- **Suggested Improvement**: Extract a shared `useUndoHistory` hook in `packages/editor/src/shared/hooks/` (fixing StrictMode updater bugs once for all tools), split `useToolOpeners.jsx` into per-tool opener modules registered via `toolRegistry.js`, and modularize the >1,500-line editor and engine files along state/renderer/UI boundaries.

### 13.2 Naming, Documentation & Tooling Hygiene — **P3**

- **Reference**: `packages/editor/src/*` (`index.jsx` vs `ToolName.jsx`), `packages/core-js/src/*` (64 PascalCase / 116 camelCase / 4 kebab-case), `scripts/lint-budget.mjs` (triggers Node `DEP0190` warning on `spawn` with `shell: true`), 6 remaining `console.log` calls in source.
- **Justification**: Inconsistent entry filenames (`tile-editor/index.jsx` vs `tileset-editor/TilesetEditor.jsx` vs `menu-editor/MenuEditorTool.jsx`) and mixed casing in `core-js` slow navigation and review. `lint-budget.mjs` emits Node deprecation warnings on Node 24.
- **Suggested Improvement**: Standardize tool folder entry points (`<ToolName>Tool.jsx` + thin `index.js` barrel), replace remaining `console.log` calls with `debug(...)`, add JSDoc `@param`/`@returns` annotations on public `core-js` and `pixospritz-specs` exports, and update `scripts/lint-budget.mjs` to pass args without `shell: true` to eliminate `DEP0190`.

---

## 14. Consolidated Priority Matrix

| Priority | Area              | Finding                                                                                                                               | Key Reference                                                                                  |
| :------- | :---------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------- |
| **P0**   | Cutscene Preview  | Camera transforms warp UI controls & shake wipes pan/zoom                                                                             | `CutscenePlayer.jsx:336–398, 759`                                                              |
| **P0**   | Cutscene Preview  | `scrubToEvent` misses most directives; playback doesn't advance scrubber; Storyboard scrubber disconnected                            | `CutscenePlayer.jsx:167–224, 403–523`; `cutscene-tool/index.jsx:480–495`                       |
| **P0**   | Tileset Editor    | `renameTexture` silently drops `sideTextures`, `tileMetadata`, `emissive`, `tileLights`, `tileEmitters`; per-keystroke undo           | `TilesetEditor.jsx:362–389, 696, 1007`                                                         |
| **P0**   | Tileset Editor    | Atlas click silently overwrites selected tile instead of selecting                                                                    | `TilesetEditor.jsx:422–432`                                                                    |
| **P0**   | Characters        | Status edits in Character Builder silently overwritten by `data/statuses.json` on reload                                              | `CharacterBuilderTool.jsx:214–216, 536–560`                                                    |
| **P0**   | VFX Workflow      | 5 disconnected VFX systems; no declarative VFX picker/placement on maps, cells, sprites, objects, triggers, or behaviors              | `VFXSkillEditor.jsx`, `MapLayerInspector.jsx:725–800`, `BehaviorEditor.jsx`                    |
| **P1**   | Cutscene Preview  | `waitStageInput` traps control clicks; wrong damage popup removed; static circle VFX; stale `resourceCache`; silent parse error clear | `CutscenePlayer.jsx:226–334, 479–489`; `cutscene-tool/index.jsx:674–696`                       |
| **P1**   | Tileset Editor    | Duplicate `Sheet`/`Textures` tabs, StrictMode bug, 3-tool tile pipeline fragmentation                                                 | `TilesetEditor.jsx:106–120`; `tile-editor/index.jsx`                                           |
| **P1**   | Characters        | No New/Duplicate/Rename actions; silent file forking; 5-way split; no `characters` table in RPG DB                                    | `CharacterBuilderTool.jsx:533–545`; `RPGDatabaseEditor.jsx:9–151`                              |
| **P1**   | DB & Saves        | Save concepts split across 4 places; no Playtest Save/State Inspector; raw JSON textareas; unconfirmed Console save deletion          | `ProjectSettings.jsx`, `RPGDatabaseEditor.jsx`, `SaveManager.js`, `SaveAvatarDrawer.jsx:48–68` |
| **P1**   | Editor UI         | Dual UI library split (39 local `../ui` vs 28 `@pixospritz/ui`); dual modal/tab MenuEditor                                            | `packages/editor/src/**`; `EditorModals.jsx:559`                                               |
| **P1**   | Core-JS / Console | Default viewport mismatch (`480×640` vs `1280×720`); desktop Remix drops active cartridge                                             | `player.js:464–465`; `PlayingView.jsx:240–254`                                                 |
| **P1**   | Templates         | 6/7 templates lack HUD/VFX/triggers; 7/7 lack audio/characters/data/BYOC; generic `explore` modes on non-explore genres               | `packages/editor/src/data/templates.json`                                                      |
| **P1**   | Demos             | 0 `@choice` branches, 0 `hud`, 0 trophies across all 8 demos; sparse camera/VFX/narrative in half the showcase                        | `packages/demos/*`                                                                             |
| **P1**   | Tutorials         | Shallow 42–52 line guides; broken VFX step in `03-cutscenes-and-vfx.md`; missing core pipeline tutorials                              | `docs/creator/tutorials/*.md`                                                                  |
| **P1**   | Ecosystem / Store | Contradictory Store/Gallery/Checkout/Account copy vs free local-only current state                                                    | `store.html`, `games.html`, `creator.html`, `CreatorAccountGate.jsx`, `AccountModal.jsx`       |
| **P2**   | Core-JS / Specs   | Deprecated manifest fields in `example-spritz`; `formatVersion` drift; monolith engine files                                          | `manifest.schema.json`, `PxcPlayer.js`, `PixelVfxLibrary.js`, `zone.js`                        |
| **P2**   | Console           | Embed mode hides Controls Help and Saves & Avatar drawer                                                                              | `PlayingView.jsx:285–325`                                                                      |
| **P2**   | Ecosystem         | `ecosystem.json` claims & Shared Universes drift from actual demo assets                                                              | `packages/website/data/ecosystem.json`                                                         |
| **P2**   | Codebase          | 13 monolith files >1,400 lines; duplicated undo-history logic                                                                         | `useToolOpeners.jsx`, `EditorShell.jsx`, tool editors                                          |
| **P3**   | Codebase          | Mixed file naming conventions, JSDoc gaps, 6 `console.log` calls, `lint-budget.mjs` `DEP0190` warning                                 | `packages/core-js/src/**`, `scripts/lint-budget.mjs`                                           |
