# PixoSpritz Editor — UX & Productivity Audit

**Scope:** The PixoSpritz visual editor (`packages/editor`) only. Engine, runtime, console player, and server are out of scope except where they directly shape editor workflows (e.g., the package file format, validation).
**Audience:** Product owner and engineering leads.
**Method:** Source-level review of every registered tool, the shell, the command/keymap system, the asset model, and the onboarding/empty-state flows. Findings cite concrete files and behaviors rather than impressions.
**Tone:** Consultant's, not cheerleader's. Where something is good, it is said plainly; where it undermines the promise of the product, it is named directly.

---

## 1. Executive Summary

PixoSpritz's editor is the workbench for a genuinely interesting product: a WebGL, package-based engine with isometric 3D block maps, an 8-direction sprite system, a Lua-like scripting language, and a data-driven game framework. The engineering ambition is high, and the foundations of a serious editor are visibly present — a command palette, a unified keymap dispatcher, a specification-driven asset catalog with cross-references, lazy-loaded tool chunks, an undo bus, a per-tool error boundary, and a design-system layer.

But the editor is not yet enjoyable or fast to use, and in several places it actively breaks user trust. The three central problems are:

1. **The mental model is a tangle of overlapping concepts.** Twenty-plus "tools" in a rail, several sharing names ("Geometry Editor 3D" appears twice, "Tile Editor" vs "3D Block & Tileset Studio"), map-scoped systems embedded *inside* the Map Editor while also existing as standalone panels, and a document model where markdowns in the docs describe pixel painting that the code does not actually do. A new user cannot form a reliable picture of what this app is for or where to go to do a thing.

2. **Critical authoring loops are incomplete or broken.** The "Sprite Editor" is a **frame slicer**, not a pixel painter — the entire pencil/brush/fill/selection tool suite exists in `sprite-editor/tools/` but is **never imported by any editor**. The Map Editor **destroys per-cell attributes whenever a tile is painted** (`paintCell` resets `attributes` to `{}`). There is **no save-on-close / beforeunload guard** in the main app, so unsaved work is lost if the tab closes. Undo is implemented twice with different behavior (shell CommandBus vs. per-tool history), and the map editor's Ctrl+Z is routed to the shell bus which the map tool doesn't use.

3. **Feedback loops are slow and brittle.** Saving a map to a ZIP-in-memory, dual undo, re-validation on every dirty change, and heavy tool panels each a few thousand lines long mean the editor feels heavy. Writes are manual and scattered (each tool has its own Save button + `px:shell-save` listener), so users can't answer the basic question "is my work saved?" with confidence.

**The single most important strategic move** is to pick one **north-star task** — "build a small playable room with a door to another room that has a start menu, a main player who can navigate and interact with sprites, objects and triggered interactions, one cutscene, and two modes such as a battle in the second room with a boss" — and make every tool, label, and keyboard path converge on that task, ruthlessly cutting or hiding everything that doesn't serve it. The second is to **make the core loops actually loop**: paint → save → play → see it; paint → undo; sprite → draw → save. Today several of these loops do not close.

**Strengths** are real and worth protecting: the World Overview as a sense-making surface; the asset catalog's cross-references and issue filters; the command palette + keymap architecture (underused but correct in design); per-tool lazy loading and crash containment; the semantic validator surfaced in a Problems dock. These are the traits of an editor people *could* enjoy. They are buried under a cliff of fragmentation.

---

## 2. What This Software Is (My Read)

A **package workbench**, not a level editor. Everything is a `.pxz` "pixozine" archive read into an in-memory ZIP filesystem. The user manipulates JSON documents (`map.json`, `cells.json`, `tiles.json`, `tileset.json`, `geometry.json`, `sprites/*.json`, `scripts/*.pxs`, `cutscenes/*.pxc`) through visual tools, then exports the archive. Validation runs against `pixospritz-specs`.

The intent is coherent: *author a world as documents, preview it, ship it*. The UX problem is that **the document-centric nature leaks everywhere** — paths are everywhere, "Related assets" lists are clinical, and the visual tools are thin JSON editors in costume.

Two observations matter for every recommendation:

- **The core unit of value is a working room, then a connected world(ie. game mechanic or story).** Everything else — tilesets, sprites, VFX, RPG database, menus — is in service of that. The editor should be organized around that truth.
- **The product's differentiator is the 3D block / isometric workflow combined with a package format.** The 2D editing experience should therefore be *excellent and fast*, and the 3D experience should be the "wow." Right now the 2D experience is amateur, and the 3D experience is a wireframe-ish preview with blocks.

---

## 3. First-Run & Shell Experience

### 3.1 Onboarding

**Current behavior**
- The welcome surface (`app.jsx` empty state) offers three choices: **Open package**, **Try Elemental Trials** (a bundled `.pxz`), and **Create a blank project**, plus a template grid loaded from `data/templates.json`.
- A `FirstTimeWizard` exists but **is not shown automatically on first run** — `showWizard` defaults to `false` and is only opened from the "Guide" button. The `pixospritz_wizard_seen` key is written but never consulted to decide whether to show the wizard.

