# PixoSpritz Editor — UX/UI, Workflow & Game Design Audit

> **Status Note (Phases 1–3 Implemented):** Key architectural recommendations from this audit have now been implemented in `packages/editor`: Studio Perspectives (`World | Story | Craft | Code`) with contextual IconRail filtering and `All`/`Focus` toggle, built-in inspector suppression for canvas-first tools (`Map Editor`), embedded modal-less tabs (`ModeEditor`, `ShaderEditor`, `NetworkEditor`, `SkyboxEditor`, `UpdateTracker`), intent-grouped `NewFileDialog` templates, `px:shell-save` / `Ctrl+S` flush before scene playtesting, and untangled non-Disgaea defaults. Remaining items serve as a roadmap for ongoing polish.

**Prepared from:** `packages/editor` source (React 18 + Vite, WebGL2 renderer), the PixoSpritz monorepo ecosystem (`core-js`, `script`/PixoScript, `pixospritz-math`, `pixospritz-specs`, `console`, `player-desktop`, `ui`, `server`, `demos`), and supporting docs (`QUICKSTART.md`, `docs/ai-generator-local-first.md`, `docs/GETTING_STARTED.md`).

**Scope:** The editor only — how it leverages the PixoSpritz package engine ecosystem to give creators everything needed to craft engaging, high-production-value games. Audited through the lens of UX, UI, Navigation, Workflow, Creator mental models, mechanics, and game design principles.

**Perspective:** Software & game design consultant specializing in turning clunky, advanced, tedious software into tools people enjoy using — tools that improve creativity and productivity.

---

## Executive Summary

PixoSpritz is an impressively complete, opinionated game-authoring environment. The editor is not a generic "scene editor"; it is a **purpose-built world studio** built around a clear package paradigm (`.pxz` / "pixozine"), a world-as-graph mental model (zones linked by portals), and a tight loop of **paint → place → script → test → publish**. That clarity of intent is its greatest strength.

The shell has already undergone meaningful UX modernization: multi-document tabs with dirty indicators, a command palette (Ctrl+K), a shortcut reference (Shift+?), an undo/redo CommandBus, per-tool error boundaries (crash cards instead of white screens), toast-based feedback instead of `alert()`, a context-aware inspector, a problems dock, autosave, and validation badges on assets. These are the hallmarks of a tool built by someone who cares about creator experience.

**The headline finding:** PixoSpritz is _functionally rich but cognitively expensive_. The engine ecosystem is powerful, yet the editor asks the creator to hold too much in working memory — file paths, sidecar relationships, manifest registration, DSL syntax, and tool-mode switching — without enough scaffolding, affordance, or guided connection between tools. The tools are deep, but the _paths between them_ are clunky. A creator can make a great game; they just have to work harder than necessary to discover _how_.

The critical path is not "add more features." It is **reduce the distance between intention and result**: unify asset creation, make cross-tool wiring visible and manipulable, close the test loop, and progressively disclose complexity so a beginner ships a room on day one while an expert still has full control.

---

## Assessment Framework

The audit is organized around seven lenses, each scored qualitatively (Strong / Adequate / Weak / Critical) and justified:

| Lens                         | What it covers                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------- |
| **Ecosystem & Mental Model** | Package paradigm, world-as-graph, how tools map to engine concepts                |
| **Shell & Navigation**       | Layout, icon rail, asset catalog, tabs, inspector, diagnostics                    |
| **Tool-by-Tool**             | Each editor: strengths, weaknesses, critical path                                 |
| **Workflow**                 | Onboarding, creation loop, cross-asset workflows, test loop, publishing           |
| **Creator Mental Models**    | Direct manipulation, immediate feedback, locus of control, progressive disclosure |
| **UX/UI**                    | Visual design, interaction, keyboard, accessibility, feedback                     |
| **Game Design Principles**   | Juice, pacing, authoring ergonomics, player-vs-creator asymmetry                  |

Each tool and section ends with: **Strengths → Weaknesses → Critical path → Recommendations**.

---

## 1. Ecosystem Integration & Creator Mental Model

### The "Pixozine" Package Paradigm

A PixoSpritz game is a zip (`.pxz` / `.pixozine`) described by `manifest.json`. The editor is fundamentally a **package manager + asset studio**, not a monolithic scene file. Assets live at conventional paths:

- `maps/<id>/map.json` + sidecars `cells.json`, `heights.json`, `attributes.json`
- `tilesets/<id>/` (`tileset.json`, `tiles.json`, `geometry.json`)
- `sprites/<id>.json` + spritesheet image
- `scripts/*.pxs` (PixoScript), `cutscenes/*.pxc` (SpritzCut DSL)
- `modes/<name>/` (setup/update/teardown), `shaders/*.pxsl`, `menus.json`, `data/*.json`

The shell maintains a live `BridgedProjectRepository` over the zip, validates manifests semantically (`pixospritz-specs`), and surfaces asset health via the Asset Catalog and Problems dock. Publishing bundles to SVRN (creator keeps 95%).

**Strengths:**