**Assessment**
- The empty state is good: three primed actions, a demo, templates. This is the strongest first-run moment in the product.
- The wizard is a **four-step static text modal** ("Welcome → Create Project → Explore the Editor → Need Help?") with no interactive step. It is not "onboarding"; it is a slide deck. It points at a "Help menu" and "documentation panel" that are ambiguous in the current shell.
- The blank project created inline in `app.jsx` differs structurally from the "Blank" template (e.g., it writes `maps/main/map.json` with `bounds` but no `cells` array, while the Map Editor expects `cells.json`). This means **"Create a blank project" can open into a "No map data" dead-end** depending on which file is opened.

**Findings**
- *Onboarding does not teach by doing.* No interactive first action, no guided "place your first tile" moment.
- *Two competing "blank" projects* with different shapes → inconsistent behavior between two buttons on the same screen.
- *Wizard is disconnected from state* — a flag is written, never read; the experience is static.

### 3.2 Shell layout

**Current behavior** (`EditorShell.jsx`)
- Top header: package title, active file, **Open Package**, **Commands**, **Shortcuts**, **Play**, **Play Game**, **Guide**, **Export**, **Save**, **Console**, **More** overflow, plus a validation pill and a "project status" pill.
- Left: icon rail (17+ buttons) + collapsible asset catalog.
- Center: panel toggles + **document tabs** + tool stage.
- Right: a "context-aware inspector" that is a *generic asset inspector* (thumbnail, path, links, issues) — **not** tied to the active tool's selection for most tools.
- Bottom: diagnostics dock (Console / Problems) + status bar (autosave toggle, save-all, error/warning counts).

**Assessment**
- The shell is thoughtfully constructed with **correct ARIA semantics**: tablists, `aria-controls`, roving tabindex, live regions on validation state, drawer scrim on narrow screens, Escape to close drawers. This is better accessibility discipline than most indie game editors.
- The header is **overloaded**: Save, Export, Play, Play Game, Commands, Shortcuts, Guide, Console, More, plus two status pills. At 11+ controls, the header competes with the tool UI for attention, and "Play" vs "Play Game" is a distinction that requires documentation.
- The right "inspector" is a **generic asset panel**, not a properties panel for the current selection in the current tool. For the Map Editor — which *does* build its own contextual inspector internally — this duplicates inspector functionality in two places (Map Editor's internal `<aside class="map-editor__inspector">` and the shell's inspector), creating confusion about which is authoritative.

**Findings**
- *Duplicate inspector surfaces.* Map editor's internal inspector and the shell inspector compete.
- *Status pills duplicate status.* Validation is surfaced in the header pill, the status bar, and the Problems dock.
- *"Play" vs "Play Game"* — two playback verbs with no clear affordance difference.

### 3.3 Command palette & keymap

**Current behavior**
- A single `KeymapRegistry` handles `keydown` once (good design). A `CommandRegistry` registers commands with shortcuts and `when` guards.
- Palette groups include shell, project, tools.

**Assessment & Finding (critical)**
- The architecture is **excellent** — one dispatcher, declarative commands, generated Shortcut Help. It is underused and inconsistently adopted:
  - The **Map Editor bypasses the keymap entirely** and installs its own `window.addEventListener('keydown', …)` for `v/p/e/i` (`UnifiedMapEditor.jsx`, ~line 518), so its tool shortcuts are invisible to the palette, help dialog, and have no `when` guard.
  - At least **25 raw `keydown` listeners** exist across the editor (measured by grep), including `useKeyboardShortcuts`, `useClipboard`, `EditorToolbar`, the map editor, and scene test. The promise of a "single keyboard dispatcher" is not upheld.
  - **Undo/redo is split-brain.** The shell binds `Ctrl+Z`/`Ctrl+Shift+Z` to a `CommandBus` (`app.jsx` undo/redo commands → `toolCore.bus`), but the Map Editor implements **its own `history`/`historyIndex` undo stack** and its top-bar Undo/Redo buttons call that. The keyboard shortcut does *not* undo map edits; the buttons do. Users will press Ctrl+Z after painting and nothing will happen (or nothing they expect).
  - **Shortcut help overstates capabilities.** `docs/website/EDITOR_GUIDE.md` documents sprite pencil/brush/fill/selection shortcuts (`P`, `B`, `E`, `F`, `I`, `L`, `R`, `O`, `S`) that do not exist in the running editor (see 4.2).

---

## 4. Tool-by-Tool Assessment

Tools are grouped by the role they play in a workflow, not the rail's current grouping (which mixes "Navigate," "Build," "Compose," "Inspect," "Assist" in ways that don't map to user intent).

### 4.1 Map Editor (`map-editor/UnifiedMapEditor.jsx`) — the flagship

**What it is:** A 2D/3D WebGL isometric map editor with nine embedded modes (Tiles, Sprites, Objects, Animated, Lights, Portals, Cells, Logic, Sky & Mode), a tile palette with thumbnails, entity placement, behaviors, script hooks, portals, lights, skybox presets, and per-cell attributes.

**Strengths**
- **Genuinely ambitious and mostly coherent.** The three-region layout (left dock, WebGL stage, right contextual inspector) is the right shape for this kind of tool.
- **Direct manipulation of entities** in the viewport with `Select`/Alt-click picking is a strong idea; portal linking between maps via `portalsByMap` is a real feature.
- **Per-cell attributes** (walkable, geo color, geo symbol, base panel) show a game-systems awareness beyond "paint tiles."
- **The mode tabs with live counts** (`MapModeTabs`) are a good scannable map of the map's contents.
- **Auto-tiler** exists as a system (`systems/AutoTiler.js`), and height editing (Z) is exposed via the toolbar.

**Weaknesses**
- **Painting destroys data.** `paintCell`, `paintLine`, and `eraseCell` all rebuild `attributes` and reset painted cells to `{}` (lines ~1203, ~1245, ~1262). Repainting a floor wipes the cell's walkability/geo/event configuration. This is a silent, corrupting data-loss bug in the most-used tool.
- **Undo is not wired to the keyboard** and is a full-state JSON snapshot clone on every single pixel of a brush drag (`pushHistory` deep-clones cells+heights+attributes+sprites+objects+lights+triggers on every move). On a moderate map this is a performance cliff and a memory hog. A brush stroke becomes dozens of history entries.
- **Save is a manual button and an event listener.** The top bar has "Save map •" when dirty, the shell also has Save, and the tool listens for `px:shell-save`. There is no visible concept of "last saved"; the `dirty` flag only clears on a successful `onSave`.
- **No rectangle/line/box/fill brush.** Only single-cell paint with interpolated drag (Bresenham line). Painting a room means dragging every row. There is no flood fill, no selection, no copy/paste, no "fill rectangle."
- **No layer/height visualization in 2D.** Heights are edited with a numeric stepper, not by painting elevation.
- **Modes are heavy.** Switching to Lights/Portals/Cells replaces the whole left panel; the tile palette disappears in those modes, so you can't see "I'm editing a portal *on top of* these tiles."
- **Error empty-states are dead ends.** "Tileset not loaded" and "No map data" tell the user what's wrong but offer **no action** to fix it (no "import atlas," no "create tileset").
- **2D view is a flat projection** of the same single atlas texture; it does not show entity sprites, only colored blocks for them (markers), so the "preview" is abstract rather than WYSIWYG.
- **"Test" is available but the connection to the current unsaved state is unclear** (it likely tests the saved package; the dirty buffer may not be what plays).
- **The Left Dock tile palette** uses text names and thumbnails but tiles are keyed by string; there is no category/folder grouping, no favorites, no recent tiles.

**Critical path to a great map editor**
1. **Fix data integrity first:** never reset attributes on paint; add an explicit "clear attributes" action. This single bug destroys trust.
2. **Make undo real and cheap:** route map edits through the shell `CommandBus` (or make the bus delegate to tool history) so `Ctrl+Z` works everywhere, and record one history entry per *stroke*, not per cell.
3. **Add the basic painting vocabulary users expect:** rectangle, line/box select, flood fill, copy/paste, and a height-paint mode. This is table stakes for a map tool.
4. **Collapse modes into one persistent workspace** (persistent tool palette + layer/system list) rather than a full left-panel swap.
5. **Make empty states actionable.**

---

### 4.2 Sprite Editor (`sprite-editor/index.jsx`)

**What it is:** A spritesheet **viewer and frame-slicer**. It shows the sheet with a grid, lets you click cells to define a frame for a direction, sets frame order/speed/loop, and previews the animation with onion skinning.

**Strengths**
- **Good frame-definition UX:** 8-direction pill bar with live counts, click-to-set frame, "Slice Row," "Auto-Fill 8 Dirs," pixel/cell coordinate fields, frame thumbnails, onion-skin preview.
- **Clean pan/zoom/pick mechanics**, ResizeObserver fitting, no double-offset issues (per its own header comment).
- **States tab** exposes state machines with next-state and dialogue/animate actions.

**Weaknesses — the headline finding**
- **It is not a pixel editor.** The entire tool suite in `sprite-editor/tools/` (`PencilTool`, `BrushTool`, `EraserTool`, `FillTool`, `EyedropperTool`, `LineTool`, `RectangleTool`, `EllipseTool`, `SelectionTool`, `ToolRegistry`, `createTool`) is **dead code**: no editor imports them. There is **no way to draw or edit a pixel** in the current sprite editor. The product's own `EDITOR_GUIDE.md` describes exactly the opposite (pencil `P`, brush `B`, eraser `E`, fill `F`, eyedropper `I`, line `L`, rectangle `R`, ellipse `O`, selection `S`, copy/paste shortcuts). The documentation and the code disagree about whether this is a sprite drawing tool.
- **No brush/palette/color UI is reachable.** `PaletteManager.jsx` exists (color palette add/remove) but is not mounted in the main sprite editor flow.
- **No undo** inside the sprite editor. Every `mut` is permanent.
- **Frame editing is coordinate-based** (Column X / Row Y px), not drag-and-drop reordering of a filmstrip; reordering requires editing the animation's comma-separated `frames` string.
- **No "new sprite" authoring path that lands you in a drawing surface** — a sprite is fundamentally "point at an existing PNG and slice it." For a product that markets "Sprite Editor — create and edit pixel art," this is a mismatch.