- The package-as-single-file mental model is portable, versionable, and easy to back up/share.
- Semantic validation catches broken cross-references (missing tilesets, dangling portals) before they become runtime bugs — a strong error-prevention practice.
- Sidecar separation keeps `map.json` clean while letting the GUI own cells/heights/attributes.

**Weaknesses:**

- **Path literacy is required.** A creator must understand that `cells.json` belongs to `map.json`, that `tiles.json` is separate from `tileset.json`, and that changing a tileset name in the manifest must match the `tilesets/` folder. The editor hides some of this (sidecar redirect in `openFile`) but exposes it elsewhere (Asset Catalog managed groups, New File Dialog).
- **Manifest registration is manual and scattered.** Adding a new mode, shader, or map requires editing `manifest.json` in Project Settings _and_ creating the files. The two steps are not atomic in the UI — a creator can create `modes/foo/setup.pxs` but forget to register `foo` in `manifest.modes`, resulting in a silent failure or validation error they must diagnose in the Problems dock.
- **No "project skeleton" guardrails.** The blank template creates files, but there is no project doctor that says "your manifest references `maps/forest` but no `maps/forest/map.json` exists" until validation runs (and validation is manual or on-change, not continuous in a way that surfaces prevention at the moment of the mistake).

### World-as-Graph Mental Model

The World Overview (`ProjectOverview`) visualizes `initialZones`, map/zone linkages via doorway/portal sprites, and semantic validation. Maps are nodes; portals are edges. This is an excellent conceptual model for exploration/RPG games.

**Strengths:**

- The globe-icon "World" rail button and World Overview give a literal map of the game's structure.
- Portal editing across all maps (`portalsByMap`) lets a creator wire zone-to-zone travel without opening every map.
- `modes` (explore / tactics / fight) map cleanly to game design concepts.

**Weaknesses:**

- The graph is **visualized but not authored**. There is no node-link canvas where a creator draws a portal from Map A to Map B and watches the editor write the `zones` array on both sides. Portal wiring happens via modal dialogs (Portal Editor) or hand-editing sprite `zones` — disconnected from the world view.
- The World Overview is a _separate tab/tool_ rather than a persistent backbone. A creator cannot "live" in the world view and dip into maps; they context-switch.

### Critical Path — Ecosystem & Mental Model

1. Make manifest registration atomic: when a creator makes a new mode/shader/map via the editor, register it in the manifest in the same transaction, with undo.
2. Turn the World Overview into a navigable, editable graph (nodes = maps, edges = portals) so world structure is authored visually, not via modal forms.
3. Add continuous, preventive validation ("you deleted `tilesets/default` but `maps/main` still references it") rather than reactive validation after the fact.

---

## 2. Shell & Navigation (Information Architecture)

The shell (`EditorShell.jsx`) is a modern, well-considered layout:

- **Left Icon Rail** — tools grouped by workflow stage: Navigate (World), Build (Map/Sprite/Tileset/Tile/Blocks/Script/Menu), Compose & Systems (Cutscene/Mode/VFX/RPG DB/Shader/Network), Inspect / Assist (Model/AI/History).
- **Left collapsible Assets Panel** (`AssetCatalog`) — spec-driven, categorized, with thumbnails, filters (All/Modified/Issues), search, sync dots, managed sidecars, links (→ uses) and referencedBy (↳ used by).
- **Center** — Header + document tabs + full-bleed tool stage.
- **Right** — Context-aware Inspector (preview, path, type, quick actions, validation issues, related assets).
- **Bottom** — Tabbed Diagnostics Dock (Developer Console + Problems) and Status Bar (save state, autosave, validation).

**Strengths:**

- **Grouped rail** reduces cognitive load by workflow intent ("I want to build" → Build group) rather than dumping 16 tools flat.
- **Multi-document tabs** with dirty dots and close-without-save confirmation prevent data loss.
- **Command palette (Ctrl+K) + shortcut reference (Shift+?)** serve both mouse and keyboard creators; the `ShortcutHelp` is generated from the command registry so it never goes stale.
- **Inspector bidirectional linking** (links / referencedBy) is a standout feature — it makes the package's dependency graph visible and clickable, directly addressing the "how do these assets connect?" question.
- **Problems dock** with clickable rows that `onAssetLink` to the offending file is excellent error recovery.
- **Status bar** shows package name, active tool, dirty count, autosave toggle, validation summary — all glanceable.

**Weaknesses:**

- **Tool/tab duality is confusing.** Some tools open as tabs (map, sprite, script); others open as modal overlays (Light, Portal, Behavior, Shader, Mode, Skybox editors). The creator must learn which is which. A modal for Light Editor means you can't see the map while tuning lights — breaking the immediate-feedback loop for lighting.
- **Icon rail labels are abbreviated** ("Map", "Sprite", "Blocks", "RPG DB", "VFX") — concise but opaque to beginners. Tooltips help, but on-hover discovery is slow for a tool you use constantly.
- **No visual grouping header in the rail** beyond separators; the group labels (Navigate/Build/Compose/Inspect/Assist) exist in data but are not rendered, so the grouping is invisible.
- **The Assets panel and Inspector are mutually exclusive on narrow screens** (drawer switch) but both can be open on wide screens — fine, but the Inspector only shows when an asset is selected, so it's easy to forget it exists.
- **No search across tool content** — only asset name/path search. You cannot Ctrl+P "find all dialogue containing 'elder'" across scripts and cutscenes.
- **`details`/`summary` overflow menu** in the header is a native element that doesn't match the design system and is keyboard-unfriendly compared to a proper menu/command palette entry.