**Critical path**
1. **Decide and commit:** either (a) actually ship a pixel-drawing mode by wiring the existing tool suite into a canvas layer over the current frame, plus palette/brush size, or (b) stop calling it a sprite editor and position it as a "Spritesheet Slicer / Animator," and remove the dead tool code to end the confusion. Given the engine and docs, **(a) is the product-consistent choice** and the tools are already written.
2. **Add undo** to frame edits and drawing.
3. **Filmstrip drag-reorder** and inline animation timeline.
4. **Reconcile docs and reality** immediately (see §7).

---

### 4.3 Tileset Editor (`tileset-editor/TilesetEditor.jsx`) — "3D Block & Tileset Studio"

**What it is:** Maps texture names to sheet cells; tabs for Sheet, Textures, Setup, and an Issues tab; drag-rectangle assignment; a "Place" workflow; inline diagnostics (duplicate/invalid/malformed cells).

**Strengths**
- **Best-in-class diagnostics for its scope:** issues tab with duplicate/invalid/malformed cell detection and counts is exactly the kind of inline validation users need.
- **The drag-rectangle assignment** plus a dedicated search/filter on textures is a pleasant workflow.
- **Honest empty/broken states** (falls back to natural image size instead of guessing 512×512).

**Weaknesses**
- **Naming is misleading.** The rail label is "3D Block & Tileset Studio," but there is no block-building here; blocks live in Geometry/Tile editors. Users looking for "3D blocks" go here and find an atlas mapper.
- **No direct link from a tile to where it's used in the map** (the catalog helps, but the editor itself doesn't say "used in 3 maps").
- **Tileset "extends"** (`extends-utils.js`) is a real feature but there's no UI to author/visualize inheritance; it's a file-level concept users must know.

**Critical path**
1. Rename to **"Tileset Atlas"** or similar, and move "3D Block" language to the Geometry editor.
2. Add a "used by N maps" line on the selected texture and a jump-to-map action.

---

### 4.4 Tile Editor (`tile-editor/index.jsx`)

**What it is:** Composes named tiles from multiple geometry+texture layers with a Z offset (`[geometry, texture, zOffset, …]`), with an isometric preview that renders real atlas-textured triangles.

**Strengths**
- **The composition model is powerful and right:** a tile is a stack of (geometry, texture, z) layers. The isometric preview with real texture is a genuinely useful authoring aid.
- **Undo precedence** is explicitly handled (`undo-precedence.js`, `TILE_BINDING_PRIORITY`) — the one tool that consciously integrated with the shell's undo bus.

**Weaknesses**
- **Very technical UI vocabulary** ("triplets," "geometry + texture + z"), aimed at someone who already understands `tiles.json`.
- **Layer management via raw strings/selects**; no drag-to-layer, no visual list with reorder/duplicate.
- **Disconnected from the Map Editor's palette** — you define tiles here, then go to the map and find them by name; no "test in map" or "open in map."
- **The tile editor and the tileset editor are easily confused** (both read `tilesets/<id>/*.json`), and a `TilesetSiblingSwitcher` exists to hop between them, which acknowledges the confusion rather than removing it.

**Critical path**
1. Present layers as a **visual stack/list** with reorder and duplicate.
2. Add **"Preview in a map"** that opens the map with this tile selected.
3. Unify the tileset/tile/geometry triad behind one "Tileset" workspace with sub-tabs, so users stop hopping between three panels that edit sibling files.

---

### 4.5 Geometry Editor 3D (`geometry-editor/GeometryEditor3D.jsx`)

**What it is:** A 3D block/geometry editor with a WebGL canvas.

**Weaknesses** (confirmed by registry)
- **Registered twice** as `geometry-editor` and `geometry-editor-3d` with the **identical title** and loader. One is dead duplication. `getTool('geometry-editor')` and `getTool('geometry-editor-3d')` both exist but the rail uses `-3d`.
- **No discovery in the rail for its purpose** — the label "Geo 3D" is cryptic.

**Critical path**
1. Delete the duplicate registry entry.
2. Rename rail label to **"Blocks"** and frame it as the geometry primitive authoring surface.
3. Add a shortcut to the Tile editor ("drag a block into a tile layer").

---

### 4.6 Script Editor (`script-editor/index.jsx`)

**What it is:** Monaco-based editor with PixoScript/SpritzCut/PXSL languages, live lint (`pixoscript-lint.js`), diagnostics pill, console panel.

**Strengths**
- **The strongest tool in the editor.** Real syntax highlighting for custom languages, **live lint with markers** and a diagnostics count pill — this is developer-grade.
- **Console integration** with log routing from the engine (`addLogListener`).
- **Consistent save pipeline** (`px:shell-save` with tabId matching).

**Weaknesses**
- **No `pixos.*` IntelliSense / completion from context.** The guide promises engine API autocomplete; the editor registers language grammars but does not appear to supply a completion provider keyed to game assets/flags/sprites. Users writing `pixos.move_sprite("hero", …)` get no asset-name completion.
- **Script hooks live in the Map Editor as free-text paths with a `datalist`** — a parallel, weaker editing path. The strongest tool is not the path users encounter when wiring a sprite behavior.
- **No cross-file "go to definition" / find all references** for flags (`pixos.set_flag("x")` ↔ `has_flag("x")`), which is the #1 script refactor problem in a flag-driven engine.