**Critical Path — Shell & Navigation:**

1. Unify tool launch: every tool should open as a tab (or a docked panel) so the creator can see the map while editing lights/portals/behaviors. Modals should be reserved for transient confirmations, not persistent authoring tools.
2. Render group headers in the Icon Rail so the workflow grouping is visible, not just data.
3. Add global content search (Ctrl+P) across scripts, cutscenes, and manifest text so creators can find logic, not just files.

---

## 3. Tool-by-Tool Assessment

### 3.1 Map Editor (`UnifiedMapEditor.jsx`) — The Center of Gravity

The map editor is the most sophisticated tool: a WebGL 2D/3D viewport with direct cell and entity picking, 9 editor modes (tiles/sprites/objects/animatedTiles/lights/portals/attributes/triggers/skybox), 8 tile tools (select/paint/erase/pick/fill/rect/line/height), copy/paste cells, undo/redo history, raycast picking, and asset discovery from the package.

**Strengths:**

- **Direct manipulation in the viewport** — click a cell to paint, click an entity to select it. This is the core creative act and it works well.
- **Tool-per-mode with single-letter shortcuts** (V/P/E/I/F/R/M/H for tools; 1–9 for modes) mirrors established tile-map editors (Tiled, Godot) and speeds up experienced users.
- **Height/elevation painting** and 2D↔3D projection toggle support the isometric 2.5D aesthetic that is PixoSpritz's signature.
- **Portal/sprite/object/light placement with color-coded markers** makes entity roles visually distinct.
- **Package asset discovery** populates sprite/object/tileset dropdowns from the open zip — no manual path typing for common placements.

**Weaknesses:**

- **Mode overload.** Nine modes + eight tools + view toggles = a high-mode-count interface. The onboarding wizard lists shortcuts but there is no in-editor mode legend; a creator must memorize or re-open the shortcuts dialog. Modes are switched by number keys with no on-screen reminder of what "3" does in the current context.
- **Entity property editing is implicit and scattered.** Selecting a sprite opens no visible property sheet inside the map editor; behaviors/scripts/portals are edited via separate modal editors (Portal Editor, Behavior Editor) triggered from the rail, not from the selected entity in-context. This breaks the "select → inspect → edit" loop the Inspector promises.
- **No multi-select or bulk edit.** Placing 20 floor tiles one cell at a time without fill/rect/line is tedious; even with those tools, there is no "select all sprites with behavior X" or bulk re-assignment.
- **Undo history is local to the map tab and not exposed in the shell's CommandBus consistently** — the map keeps its own `history` array while the shell has `bus.canUndo`; two undo systems coexist, which can confuse (Ctrl+Z behavior depends on which system owns the active edit).
- **No live "paint preview" of what a tile looks like in context** before placement — the palette shows the tile but not how it reads with neighbors/autotile (there is no autotiling at all; every tile is manually placed).
- **The atlas/UV resolution logic is complex and fragile** (extends-aware tileset loading, `resolveAssetPath`, fallback fuzzy matching) — when a texture fails to load, the map renders untextured with a console warning, but the creator gets no in-editor "this tile is missing its texture" affordance beyond the Problems dock.

**Critical path — Map Editor:**

1. Add an **in-context entity inspector** docked to the map editor (or make the right Inspector entity-aware) so selecting a sprite/light/portal shows its properties without opening a modal.
2. Add **autotiling / tile relations** so placing a floor tile automatically picks the correct edge/corner variant — this is the single biggest productivity gain for map authoring.
3. Consolidate undo into the shell CommandBus so Ctrl+Z is predictable regardless of tool.

**Recommendations:**

- Add a visible mode legend / active-mode indicator in the map toolbar (not just keyboard shortcuts).
- Add multi-select (drag marquee on entities) and bulk property edit.
- Add "missing texture/geometry" highlights directly on map cells (red X overlay) tied to Problems.

---

### 3.2 Sprite Editor (`sprite-editor/index.jsx`)

Canvas-based spritesheet frame editor with pan/zoom/cell-picking, 8-direction pill bar (S, SW, W, NW, N, NE, E, SE), Quick Slice Row & Auto-Fill 8 Directions, onion-skinning, animation preview (speed/loop), and package image picker.

**Strengths:**

- **Directional animation model** matches the engine's isometric needs (8 facing directions) — the editor speaks the engine's language.
- **Onion-skinning and animation preview** give immediate feedback on motion — core to pixel-art feel.
- **Auto-Fill 8 Directions** is a smart generator that reduces the tedium of creating directional sprite sheets.
- **Canvas pan/zoom** with smooth camera is good for pixel-accurate work.