**Critical path**
1. **Asset-aware completions** (flags, sprite ids, zones, menus) — the single highest-leverage productivity feature for scripters.
2. **From the Map Editor, script hooks should open the script editor at the right file and function** (they already have `openScriptPath`; make it a first-class action on every hook chip).
3. Add **find-references for flags**.

---

### 4.7 Cutscene Tool (`cutscene-tool/index.jsx`)

**What it is:** A dual-mode (visual timeline + DSL text via Monaco) cutscene/dialogue authoring tool with a live player, command palette and a branching-dialogue layer.

**Strengths**
- **Dual-mode authoring** (visual ↔ text) is exactly the right pattern for a DSL-driven engine and is a differentiator.
- **A real player** (`CutscenePlayer.jsx`, ~1,467 lines) with keyboard-driven stepping means you can *see* your scene, not just read it.
- **Inline command chips** (`@backdrop`, `@char`, `@do playBgm`, `@transition`, …) reduce DSL memorization.

**Weaknesses**
- **The visual mode's event types are underspecified in the code** (`EVENT_TYPES` = Dialogue, Cutin, Wait, Action) while the DSL supports far more (`@backdrop`, `@transition`, `waitInput`, `@vfx`, `@camera`, `@hitstop`, `@damage`, branching). The visual editor and the DSL are **not at feature parity**, so users hit a ceiling in visual mode and must "drop to text," which is a leaky abstraction.
- **Dual-mode round-tripping risk:** comments are preserved as events, but richer constructs (branching) may not round-trip cleanly between visual and text — a classic source of silent data loss.

**Critical path**
1. **Make one source of truth authoritative** (the DSL text) and treat the visual timeline as a *view/editor over that AST* so there is never a feature gap or round-trip loss.
2. Surface the full command set as draggable blocks; forbid "visual mode can't do this" dead ends.

---

### 4.8 Menu Editor (`menu-editor/`)

**What it is:** Edits a `{ menus: { [id]: menu } }` document, with item list, settings, and a close-to-truth live preview (selection + keyboard nav).

**Strengths**
- **Migration-on-load** (normalizes bare menu objects/arrays) is a thoughtful robustness feature.
- **Keyboard-navigable preview test** in the test suite suggests real care for the menu feel.

**Weaknesses**
- **Mostly a structured form editor** with a limited action vocabulary (`new_game`, `continue`, `open_settings` defaults; actions are free-text/slugged). No action autocomplete from engine actions.
- **Duplicate files:** `components/MenuEditor.jsx` and `menu-editor/MenuEditor.jsx` coexist; the registry loads `menu-editor/MenuEditorTool.jsx`, so `components/MenuEditor.jsx` is another candidate for dead duplication. Multiple same-purpose files raise maintenance risk.

**Critical path**
1. **Action picker backed by the engine's action registry** rather than typed strings.
2. Consolidate the duplicate MenuEditor files.

---

### 4.9 RPG Database Editor (`rpg-database/RPGDatabaseEditor.jsx`)

**What it is:** A ~323-line table editor for `classes/skills/items/bills/stages/senators` with fixed schemas.

**Strengths**
- Sensible default rows; schema-driven table UI.