**Weaknesses:**

- **No frame-level drawing tools.** This is a _frame-assembly_ editor (crop frames from a spritesheet), not a pixel-paint editor. There is no brush/eraser/pencil, no color palette, no layer support. A creator must draw elsewhere and import. The README promises "Create and edit pixel art sprites" but the tool only slices and animates imported sheets. This is a major expectation gap.
- **No preview at actual game scale / in-context.** You see the sprite in isolation, not on a map tile with lighting and scale.
- **Direction pill bar is unlabeled icons/text only** — fine once learned, but no visual preview of which direction is "active" in the animation player besides the pill highlight.

**Critical path — Sprite Editor:**

1. Decide the tool's identity: either (a) add native pixel painting (brush, palette, layers) so it truly "creates and edits pixel art," or (b) rebrand as "Sprite Sheet Importer & Animator" and make the import/pipeline story excellent (PSD/ Aseprite import, slice auto-detection).
2. Add an in-map sprite preview so the creator sees the sprite at tile scale with lighting.

**Recommendations:**

- Integrate with the AI Generator for sprite sheet creation (already partially there) and offer "send to map" one-click placement.

---

### 3.3 Tileset / Tile / Geometry Editors

**Tileset Editor** — atlas management (`tileset.json`) with texture assignment and sibling `tiles.json`/`geometry.json` loading. **Tile Editor** — individual tile definition (geometry stacks: `[geometryName, textureName, heightOffset]` triples). **Geometry Editor** — 3D block geometry (vertex/surface definitions).

**Strengths:**

- **Sibling-file awareness** (`buildTilesetSiblings`, `onOpenSibling`) keeps related files discoverable — opening a tileset offers to open its tiles and geometry.
- **Texture-to-tile usage mapping** (`textureUsage`) shows which tile consumes each atlas texture — useful reverse lookup.

**Weaknesses:**

- **The data model is exposed raw.** A tile is a `[geometry, texture, height]` array tuple edited as JSON. There is no visual tile painter: you cannot "click a texture in the atlas, then click a shape, and have the editor write the tuple." The creator must know the tuple format and manage indices manually.
- **Geometry is vertex-by-vertex JSON** (`vertices: [[[0,0,0],[1,0,0],...]]`) — extremely low-level for a "visual development tool." There is no visual 3D block builder; it's hand-authored OBJ-like data.
- **No tile palette preview with live map context** — you edit a tile in isolation, then go to the map to see if it reads correctly.

**Critical path — Tileset/Tile/Geometry:**

1. Build a **visual tile composer**: pick geometry shape (flat/block/etc.), pick atlas texture, set height offset, see a live 3D preview of the tile, and let the editor write the tuple. Eliminate raw tuple editing for the common case.
2. Add a **visual geometry primitive library** (cube, ramp, slope, stair) so creators don't hand-write vertex arrays.

**Recommendations:**

- Tile palette should show the tile's rendered 3D preview, not just the texture swatch.

---

### 3.4 Script Editor (`ScriptEditorTool.jsx` + Monaco)

Monaco-based PixoScript (Lua-inspired) editor with syntax highlighting and linting (`pixoscript-lint.js`), plus a Console Panel.

**Strengths:**

- **Monaco** is a proven, high-quality code editor — syntax highlighting, minimap, multiple cursors, all expected.
- **PixoScript is Lua-compatible** — accessible to a wide audience and deliberately game-focused (event callbacks, sprite_dialogue, etc.).
- **Console Panel** captures engine logs (error/warn/debug/info) inside the editor — good for debugging without opening browser devtools.

**Weaknesses:**

- **Run/Format commands were removed** ("dispatched dead px:\* events with no handlers") — a code editor without Run/Format is a text viewer with syntax highlighting. This is a significant regression in the feedback loop.
- **No inline error gutter / lint integration in the editor** — `pixoscript-lint.js` exists but it's unclear whether lint results surface in the Monaco editor as underlines or only in the Console/Problems.
- **No PixoScript API reference / autocomplete** — the creator must memorize the engine API (`pixos.sprite_dialogue`, `onInteract`, etc.) or consult external docs. No IntelliSense for the engine's global object.
- **Console is read-only** (`readOnly`) — you can read logs but not execute PixoScript snippets live against the running scene.

**Critical path — Script Editor:**

1. Restore **Run (execute current script in scene context)** and **Format** commands.
2. Add **lint underlines in-editor** and tie lint to the Problems dock.
3. Add **PixoScript IntelliSense / API docs hover** so the engine API is discoverable without leaving the editor.

**Recommendations:**

- Add a "Scratchpad" console where a creator can run one-off PixoScript commands against the live scene test.

---

### 3.5 Cutscene Tool (`cutscene-tool/index.jsx`)

SpritzCut DSL editor with events (Dialogue, Cutin, Wait, Action), Monaco editor with registered SpritzCut language, visual/code modes, `CutscenePlayer` preview, DSL parsing with multiline `"""` support.

**Strengths:**