**Weaknesses**
- **Hard-coded schemas** — adding a stat requires code change. Not data-driven from the engine.
- **Generic table** — no validation of cross references (e.g., a skill's `cutawayScript` pointing to a nonexistent `.pxc`), no link to related assets.
- **Only appears when a file path matches a regex** (`data/(classes|skills|items|…).json`); if the project uses a different folder, the tool silently doesn't apply and the JSON opens in the script editor. Fragile dispatch.

**Critical path**
1. Derive schemas/fields from the engine's data definitions.
2. Validate references inline (reuse the semantic validator) and link to the referenced asset.

---

### 4.10 VFX & Skill Timeline (`vfx-skill-editor/VFXSkillEditor.jsx`)

**What it is:** A ~713-line timeline editor that emits ordered `@camera/@sprite/@vfx/@hitstop/@damage` commands with presets and a canvas preview.

**Strengths**
- **Presets are excellent onboarding** ("Crimson Flame," "Ice Nova," "Thunder Strike"…): users can start from something that works and tweak.
- **Live canvas frame rendering** tied to playhead.

**Weaknesses**
- **Command strings are still typed** (`command` + `args` as free text), so it's a friendly timeline over a DSL, not a structured keyframe editor. Typos produce silent no-ops.

**Critical path**
1. Replace free-text command/args with **typed fields per command type** (validated), keeping a "raw" escape hatch.

---

### 4.11 World Overview (`components/ProjectOverview.jsx`) — "World"

**What it is:** Package-level overview: manifest settings, world graph linkages, map portals, entity behaviors, asset health (semantic validation).

**Strengths** — *This is the editorial center of gravity and should be promoted.* It gives a **package-level sense-making surface** — the one place a creator sees the "world" rather than a file. Asset health and linkage visualization are high-value for an interconnected, reference-heavy format.

**Weaknesses**
- It is reachable only as a rail button that resolves to `world-overview` (note: the registry id is `project-overview` but the rail uses `world-overview` and `app.jsx` special-cases `activeTabId === 'project-overview'` → `setActiveTool('world-overview')`), and there is no clear "this is where you understand your game" framing.
- **It does not help you start a new room or add a connection** — it's read-mostly.

**Critical path**
1. Make the World Overview the **default landing view when a package opens** and add primary actions ("Add a room," "Draw a connection") so it's a launcher, not a report.

---

### 4.12 Previews: Image, Audio, 3D Model, Geometry duplicate

- **Image Preview** — solid, blob-URL based (good, avoids base64), Shift+wheel zoom.
- **Audio Preview** — lightweight, shows metadata.
- **Model Preview** — OBJ/MTL/glTF with texture discovery.
- **Strengths:** all three are *read-only previews* and correctly scoped as such.
- **Weakness:** they are **listed in the same rail as authoring tools**, so the rail mixes "make things" with "look at things." This dilutes the rail and increases the likelihood a user clicks "Model" expecting to model.

**Critical path:** move previews out of the primary rail into a "view/preview" group or into the inspector, OR clearly separate "Author" vs "Inspect" as distinct rail zones with headers.

---

### 4.13 AI Generator (`ai-generator/`) and Publisher (`svrn-publish/`)

- **AI Generator** is large (~11k lines including services) and capability-gated (`VITE_AI_GENERATOR`, `requiresProvider`). When disabled it's filtered out of `TOOLS` — good isolation. When no provider is configured, it shows a "configure API key" state. **Assessment:** it's a separate product surface bolted into the same rail as core authoring; it should probably be **its own workspace/toolbar area or "Assist" group clearly separated**, not a peer of "Map" and "Sprite." Its modality list ("Full Game Package," "Spritesheet," "Cutscene"…) is impressive and, ironically, **more complete in its vocabulary than the hand-authoring tools**.
- **SVRN Publish** is currently a **local-download** target (per code comments, hub "does not exist yet"). Fine, but it should not read as "publish" until it publishes; label it honestly ("Export Bundle").

---

## 5. Cross-Cutting Themes

These themes recur across tools and are where the largest productivity gains lie.

### 5.1 The save model is unclear and lossy
- Every tool has its own Save; the shell dispatches `px:shell-save`; dirty state is tracked in at least three places (`ProjectStore`, per-tool `dirty`, `dirtyPaths` in app). There is **no `beforeunload` guard in the main app** (`app.jsx` has none; only `useProject.js`/AI generator use it, and `useProject` may not be the active path). Closing the tab can lose unsaved work silently.
- **Recommendation:** a single **document/dirty model** owned by the shell: one dirty set, one autosave policy (already partially present: `pixospritz_autosave`), one `beforeunload` guard, one visible "Saved/Unsaved" truth. Tools report edits; they don't each own save buttons. This is the *highest-trust* change after fixing map data loss.

### 5.2 Undo/redo is split-brain
- Shell `CommandBus` undo ≠ tool-local history undo. Map, sprite, tile, cutscene each have (or lack) their own history. Keyboard vs. button divergence (map).
- **Recommendation:** one undo contract. Either all tools push commands to the bus, or the bus delegates to an "active document" history that tools implement behind a standard interface (`beginStroke/commit/undo/redo`). Make `Ctrl+Z` always do what the user sees.

### 5.3 Duplication and fragmentation
- Two "Geometry Editor 3D" entries; two menu editor files; two `map-editor`s (`index.jsx` legacy colored-grid editor appears unused, but exists and could be reached); two inspector surfaces; two blank-project definitions; three status surfaces for validation.
- **Recommendation:** a **duplication audit + deletion pass** and a rule that exactly one tool owns each document type.

### 5.4 Empty/dead-end states are informational, not actionable
- "Tileset not loaded," "No map data," "Failed to parse map JSON" — text only. The map editor's "Tileset not loaded" is especially painful because *no tileset* means *nothing can be painted*.
- **Recommendation:** every blocking empty state needs a primary action (create/import/open) and, where possible, a one-click fix.

### 5.5 Discoverability is poor for the *intended path*
- The rail is 17+ undifferentiated icons; labels are terse ("Geo 3D," "Tile," "Tileset," "Objects," "Cells"); map sub-systems are hidden behind tabs inside the map tool; behaviors and script hooks are buried in an entity inspector.
- **Recommendation:** **task-oriented navigation** ("Build a room," "Make a character," "Wire a door," "Write logic," "Polish") instead of file-type navigation. Optionally a Getting Started checklist that reflects the north-star task.

### 5.6 Performance & scale
- The map editor deep-clones the entire document on every brush move; the app re-validates the whole package on every dirty change; each tool chunk is loaded lazily (good) but individual tools are 1.5k–3k-line monoliths that re-render heavily.
- **Recommendation:** stroke-level history; debounced validation; split monolithic tools into subcomponents with memoized canvases (the `MapCanvas` memo pattern is a good start — extend it).

### 5.7 Documentation vs. reality (trust)
- `EDITOR_GUIDE.md` describes sprite drawing tools, layer workflows, and shortcuts that **do not exist**. This is the fastest way to erode trust: a user follows the guide, presses `P`, and nothing happens.
- **Recommendation:** a **docs-as-tests** approach: every documented shortcut/feature should map to a command-registry entry or a test. Until then, prune the guide to reality.

### 5.8 Accessibility & interaction polish (good bones)
- ARIA is genuinely strong (tablists, live regions, focus management in modals/wizard, drawer scrim). Keep this.
- Gaps: map's custom keydown ignores `when` guards and focus context; **no focus-visible guarantee** on canvas-driven tools; pointer-only painting (no keyboard alternative for map painting); toast/validation duplicated across regions may cause screen-reader noise.

### 5.9 Visual design consistency
- There are **two design systems** (`src/design-system/` and `src/styles/design-system.css`) plus CSS variables and inline styles (`style={{ … }}` appears throughout the map editor). Emoji glyphs used as icons (`🎞️`, `🗺️`, `🧱`, `⚙` in `useAssetCatalog.js`, `sprite-editor`, `tileset-editor`, `UpdateTracker`) coexist with Lucide icons. This reads as a seam between "legacy React" and "new UI." Unifying on the UI kit and Lucide would make the product feel coherent.

---

## 6. Critical Path to Improvement (Prioritized)

Ordered by *impact on trust and enjoyment per unit of effort*. The first three are the "stop the bleeding" tier; the next tier makes the product pleasant; the last makes it distinct.

**Tier 0 — Trust (do first, this sprint)**
1. **Fix map attribute data loss** on paint (`paintCell/paintLine/eraseCell`).
2. **Add a `beforeunload` guard** and a single dirty/save truth in the shell.
3. **Unify undo:** map `Ctrl+Z` must undo map edits; one history per active document.
4. **Reconcile the sprite editor with reality** — either wire the existing pixel tools or stop advertising drawing; **update docs to match**.
5. **Delete duplicate registry entries / dead files** (geometry duplicate, unreachable `map-editor/index.jsx`, duplicate menu/`components` files) and add a one-tool-per-document rule.

**Tier 1 — Core loop polish (1–2 sprints)**
6. **Make the "build a room → connect it" loop first-class:** World Overview becomes the landing view and a launcher ("Add room," "Draw connection").
7. **Add the basic map painting vocabulary:** rectangle, line/box, flood fill, copy/paste, height paint.
8. **Actionable empty states** everywhere (create/import inline).
9. **Single persistent map workspace** (tool palette + systems list) instead of swapping the whole left panel per mode.
10. **Make every documented shortcut a real command**; migrate the map's keydown into the keymap with `when` guards; delete stray global listeners.

**Tier 2 — Productivity & delight (2–4 sprints)**
11. **Script Editor asset-aware completions** (flags, sprites, zones) and **flag find-references**; make script hooks from the map open the right script location.
12. **Unify the tileset/tile/geometry triad** into one "Tileset Studio" with layers you can drag/reorder, and "Preview in map."
13. **Cutscene: make the DSL the single source of truth**, with the timeline as a view (no parity gap, no round-trip loss).
14. **Task-oriented rail** + a Getting Started checklist aligned to the north-star task.
15. **Debounced validation and stroke-level history** for performance.

**Tier 3 — Differentiators (ongoing)**
16. **2D view becomes WYSIWYG** (render entity sprites, not just markers).
17. **VFX typed command editor** with presets as starting points.
18. **RPG DB schemas derived from engine data + reference validation.**
19. **Polish the 3D block editing experience** (this is the "wow" — make height painting and block stacking feel physical).
20. **Design-system consolidation** (one UI kit, one icon set).

---

## 7. Further Recommendations (With Justification)

**R1. Adopt a north-star task and a "first hour" script.**
*Why:* Every usability principle since the classic "user-centered design" literature converges on the idea that tools become learnable when they're built around concrete tasks. Your concrete task ("a small playable room with a door") exercises the entire stack — map, tileset, collision, sprite/NPC, script, portal/menu — and reveals every seam. Building the first-hour experience as a guided, *interactive* script (not a slide-deck wizard) will surface real defects, not hypothetical ones.

**R2. Treat documentation as an executable contract.**
*Why:* The sprite editor mismatch is not cosmetic; it tells users the product can do something it cannot. Generate the shortcut list from the command registry (already implemented in `ShortcutHelp`), and add tests that every documented feature resolves to a real command or component. Kill stale docs.

**R3. Make "undo" and "save" the two most trustworthy things in the editor.**
*Why:* In creative tools, the psychological contract is: *I can experiment safely, and my work won't disappear.* Broken undo and ambiguous save destroy the willingness to experiment, which is exactly where creativity comes from. These two features determine whether users *enjoy* the tool or merely tolerate it. Prioritize them above new tools.

**R4. Reduce surface area before adding surface area.**
*Why:* Twenty-plus rail entries plus nine map modes plus nested inspectors is too much for a new user to hold in working memory. Progressive disclosure (show the basics; reveal advanced on demand) and a **strict duplication diet** will make the existing power feel greater, because capability only reads as capability when users can find it.

**R5. Close every loop visually and instantly.**
*Why:* Editors feel productive when the feedback is immediate and truthful. Today, "Play" vs "Play Game," unclear dirty state, and a "preview" that shows blocks instead of art mean the user cannot trust what they see. A "live-ish" preview (or a clear "playing saved package" banner), an unambiguous save indicator, and a WYSIWYG 2D view will make the editor feel like it's *listening*.

**R6. Build the feedback loop in-editor, not in chat.**
*Why:* A user shouldn't need to discover `window.__PIXO_EDITOR__` or ask an agent to find out "is my project valid?" Surface the semantic validator's *meaning* (not just counts) with fix actions in the Problems dock, and make World Overview the place where the world's health is legible. This is already half-built; finish it.

**R7. Establish one interaction standard per concern (a small design spec).**
*Why:* Duplicated inspectors, two undo systems, two design systems, two keyword paths, and emoji-vs-Lucide icons all point to missing standards. Define: *one* selection model, *one* undo contract, *one* save/dirty model, *one* icon set, *one* empty-state pattern, *one* keyboard dispatcher. Small, written standards prevent the fragmentation from re-accreting as the codebase grows.

**R8. Measure what matters.**
*Why:* Add lightweight, local-only instrumentation for the north-star loop: time from "open package" to "first placed tile," frequency of "undo didn't work," save errors, and task abandonment at empty states. You cannot make software *enjoyable* without knowing where the friction is; source review tells you where it *can* be, usage tells you where it *is*.

**R9. Sell the 3D differentiator, don't bury it.**
*Why:* The isometric 3D block workflow is the standout capability versus a hundred 2D tile editors. Right now it's one mode tab and a "Geo 3D" label. Promote it: a first-landing visual that shows a blocky isometric room, a "block palette" that feels like physical building, and height painting that feels like sculpting. Differentiators deserve the front door.

**R10. De-risk the "Assist" surfaces.**
*Why:* The AI Generator and SVRN Publish are large, network- and provider-dependent surfaces that currently sit as peers to core authoring. Isolating them under an "Assist" workspace (not the primary rail), with honest labels ("Export Bundle" until a hub exists), keeps the core workflow trustworthy and prevents a failed network call from looking like a broken editor.

---

## 8. Appendix — Key Evidence Index

| Finding | Evidence (file / area) |
|---|---|
| Sprite pixel tools are dead code | `sprite-editor/tools/*.js` exported by `tools/index.js`, imported nowhere (grep returns none outside `tools/`) |
| Sprite editor is a frame slicer | `sprite-editor/index.jsx` — click cell → `setFramePosition`, `Slice Row`, `Auto-Fill 8 Dirs`; no drawing canvas |
| Guide describes nonexistent sprite tools | `docs/website/EDITOR_GUIDE.md` §Sprite Editor (P/B/E/F/I/L/R/O/S, copy/paste) |
| Map painting wipes attributes | `map-editor/UnifiedMapEditor.jsx` `paintCell` (~1203), `paintLine` (~1245), `eraseCell` (~1262) set attributes to `{}` |
| Map undo not on keyboard | `app.jsx` `shell.undo` → `toolCore.bus.undo`; map uses local `history`/`historyIndex` (~1342–1383) |
| Map bypasses keymap | `UnifiedMapEditor.jsx` ~518 `window.addEventListener('keydown', …)` for v/p/e/i |
| Many raw keydown listeners | grep `addEventListener('keydown'` → 25 hits incl. map, keyhooks, toolbars, scene test |
| No beforeunload guard in app | `app.jsx` — no `beforeunload`; only `useProject.js`, `ai-generator/index.jsx` |
| Duplicate geometry tool | `shell/toolRegistry.js` — `geometry-editor` and `geometry-editor-3d`, identical title/loader |
| Duplicate/legacy map editor | `map-editor/index.jsx` (colored-grid React editor) not registered; `map-editor/UnifiedMapEditor.jsx` is the real one |
| Duplicate menu editor files | `components/MenuEditor.jsx` vs `menu-editor/MenuEditor.jsx` (registry loads `menu-editor/MenuEditorTool.jsx`) |
| Wizard never auto-shows | `app.jsx` `showWizard` default `false`; `pixospritz_wizard_seen` written, never read |
| Two inspector surfaces | `EditorShell.jsx` right inspector vs `UnifiedMapEditor.jsx` internal `<aside>` |
| Validation duplicated | header pill + status bar + Problems dock (`EditorShell.jsx`) |
| Cutscene visual/text parity gap | `cutscene-tool/index.jsx` `EVENT_TYPES` (4) vs DSL commands (`ExtendedDSLCommands.js`, palette templates) |
| Map empty states not actionable | `UnifiedMapEditor.jsx` "No map data" / "Tileset not loaded" blocks |
| Duplicated design systems | `src/design-system/` and `src/styles/design-system.css`; inline styles throughout the map editor; emoji icons alongside Lucide icons |
| Strong shell a11y / command architecture | `EditorShell.jsx`, `shell/commands/{keymap,commands,ShortcutHelp}` |

---

*Document prepared as a consultant's assessment. All recommendations are grounded in the current source; nothing requires engine changes to begin, though Tier 2–3 items benefit from engine metadata (action registry, data schemas) to reach full quality.*