- **Dual visual/code modes** serve both non-coders (event list) and power users (DSL text).
- **Multiline dialogue with `"""`** is a thoughtful authoring feature for long NPC text.
- **CutscenePlayer preview** gives immediate feedback on timing/dialogue flow.
- **Comment events survive parse→serialize round-trip** — good for notes in authored cutscenes.

**Weaknesses:**

- **The DSL is opaque.** `NAME: content` with bracket metadata `[key=value]` and `"""` blocks is powerful but undiscoverable. There is no visual event builder for beginners — they must learn the DSL syntax from docs.
- **Event types are limited** (Dialogue, Cutin, Wait, Action) — no Camera, Audio, Sprite-sprite, Branch/Choice, or Variable-set events, which limits storytelling depth for an RPG/exploration engine.
- **No branching/choice visualization** — for a dialogue-focused tool, there's no graph view of dialogue branches.
- **Asset references in cutscenes** (portraits, audio) rely on the fragile `assetLoader` trial-and-error path resolution (trying `.png`, `.gif`, `sprites/`, `textures/`, `_portrait` suffixes) — when a reference breaks, the failure is silent or a console warning, not an in-editor "missing asset" flag.

**Critical path — Cutscene Tool:**

1. Add a **visual event builder** (add dialogue → pick speaker → type text → pick portrait) so the DSL is a power-user export format, not the only authoring surface.
2. Add **branching/choice events** and a flow preview.
3. Make cutscene asset references first-class: pick from the Asset Catalog, validate that the referenced asset exists, and flag missing portraits/audio in the Problems dock.

**Recommendations:**

- Export cutscene to a `.pxc` AND generate the corresponding PixoScript trigger stub automatically.

---

### 3.6 Mode Editor, Shader Editor, Menu Editor, VFX & Skill Editor, RPG Database Editor

These are modal/project-level editors:

- **Mode Editor** — game modes (`modes/<name>/` setup/update/teardown `.pxs` + `mode.json`). Registers modes in manifest.
- **Shader Editor** — `.pxsl` shader sources, registered in manifest.
- **Menu Editor** — `menus.json` menu definitions.
- **VFX & Skill Editor** — VFX tracks, exports to `.pxc`.
- **RPG Database Editor** — data tables (classes, skills, items, bills, stages, senators) — currently commented out in `openFile` routing but present as a tool.

**Strengths:**

- Each domain has a dedicated editor with save/delete/preview (Mode has `onPreview` → Scene Test).
- Manifest integration is handled (adding a mode updates `manifest.modes`).

**Weaknesses:**

- **All are modals, not tabs** — you cannot see the map while tuning a mode or shader. Lighting, shader, and mode tuning require iterate-open-modal-tweak-close-test loops.
- **Shader editor has no live preview** of the shader on a map/sprite — it's text-only.
- **VFX and RPG DB feel like separate concerns** with weaker integration into the main flow (RPG DB routing is commented out).

**Critical path:**

1. Convert modal project editors (Light, Portal, Behavior, Shader, Mode, Skybox) into **docked panels or tabs** so they can sit beside the map viewport.
2. Add **live shader preview** (sample the shader on a sprite/tile in the viewport).

---

### 3.7 Previewers (Model, Image, Audio)

**Model Preview** (OBJ/MTL/GLTF/GLB), **Image Preview**, **Audio Preview**. Model preview auto-discovers MTL/textures, embeds external refs as data URIs, degrades gracefully on missing refs.

**Strengths:**

- Graceful degradation (missing textures don't block preview; missing refs are listed).
- OBJ/MTL/GLTF support covers the engine's 3D needs.

**Weaknesses:**

- Previewers are **read-only** — no transform/rotate/scale gizmo, no material tweak, no "use in map" action.
- No "send to geometry editor" or "bake to tile" from the model preview.

---

### 3.8 World Overview (`ProjectOverview.jsx`)

**Strengths:** manifest analysis, maps data, world graph linkages, asset health, semantic validation integration.

**Weaknesses:** Read-only visualization — no graph authoring (covered in ecosystem section).

---

### 3.9 AI Generator (`ai-generator/index.jsx`)

Optional plugin (build flag `VITE_AI_GENERATOR`), local-first (Ollama/llama.cpp/LM Studio default), cloud opt-in. Modalities: Full Game Package, Sprite Package, Portrait, Spritesheet, Audio, Cutscene, Script. Hardware profiler + model catalog with tiered recommendations. Game package orchestrator assembles context.

**Strengths:**

- **Local-first by default** — no account, no subscription, no API key required; respects privacy and offline work.
- **Hardware-aware model recommendations** (small/medium/large tiers) — excellent for accessibility across machines.
- **"Full Game Package" modality** — the most ambitious and valuable: generate a coherent starting project, not just isolated assets.

**Weaknesses:**

- **Hard dependency on external local services** (Ollama, Stable Diffusion, TTS server) that the creator must install and run separately. If not running, the tool shows "not configured" errors — a dead end for a creator who just wants to try it.
- **No fallback/templates when AI is unavailable** — the tool should offer "generate from template" as a local fallback so it's never a dead end.
- **Generated assets still need manual manifest registration** — the orchestrator writes files but it's unclear if it atomically registers them in the manifest.

**Critical path — AI Generator:**

1. Add a **local template fallback** ("No AI server detected — create from template instead") so the tool is never a dead end.
2. Atomic generation: generated files + manifest registration in one transaction.

---

## 4. Workflow Assessment

### First-Time User Experience

The `FirstTimeWizard` (4 steps: Welcome → Paint & Build Maps → Wire Scripts/Cutscenes/Menus → Shortcuts & Help) appears once (`pixospritz_wizard_seen`). It offers Try Demo / New Blank Project / Open .pxz. It teaches shortcuts (P/E/I/F/R/M/H, G/L, Ctrl+C/V, Ctrl+Z/Y, Ctrl+T, Ctrl+K, Shift+?).

**Strengths:** Concise, action-oriented, escape-aware, skip-able, step-based with checklist.

**Weaknesses:**

- It's **passive** (read and click) rather than **active** (do this, then that). No guided "paint your first tile" with highlighting.
- It appears **once and never again** — there's no way to re-enter a contextual onboarding for a specific tool (e.g., "first time opening the script editor").
- The blank template drops a full project at once (manifest, tileset, map, cells, script) — overwhelming rather than progressive.

### Typical Creation Loop

**Intended:** Open package → World Overview → open map → paint tiles → place entities → write scripts/cutscenes → Test Scene (Ctrl+T) → iterate → Publish to SVRN.

**Actual friction points:**

1. **Asset creation is dispersed.** To make an NPC you need: a sprite (Sprite Editor), a spritesheet image (imported or AI-generated), a script (Script Editor), a mode registration, a placement on the map (Map Editor), and possibly a cutscene (Cutscene Tool). None of this is a single "New NPC" action.
2. **Test requires manual save first?** Scene Test reads from the in-memory map state (good), but cross-asset changes (scripts) need saving before they're live — unclear boundary between "in-memory" and "on-disk" state.
3. **No "Play from here"** — Test Scene starts at `initialZones[0]`; you can't test from the current map position or a specific script state.

### Cross-Asset Workflows

The Inspector's `links`/`referencedBy` is the best cross-asset feature. But there is no **"wire this sprite to this script"** affordance — selecting a sprite on the map does not offer "attach script" or "create trigger hook" in-context.

### Publishing

Export Dialog → Publish to SVRN dialog → `buildSvrnBundle` → `uploadBundle` (local download target today; hub not yet live). Shows file count, dirty count, validation errors/warnings before export. Good: export is gated on validation state.

**Weakness:** SVRN publish is a one-way upload with no "export for web/itch.io/Steam" alternative documented — the ecosystem is tightly coupled to the SVRN network.

---

## 5. Creator Mental Models & Game Design Principles

| Principle                  | PixoSpritz Status                                                                                 | Assessment                        |
| -------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------- |
| **Direct manipulation**    | Strong in map viewport (click to paint/place); weak elsewhere (JSON tuples, DSL)                  | Inconsistent                      |
| **Immediate feedback**     | Map viewport + animation preview + cutscene player are good; shader/mode/script lack live preview | Partial                           |
| **Locus of control**       | High (expert can hand-edit everything) but low discoverability                                    | Expert-friendly, beginner-hostile |
| **Progressive disclosure** | Weak — 9 modes, 8 tools, 16 rail tools, manifest, DSL all exposed early                           | Poor for onboarding               |
| **Error prevention**       | Semantic validation + Problems dock + sidecar redirect are strong                                 | Good                              |
| **Error recovery**         | Undo/redo, crash cards, close-without-save confirmation, toast feedback                           | Good                              |
| **Consistency**            | Inconsistent: tabs vs modals, two undo systems, rail labels abbreviated                           | Needs work                        |
| **Affordance**             | Icons without group headers; mode keys unlabelled in-UI                                           | Weak                              |

**Game-design-specific concerns:**

- **Authoring ergonomics vs. player experience.** The engine clearly targets isometric 2.5D exploration/RPG (explore/tactics/fight modes, portal zones, dialogue). But the authoring tools don't reflect the _player's_ pacing. There is no "difficulty curve" for the creator: day one requires understanding manifests, sidecars, and DSLs.
- **No "juice" in the editor itself.** The editor is functional but austere — dark theme, no animation on state changes, no haptic/visual confirmation beyond toasts. For a tool meant to make creative games, the creator's own workspace should feel creative.
- **Creator ↔ Player asymmetry.** The Test Scene button exists, but there's no "record a playthrough" or "watch the NPC walk the path I just scripted" — the creator can't easily verify _feel_, only _function_.

---

## 6. UX/UI Detailed Assessment

### Visual Design / Design System

The design system (`design-system/index.js`) is complete and well-documented: colors (achromatic primary with teal/pink accents), spacing scale, typography (Inter + JetBrains Mono), shadows, border radius, animation, z-index, breakpoints. CSS variables are used (`--color-*`). The aesthetic is dark, high-contrast, developer-tool-like.

**Strengths:**

- A real design system with tokens — consistency is achievable.
- High contrast, legible monospace for code, clear status colors (success/warning/error).

**Weaknesses:**

- **The aesthetic is "developer tool," not "creative studio."** For pixel-art game makers, the workspace should celebrate color and craft, not look like a terminal. The design system's primary is near-white text on near-black — functional but uninspiring for an art tool.
- **No dark/light theme toggle** — pixel artists often work in light environments or prefer light UI for color accuracy.
- **Icon-only rail buttons** with abbreviated labels increase recognition cost.

### Interaction Design

**Strengths:**

- Drag-and-drop onto Assets Panel to import files.
- Drag-select map dir auto-loads map.json.
- `px-checkerboard` backgrounds for transparent image previews — good for pixel art.
- `imageSmoothingEnabled = false` in sprite canvas — correct for pixel art.

**Weaknesses:**

- **No touch/pen consideration** — the map viewport uses mouse raycasting; no touch pan/zoom for tablet pixel artists.
- **`details`/`summary` overflow menu** is native and inconsistent with the custom UI.
- **Modals trap focus** but some (Light/Portal/Behavior) are authoring tools that should not be modal.

### Keyboard & Accessibility

**Strengths:**

- Comprehensive keymap (`KeymapRegistry`) with single global listener, `when` guards, priority ordering, input-aware (doesn't hijack typing in inputs).
- Shortcuts documented and generated into `ShortcutHelp`.
- ARIA roles on tabs, tablist, dialog, inspector; `aria-live="polite"` on validation pills; focus management in onboarding.
- `ctrl+s`, `ctrl+shift+s`, `ctrl+z`, `ctrl+y`, `ctrl+w`, `ctrl+tab`, `Escape` — standard expectations met.

**Weaknesses:**

- No Mac `meta` vs `ctrl` normalization beyond chordOf — appears handled.
- No high-contrast mode or reduced-motion toggle beyond `prefersReducedMotion` utility (exists in design system but unclear if applied).
- No screen-reader labels on map canvas (WebGL is inherently inaccessible — acceptable but should be acknowledged with an alternative).

### Feedback & Status

**Strengths:**

- Toast feedback (errors only surfaced as toasts; saves are subtle via status pill).
- Save status bus (`useSaveStatus`, `reportSaveOk/Error`).
- Dirty dots on tabs, "All changes saved" status pill.
- Validation pill in header (errors/warnings/valid) clickable → Problems dock.
- Sync dots on assets ("modified since export").

**Weaknesses:**

- **Async operations lack in-progress UI** — file imports, AI generation, SVRN publish (has busy state), package loads — some show toast only; no skeleton/loading states in the Assets Catalog.
- **No "nothing happened" confirmation** for silent actions (e.g., deleting an asset shows toast; but bulk operations lack progress).

---

## 7. Critical Path for Improvement (Prioritized)

These are the changes that will most improve creator productivity and enjoyment, ordered by impact.

### Phase 1 — Close the intention–result gap (Weeks 1–6)

1. **Unify tool launch into tabs/docked panels.** Eliminate modal authoring tools (Light, Portal, Behavior, Shader, Mode, Skybox). Let creators keep the map visible while editing related properties. _Justification: immediate feedback and reduced context-switching are the biggest productivity levers._
2. **Add an in-context entity inspector.** Select a sprite/light/portal on the map → see and edit its properties (behaviors, scripts, target portal, color, intensity) without leaving the map. _Justification: direct manipulation + locus of control._
3. **Make manifest registration atomic.** Creating a mode/shader/map via the editor registers it in `manifest.json` in the same undoable transaction. _Justification: prevents the #1 class of "it worked in the editor but not in-game" bugs._

### Phase 2 — Reduce cognitive load (Weeks 6–12)

4. **Autotiling / tile relations.** Auto-select edge/corner tiles when painting. _Justification: map painting is the core creative act; manual per-cell placement is tedious at scale._
5. **Visual tile composer.** Pick geometry + atlas texture + height → see 3D preview → editor writes the `[geometry, texture, height]` tuple. _Justification: eliminates raw JSON tuple editing for the most common asset._
6. **Visible mode legend + active-mode indicator** in the map toolbar. _Justification: 9 modes are impossible to remember; reduce mode errors._
7. **Group headers in the Icon Rail.** Render Navigate/Build/Compose/Inspect/Assist labels. _Justification: makes the workflow grouping visible._

### Phase 3 — Expand the creative surface (Weeks 12–24)

8. **Native pixel painting in the Sprite Editor** (brush, palette, layers) OR rebrand as importer and add Aseprite/PSD import. _Justification: the README promises sprite creation; the tool currently only slices imported sheets — an expectation gap._
9. **Visual cutscene builder + branching/choice events.** _Justification: dialogue is central to exploration/RPG games; the DSL should be an export format, not the only surface._
10. **Global content search (Ctrl+P)** across scripts, cutscenes, manifest. _Justification: as projects grow, finding logic by file path doesn't scale._

### Phase 4 — Polish & platform (ongoing)

11. **Local template fallback in AI Generator** so it's never a dead end. _Justification: creator tools must always have a next step._
12. **Theme toggle (dark/light)** and a more "creative studio" visual direction. _Justification: pixel artists need color-accurate, pleasant workspaces._
13. **Run/Format + lint underlines + PixoScript IntelliSense** in the Script Editor. _Justification: a code editor that can't run code is a bottleneck._

---

## 8. Further Recommendations (Sound Justifications)

### A. Adopt a "Creator Journey" onboarding model

Replace the one-shot passive wizard with **progressive, contextual onboarding**: "Paint your first tile" (with the paint tool auto-selected and a highlight on the canvas), "Place your first NPC," "Write your first dialogue," "Test your scene." Each step unlocks only after the previous action is performed. _Justification: active learning beats passive reading; progressive disclosure prevents overwhelm._

### B. Create a single "New Entity / New Asset" action

From the map, right-click a cell → "Add NPC" → the editor creates the sprite, registers a script stub, registers the sprite in the manifest, places it on the cell, and opens the entity inspector — in one transaction. _Justification: the current 5-tool, 5-file process for a single NPC is the definition of clunky; collapsing it to one action is the single biggest UX win._

### C. Make the World Overview the navigable backbone

Let creators click a map node in the World Overview to open it, drag to create a portal edge between two maps (editor writes both `zones` arrays), and see the whole game's structure at a glance. _Justification: world-as-graph is the engine's core mental model; the editor should let creators author it visually._

### D. Surface "feel," not just "function"

Add a "record playthrough" or "ghost playback" in Scene Test so creators can watch an NPC follow the path they scripted, and a "feel" panel for tuning movement speed, dialogue pacing, and jump/physics parameters with live values. _Justification: great games are made in the tuning, not the implementation; the editor should make tuning immediate and visible._

### E. Treat validation as preventive, not reactive

Validate _before_ the creator makes a mistake: gray out "delete tileset" if a map references it; warn "this map has no starting player sprite" when opening Test Scene; highlight dangling portal targets in red on the map. _Justification: the best error is the one the user never makes._

### F. Document the "PixoSpritz Way" — one canonical workflow

The engine supports explore/tactics/fight modes, but there is no authored "recommended workflow for an exploration game" vs. "a tactics game." Provide template-driven onboarding paths (RPG, tactics, visual novel) so the creator's first choices match a supported pattern. _Justification: opinionated software succeeds when the opinion is clear and the first steps are paved._

---

## Appendix: Tool Inventory

| Tool                     | Type                   | Opens As              | Engine Domain                       |
| ------------------------ | ---------------------- | --------------------- | ----------------------------------- |
| World / Project Overview | World graph + manifest | Tab                   | Package/world structure             |
| Map Editor               | WebGL 2D/3D tilemap    | Tab                   | Maps, zones, cells, entities        |
| Sprite Editor            | Frame/animation canvas | Tab                   | Spritesheets, directional animation |
| Tileset Editor           | Atlas manager          | Tab                   | Tileset definitions                 |
| Tile Editor              | Tile tuple editor      | Tab                   | Per-tile geometry/texture           |
| Geometry Editor          | 3D block geometry      | Tab                   | Tile/sprite 3D geometry             |
| Script Editor            | Monaco PixoScript      | Tab                   | Game logic, callbacks               |
| Cutscene Tool            | SpritzCut DSL + visual | Tab                   | Scripted sequences                  |
| Menu Editor              | Menu JSON              | Modal (tab from rail) | UI menus                            |
| Mode Editor              | Game modes             | Modal                 | explore/tactics/fight               |
| Shader Editor            | `.pxsl` shaders        | Modal                 | Render shaders                      |
| VFX & Skill Editor       | VFX tracks             | Tab/standalone        | Visual effects                      |
| RPG Database Editor      | Data tables            | Tab                   | classes/skills/items/etc.           |
| Light Editor             | Light properties       | Modal                 | Map lighting                        |
| Portal Editor            | Portal wiring          | Modal                 | Zone transitions                    |
| Behavior Editor          | Entity behaviors       | Modal                 | NPC/object AI                       |
| Network Editor           | Multiplayer settings   | Modal                 | Server/netcode                      |
| Skybox Editor            | Skybox presets         | Modal                 | Map atmosphere                      |
| Model Preview            | OBJ/MTL/GLTF/GLB       | Tab                   | 3D assets                           |
| Image / Audio Preview    | Media preview          | Tab                   | Assets                              |
| AI Generator             | Asset generation       | Tab (optional)        | AI-assisted creation                |

---

**Bottom line:** PixoSpritz has the bones of an excellent creator tool — a clear package paradigm, a world-as-graph model, modern shell UX (tabs, palette, undo, validation, inspector linking), and a powerful engine underneath. The work ahead is not feature addition but **flow refinement**: fewer modes, more direct manipulation, atomic cross-asset actions, live previews, and progressive disclosure so the creator's first hour is joyful and their hundredth hour is powerful.
