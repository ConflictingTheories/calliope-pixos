# PixoSpritz Editor — Usability & Productivity Audit

**Prepared as:** Independent UX/AX consultant review of the PixoSpritz visual editor
**Scope:** Editor only (`packages/editor`) — all tools, shell, navigation, and shared infrastructure
**Method:** Source-level walkthrough of the shell, tool registry, every registered tool, and shared systems; cross-checked against the shipped editor documentation (`docs/website/EDITOR_GUIDE.md`) to separate *what is documented* from *what is implemented*.
**Date:** December 4, 2026

---

## 0. How to read this document

This audit is organized to be acted on, not just read:

1. **[Executive summary](#1-executive-summary)** — the verdict and the five things that matter most.
2. **[Method & evaluation framework](#2-method--evaluation-framework)** — the fundamentals I graded against, so you can challenge my criteria as well as my conclusions.
3. **[Systemic findings](#3-systemic-findings-editor-wide)** — problems that recur across every tool (the "clunk" that is really one problem repeated).
4. **[Tool-by-tool assessment](#4-tool-by-tool-assessment)** — strengths, weaknesses, and a per-tool critical path for each tool in the editor.
5. **[The critical path](#5-the-critical-path-ranked-roadmap)** — one ranked, dependency-aware improvement roadmap rather than a hundred scattered ideas.
6. **[Further recommendations](#6-further-recommendations-beyond-the-critical-path)** — the "good to great" layer, with justification.
7. **[Appendices](#appendix-a-scorecard-summary)** — scorecard, documentation-vs-reality delta, and evidence index.

A recurring shorthand: every finding carries a tag like **`S-3`** (systemic) or **`MAP-2`** (map-editor) so you can trace it into the roadmap.

---

## 1. Executive summary

PixoSpritz is an unusually **capable** editor with an unusually **unfinished** user experience. The engineering underneath — a unified command/keymap registry, a spec-driven asset catalog with live cross-linkage, per-tool crash containment, a genuinely impressive set of specialist tools (map, tileset, cutscene, VFX) — is stronger than most indie game editors I see. The problems are not "this is hard to build." They are the classic signature of *feature accrual outrunning experience design*: good subsystems that were each built in isolation and never reconciled into a single mental model.

**The three headline conclusions:**

1. **The editor repeatedly asks the user to do machine work.** Paths must be typed into text inputs that sit next to the exact dropdown that should have replaced them (`scripts/${hook}.pxs` placeholders, manual `sprites/<type>.json` paths). IDs are hand-typed instead of generated and cross-referenced. The user is acting as a linker, where the software should be.

2. **"Undo" is a lie the user cannot verify.** There are at least three *separate, inconsistent* undo systems in the editor: a shell-level `CommandBus` (surfaced as global `Ctrl+Z`), a per-tool `history` array in the Map Editor bound only to its own buttons, and a `CommandHistory` inside the Tile Editor. For most tools the global `Ctrl+Z` is wired to an empty or unaware undo stack, so **the documented "Undo works everywhere" contract is false.** This single flaw is the most trust-eroding issue in the product.

3. **The documentation and the product have drifted apart badly.** 

None of these are deep architectural problems. They are **coherence problems**, and they are fixable in weeks, not quarters. The tools themselves are good. The experience of moving *between* them, and of *trusting* them, is not yet.

**The single most valuable investment** (detailed in §5) is to **unify undo, save, and selection onto one spine** across every tool, and to make the editor **do its own linking** (generate IDs, resolve paths, "create-and-open" missing assets in one gesture). Those two changes remove the majority of the tedium the audit found.

**Scorecard at a glance** (detail in [Appendix A](#appendix-a-scorecard-summary)):

| Dimension | Grade | One-line read |
|---|:--:|---|
| Conceptual model & information architecture | **C+** | Solid shell idea, undermined by naming chaos and two parallel "editing" paradigms. |
| Discoverability & learnability | **C** | Rich UI, thin teaching; onboarding is a 4-slide brochure. |
| Efficiency & power-user flow | **B−** | Command palette + keymap exist and are good; coverage is inconsistent. |
| Trust & safety (undo/save/dirty) | **D+** | Three undo systems; no exit guard; documented shortcuts that don't exist. |
| Visual & interaction polish | **B** | Genuinely pleasant in places; inconsistent across tools. |
| Accessibility | **B−** | Strong ARIA in shell/catalog; weak in custom canvases. |
| Reliability / crash containment | **B+** | Error boundaries and lazy loading done well. |
| Extensibility & agent-friendliness | **A−** | Best-in-class `__PIXO_EDITOR__` bridge and data-attributes. |

**Overall: B− capability, C− experience.** The gap between those two letters is the entire opportunity.

Two honest caveats: (1) This is a **source-level review**, so grades reflect the code and docs as written — I did not run every tool against a live build, and where I flag runtime feel (e.g., map performance) it is a reasoned prediction, not a measured result. (2) Line references point at the current checkout and may drift; they are there to make each claim *checkable*, not to be permanent anchors.

---

## 2. Method & evaluation framework

To avoid the "I just don't like the color" trap, findings were graded against a small set of fundamentals distilled from games-editor craft (Unity/Unreal/Godot/Tiled/Aseprite/Blender) and general productivity-software principles. A finding only becomes a recommendation if it moves one of these levers.

| # | Fundamental | What it means in practice | Why it drives creativity & productivity |
|---|---|---|---|
| **F1** | **One mental model** | The same concept is named, placed, and behaved the same way everywhere. | Reduces cognitive load; users transfer skill from tool to tool instead of relearning. |
| **F2** | **The tool does the linking** | The software resolves references, generates names, and offers to create missing things in one gesture. | Every avoided keystroke of *bookkeeping* is a keystroke returned to *design*. |
| **F3** | **Reversible by default** | Anything the user can do, they can undo — predictably and visibly. | Safety is a precondition for creative risk-taking. Fearful users build boring games. |
| **F4** | **Direct manipulation** | Manipulate the thing itself (drag, click, drop) rather than describing it in a form. | Closes the loop between intent and result; the fastest path to "flow." |
| **F5** | **Progressive disclosure** | Simple things simple; depth available but not in the way. | Beginners aren't drowned; experts aren't slowed. |
| **F6** | **Feedback & recovery** | Every action acknowledges itself; every error explains and offers a fix. | Reduces anxiety and support burden; turns dead-ends into next steps. |
| **F7** | **Keyboard-first, pointer-parity** | Every action reachable by keyboard and command palette, with discoverable shortcuts. | Power users 3–10× their throughput; accessibility for free. |
| **F8** | **Consistency of feel** | Same gestures, same save model, same empty/loading/error states. | Trust is built from predictability. |

The codebase already demonstrates *awareness* of several of these (the command registry, the data-attribute/`__PIXO_EDITOR__` DX layer, the per-tool error boundary). The audit's recurring theme is **awareness without uniform application.**

---

## 3. Systemic findings (editor-wide)

These are the highest-leverage findings because each one is felt in *many* tools. Fixing a systemic issue amortizes across the product.

### S-1. Two parallel editing paradigms that don't reconcile — **severity: high**
The codebase contains two generations of tool implementation:

- The **"migrated" core** — `ScriptEditorTool`, `ImagePreviewTool`, `SpriteEditorTool`, `TileEditorTool` — which route through a `ProjectStore` + `CommandBus` + document registry, get shell undo/redo, dirty-state tracking, and shell-save events.
- The **"direct" tools** — `UnifiedMapEditor`, `TilesetEditor`, `CutsceneTool`, `MenuEditor`, `RPGDatabaseEditor`, `VFXSkillEditor` — which manage their own `useState` + local `history` arrays and talk to the ZIP directly.

The user feels this as **inconsistency**: some tools' changes show a dirty dot, others don't; `Ctrl+Z` works in some tools and is silently inert in others; the save pill sometimes counts a tool's edits and sometimes doesn't. This is *the* structural cause of the "undocumented rules you must learn" feeling.

> **Evidence:** `shell/toolRegistry.js:59–195` registers both; `app.jsx:1129–1173` routes only script/image (and sprite/tile) through `migrateTool.jsx`; `UnifiedMapEditor.jsx:1342–1383` implements a private `pushHistory/undo/redo`.

### S-2. Three competing undo systems, none authoritative — **severity: critical**
- Shell `CommandBus` (`app.jsx:504–563`) registers `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`.
- Map Editor has its own `history`/`historyIndex` with `undo()`/`redo()` bound only to the on-screen ↶/↷ buttons (`UnifiedMapEditor.jsx:1371–1383, 2180+`).
- Tile Editor has `CommandHistory` (`tile-editor/index.jsx:22`) with undo-precedence logic (`undo-precedence.js`).

`Ctrl+Z` is handled by the shell keymap, but the Map Editor also installs a **second, separate `window` keydown listener** (`UnifiedMapEditor.jsx:517–564`) for V/P/E/I and mouseup — it does *not* register with the central `keymap`, so the documented "one dispatcher" property is already violated, and map undo is not reachable by keyboard at all. **Net result: the most-edited surface in the editor (the map) cannot be undone with `Ctrl+Z`.**

> This is the apex finding. It is also the easiest to fix for outsized trust gains (see §5, Phase 1).

### S-3. The user is the reference-resolver — **severity: high**
Across tools, references are typed as free-text paths next to a dropdown that already contains the valid options:
- Map "Script Hooks" render an `Input` with placeholder `scripts/${hook}.pxs` *and* a separate "Pick…" `<select>` and an "open" button, but the text is authoritative (`UnifiedMapEditor.jsx:1612–1653`).
- Sprite/Object "Type" and map Tileset/Mode/BGM all offer `select if discovered, else raw text input` fallbacks (`UnifiedMapEditor.jsx:1691–1706, 2730–2800`).
- Cell "Event / Script" is a datalist text field (`UnifiedMapEditor.jsx:2034+`).

The result is typos that only surface at play time, brittle paths, and a user who is doing the software's bookkeeping (F2 violation). The exact dropdowns to replace these inputs already exist in the same components.

### S-4. No exit guard; dirty work can vanish — **severity: high**
With the exception of the AI Generator and an un-migrated `useProject` hook (`shared/hooks/useProject.js:177`), the app has **no `beforeunload` handler** tied to `dirtyPaths`. A user who has edits in a tool that isn't autosaved and closes/refreshes the tab loses work with no warning. The save affordances that *do* exist (status pill, tab dirty dots) are good, but they don't stand between the user and data loss. This directly violates F3/F6 and is a support-ticket generator.

> **Evidence:** `grep beforeunload src` → only `ai-generator` and `useProject`. The main `app.jsx` never installs one.

### S-5. Naming and information architecture are ad hoc — **severity: medium**
- The left rail label, tool title, and internal id disagree. A tool called **"Sprite"** in the rail is titled **"Sprite Editor"** in the registry; **"Geo 3D"** and **"Geometry Editor 3D"**; **"Tileset"** → **"3D Block & Tileset Studio"**; **"Tile"** → **"Tile Editor"**. The Map Editor's mode labels mix metaphors: **"Cells"**, **"Logic"**, **"Sky & Mode"** in tabs vs. **"attributes"**, **"triggers"**, **"skybox"** internally and in the docs.
- The **rail exposes 15+ tools flat** in four groups, but several are conceptually *views of the same document* (Map vs Tile vs Tileset vs Geometry are four editors over an intimately coupled data model). A new user cannot tell which of "Tile" and "Tileset" and "Geo 3D" they need.

This violates F1 and F5: the surface is wide, the hierarchy is shallow, and the vocabulary is unstable.

### S-6. Documentation is out of sync with the product — **severity: high (for trust)**
The published Editor Guide describes capabilities that do not exist or differ materially (see [Appendix B](#appendix-b-documentation-vs-reality-delta)):
- A full **pixel drawing** Sprite Editor with nine tools and shortcuts — actually a **frame/slicer** for existing sheets. The real pixel tools are dead code. The Frame Slicer is integral for configuring spritesheets, but edits require extensive management and rework both outside and inside of platform.
- A **cutscene timeline** with tracks and a draggable playhead — actually a **visual/text** editor (no tracks/playhead). The DSL language for scripting scenes is a genuine strength and should be retained, but a more user friendly experience for visual interaction is more aligned with users migrating.
- Global undo as if uniform (it isn't — S-2).
- Shortcuts that assume a browser environment (`Ctrl+S`, `F11`) on a product also shipped as an **Electron desktop player**, and several listed shortcuts (e.g., map `G`/`L` toggles, `1-9` mode keys) are partially wired or not wired.

Broken promises are worse than missing features; they teach users not to trust the guide.

### S-7. Failure modes are dead-ends, not recoveries — **severity: medium**
Empty states are often *informative but not actionable*. Example: when a map's tileset can't be loaded, the Map Editor shows a rich explanation ("check that `tilesets/<name>/tileset.json` exists…") but offers **no button** to open that file, create it, or re-point the map (`UnifiedMapEditor.jsx:1581–1596`). Similarly "No map data" instructs the user to "open `cells.json` sidecar" without a control to do so. This violates F6: the editor correctly diagnoses the problem and then leaves the user to solve it by hand.

### S-8. Keyboard handling is fragmented (and conflict-prone) — **severity: medium**
The `keymap` (`shell/commands/keymap.js`) is a *good* design (one dispatcher, priority, input-guard), but multiple tools bypass it with their own `window`/`document` `keydown` listeners: Map Editor (`517`), SceneTest (`71`), FirstTimeWizard (`71`), plus shared hooks (`useKeyboardShortcuts`, `useClipboard`, `EditorToolbar`). Because these run alongside the central dispatcher, a key can double-fire or be swallowed depending on focus and listener order (F7/F1). The map's `V/P/E/I` tool keys work, but they don't appear in the Shortcut Help dialog because they were never registered there.

### S-9. Save semantics are uneven and sometimes surprising — **severity: medium**
- Autosave is opt-in, 30s, and (per `app.jsx:248–256`) `localStorage`-persisted — good intent.
- But autosave dispatches `px:shell-save`, and **only tools that listen for it actually save.** The Map Editor listens and will save on autosave; the shell "Save" button calls `onSave` whose behavior depends on the active tool. Some tools write on `Ctrl+S` *only if focused/dirty*; some tools' edits don't mark `dirty` at all (e.g., several map sub-panels call `setDirty(true)` while others call only `pushHistory`).
- The status bar can therefore say "All changes saved" while a tool holds unsaved local state. F8 violation with data-loss potential.

### S-10. Performance choices are smart but unevenly applied — **severity: low/medium**
The shell does lazy tool loading (`toolRegistry.js`), chunk splitting, memoized canvas (`MapCanvas.jsx`), and `ResizablePanel` for docks — all good. But the Map Editor's rendering loop rebuilds buffers each frame from `cells`, and 3D editing (heights, lights) is visually shallow (flat markers, 16-light cap). This is acceptable for MVP but will feel sluggish on the large maps the docs encourage (up to 100×100).

---

## 4. Tool-by-tool assessment

Each tool below uses the same template: **Purpose (as built) · Strengths · Weaknesses · Critical path.** "Critical path" means the smallest set of changes that moves the tool from its current grade to the next letter — ordered by dependency.

### 4.1 Shell, Navigation & Asset Catalog
**Purpose (as built):** The canonical workspace around every tool: left icon rail → asset catalog → center tabbed tool stage → right inspector → bottom console/problems dock → status bar. (`EditorShell.jsx`, `IconRail.jsx`, `AssetCatalog.jsx`)

**Strengths**
- **The shell concept is genuinely strong.** Rail → assets → stage → inspector → dock is a mature, familiar geometry (Godot/VS Code lineage). The responsive drawer behavior for narrow viewports is thoughtfully done (`EditorShell.jsx:94–176`).
- **The Asset Catalog is the best single piece of UX in the product.** Live thumbnails, search across name/path/managed files, All/Modified/Issues filters, validation badges per row, "Managed files" grouping for sidecars, and — crucially — **live `→ uses` and `↳ used by` cross-links** (`AssetCatalog.jsx:488–522`). This is the kind of graph-aware navigation that makes big projects tractable, and it's ahead of most competitors.
- **Accessibility is real, not decorative:** `role="tablist"`, `aria-selected`, arrow-key tab navigation, `aria-live` status, `aria-controls` wiring throughout (`EditorShell.jsx:211–231, 590–634`).
- **Command palette + generated shortcut help** (`shell/commands/*`) are the right foundation for keyboard-first flow (F7).
- **Per-tool ErrorBoundary** means one bad asset can't white-screen the app (`app.jsx:3786–3791`).

**Weaknesses**
- **Naming chaos** (S-5): rail labels ≠ titles ≠ docs. "Sprite" vs "Sprite Editor"; "Scene" vs "Cutscene Tool".
- **Wide, flat rail** of 15+ tools with four conceptual views (Map/Tile/Tileset/Geometry) over one data model — beginners can't form a mental map (F1/F5).
- **The right inspector is asset-scoped, not selection-scoped for most tools.** Selecting a sprite in the map shows *map-tool-local* inspector content, while the shell inspector shows *asset* metadata → two "inspectors" with different meanings (F1).
- **The header is crowded** with ~12 actions (Open, Commands, Shortcuts, Play, Play Game, Guide, Export, Save, Console, More, validation pill, status pill). Several are duplicated inside the "More" overflow (`EditorShell.jsx:272–501`). This is decision fatigue at the top of every screen.
- **The first-run wizard is a 4-slide brochure** that explains nothing tool-specific and isn't even triggered on first launch (`showWizard` defaults to `false`; `app.jsx:272`). "Guide" reopens the same brochure.

**Critical path**
1. **Reconcile names** into one vocabulary (rail = title = docs), and **group the four tile/map editors** under a single "Level" entry with an in-tool sub-switcher (the `TilesetSiblingSwitcher` component already exists — generalize it).
2. **Declutter the header** into primary (Open, Play, Save) + a single "⌘ Actions" menu; remove duplicated overflow items.
3. **Make the shell inspector selection-aware** (it should reflect the current tool's selection, not only the asset), and remove tools' need for a second, private inspector.
4. Turn the wizard into **first-run, contextual, task-based onboarding** (see §6, R-1).

---

### 4.2 Map Editor — `UnifiedMapEditor.jsx` (2,950 lines)
**Purpose (as built):** The flagship tool. WebGL 2D/3D tile painting across nine modes (Tiles, Sprites, Objects, Animated, Lights, Portals, Cells, Logic, Sky & Mode), with direct entity picking, contextual inspector, portals, and live test.

**Strengths**
- **Ambitious and mostly coherent 9-mode model** (`MapModeTabs.jsx`): each mode has a count badge, tooltip hint, number-key shortcut, and a left-dock panel + right inspector. This is the right *shape* for a complex map tool (F5).
- **Direct preview picking is excellent in concept:** Alt/select-click picks any entity or cell and jumps you into the right mode (`UnifiedMapEditor.jsx:944–977, 1012–1122`). "Click the thing to edit the thing" is exactly right (F4).
- **Portals are first-class and cross-map aware:** destination map + destination portal dropdowns populated by scanning *every* map's portals, with "open target map" affordances (`1561–1567, 1736–1791`). This is real graph-level design support.
- **Connection chips in list rows** ("→ village:spawn", "⚙ wander", "⚡ onEnter: foo.pxs") make wiring legible at a glance (`1890–1956`).
- **State machines for edit modes** (`mapEditorMachines.js`) and a memoized canvas (`MapCanvas.jsx`) show mature engineering discipline.
- **Honest dirty/save state** locally (`dirty` → "Save map •", status bar "Unsaved changes").

**Weaknesses**
- **Undo is not on `Ctrl+Z`** (S-2). The ↶/↷ buttons exist but the documented shortcut silently fails here. This alone undermines the whole tool's safety (F3).
- **Script hooks & cell events are typed paths** next to dropdowns that could supply them (S-3). Placeholder text (`scripts/${hook}.pxs`) invites typos that surface only at runtime.
- **Dead-end empty states** (S-7): "Tileset not loaded" and "No map data" diagnose but don't let you fix from there.
- **Height editing is thin:** the toolbar has Z steppers and a number, but there's no brush height *painting* with visual feedback, no terrain/ramp helpers — a core 3D-map task handled by numeric input (F4 gap).
- **The single-file size (2,950 lines) and four in-house reimplementations of "list package entries"** (`readZipTextSafe`, the discovery effect, app-level discovery) signal duplicated logic that will drift.
- **Inspector overload for entities:** Behaviors + 4 script hooks + position + facing + portal fields stacked in one column (`1656–1887`) with no progressive disclosure — overwhelming for a simple NPC.

**Critical path**
1. **Wire map undo/redo into the shell `CommandBus`** and route the tool key handler through `keymap` (kills S-2/S-8 for the most-used tool).
2. **Replace every free-text reference** with an asset picker that can **"create new →"** inline (S-3, F2).
3. **Make empty states actionable** ("Open tileset.json", "Create tileset", "Re-point map") (§S-7).
4. **Consolidate document settings** (Cells/Logic/Sky) into one "Map Settings" panel; keep the tab strip for *spatial* modes.
5. **Add height/terrain painting** with a brush and visual Z preview.

---

### 4.3 Sprite Editor — `sprite-editor/index.jsx` (1,453 lines)
**Purpose (as built):** A **spritesheet-frame slicer and animation configurator** — define per-direction frame rectangles on an existing sheet, slice rows, auto-fill 8 directions, define animations/states — with pan/zoom, onion-skinning, and a live preview.

**Strengths**
- **Slicing workflow is fast and clever:** "Slice Row" and "Auto-Fill 8 Dirs" turn a standard 8-direction sheet into a full directional frame table in two clicks (`541–576`). This is a genuine productivity win.
- **Onion-skinning in the preview rail** and **per-direction draw-offset anchoring** are thoughtful, artist-minded touches (`348–390`).
- **Frame-out-of-range warnings** and sheet-bounds clamping (`711–726`) prevent silent corruption.
- **Clean pan/zoom/cell-pick** with `ResizeObserver` fit and pointer capture (`432–547`).
- **Animations are first-class** (frame order, FPS, loop) and visually previewable.

**Weaknesses**
- **It is not the documented editor.** The guide promises Pencil/Brush/Eraser/Fill/Eyedropper/Line/Rect/Ellipse/Selection with P/B/E/F/I/L/R/O/S — none of which are wired. The entire `tools/` directory (~10 tool files, `index.js` with a `TOOL_REGISTRY` and `createTool()`) is **unreferenced dead code**. A user who opens this to *draw a sprite from scratch* is blocked (S-6; F1).
- **No new-sprite creation inside the editor itself** — you must have a sheet image already; "New Sprite" in docs maps to nothing here.
- **No pixel-level editing, palette management UI integration, or frame-onion editing of the sheet** — `PaletteManager.jsx` and `CanvasSizeDialog.jsx` exist but are not mounted in this view (verify they aren't orphaned like the tools).
- **Animation frame-order editing is a comma-separated text field** (`frames: "0, 1, 2"`, `865–880`) — the exact kind of parsing burden the rest of the tool tries to avoid (F2/F4).

**Critical path**
1. **Decide the product truth and make docs/marketing match it** — either (a) ship the pixel editor by wiring the existing `tools/` suite and a drawing canvas, or (b) reposition this as "Sprite Sheet & Animation Editor" and stand up a separate pixel-art surface. *I recommend (a), first, as a two-tab editor: "Draw" + "Animate".* The tool files already implement the hard parts.
2. **Replace frame-order text with a drag-reorderable frame list** (duplicate the frame-strip pattern used in Frames tab).
3. **Mount the palette/canvas-size dialogs** and give the drawing canvas a real undo stack.

---

### 4.4 Tileset Editor — `tileset-editor/TilesetEditor.jsx` (1,382 lines)
**Purpose (as built):** Map texture names → atlas cells. Tabs: Sheet (atlas canvas + zoom + validation strip), Textures (searchable mapping list), Setup (identity, source, metrics, image picker), Issues (inline diagnostics).

**Strengths**
- **The header comment reads like a senior designer wrote it**, and the implementation honors it: real image loading (no guessed 512×512), pixel-snapped grid, click-to-assign, **drag-rectangle multi-cell paint**, and an **Issues tab** for out-of-bounds/duplicate/non-integer mappings (`1–31, 181–208`).
- **Tabbed layout explicitly prevents burial under scroll** — a direct, thought-through response to a real pain (F5).
- **Inline diagnostics + issue count badge** on the tab is exactly the "fix it where you see it" pattern (F6).
- **`TilesetSiblingSwitcher`** lets you hop between `tileset.json`/`tiles.json`/`geometry.json` without hunting in the catalog — excellent cross-document flow.

**Weaknesses**
- **"3D Block & Tileset Studio" over-promises.** Despite the name and its 3D geometry imports, the primary workflow is 2D atlas mapping; true 3D block authoring is thin. The name sets an expectation the tool doesn't fully meet (S-5/S-6).
- **Conceptual overlap with Tile Editor and Geometry Editor 3D** is unresolved to the user. Three tools, one mental object ("a tile"), no visible relationship (F1).
- **Discoverability of the drag-paint and "Place" workflows** relies on tooltips; there's no onboarding affordance.

**Critical path**
1. **Relabel and cross-link** the tile family so the relationship is obvious (Tileset = atlas cells → Tile = composed layers → Geometry = 3D block shapes). A shared sub-toolbar (already hinted by `TilesetSiblingSwitcher`) is the vehicle.
2. **Add a lightweight in-tool guide strip** for the drag-rectangle and Place workflows the first time the tool opens.
3. **Push issue fixes inline** (click an issue → jump to the offending cell in the Sheet tab).

---

### 4.5 Tile Editor — `tile-editor/index.jsx` (1,572 lines) & Geometry Editor 3D — `geometry-editor/GeometryEditor3D.jsx` (804 lines)
**Purpose (as built):** Tile Editor composes named tiles from layered geometry+texture+Z triplets (`"N_WALL": ["WALL_T","WALL",2, ...]`) with an isometric textured preview. Geometry Editor edits the 3D block meshes those tiles reference.

**Strengths**
- **The layer-composition model is powerful** and lets one tileset express flat floors, walls, and multi-layer structures, with a real isometric, atlas-textured preview (`index.jsx:30–45`).
- **Tile Editor already solved undo correctly (locally):** it uses `CommandHistory` and an **undo-precedence** module so tile undo wins over shell undo when focused (`22–23, undo-precedence.js`). This is the *pattern the rest of the app should copy* (see §5).
- **Direct-manipulation Z offsets and layer list** with a live 3D-ish preview is the right editing metaphor (F4).

**Weaknesses**
- **Triplets-in-`tiles.json` is a power-user data model** exposed raw-ish in UI; a beginner has no on-ramp.
- **Duplicate registry entries:** `toolRegistry.js` declares **both `geometry-editor` and `geometry-editor-3d`** with identical titles and matchers (`133–152`). Harmless now (first-match), but confusing and a latent bug (S-5).
- **Terminology collision with Tileset Editor** (above) makes "which tool do I open?" genuinely ambiguous.

**Critical path**
1. **Remove the duplicate registry entry** and settle on one Geometry tool id.
2. **Unify the tile family** into a single navigable surface (atlas → tile → geometry) as above.
3. **Add a starter gallery** of common tile recipes (floor, wall corner, ramp) that users can clone — collapses the triplet-learning curve.

---

### 4.6 Script Editor — `script-editor/index.jsx` + `pixoscript-lint.js` + `ConsolePanel.jsx`
**Purpose (as built):** Monaco-based PixoScript/PXSL/SpritzCut editor with custom language registration, **live linting diagnostics surfaced as markers and a badge** (not just at play time), shell-save integration, and a developer console panel.

**Strengths**
- **This is the most "finished" tool in the suite.** Custom language registration for three DSLs, live `lintPixoScript` → Monaco markers with a diagnostics pill (`28–30, 69+`), empty-document handling that won't save placeholder text (`56–61`), and `Ctrl+Space` completion.
- **Correct save semantics:** the editor only answers the shell-save event when `tabId` matches its own (`193–216`) — a precise, safe convention other tools should adopt.
- **Console panel is functional** (auto-scroll with user-scroll detection, `readOnly` mode in the shell dock) (`ConsolePanel.jsx:57–92`).

**Weaknesses**
- **No "run this script" / attach-to-context affordance** from within the editor — you write a trigger, but you can't test it against a sprite or map cell without leaving.
- **The lint is a house linter, not a full language server** — good start, but completion/definition/hover coverage is limited (F7 ceiling for power users).
- **No cross-file symbol navigation** or "find references" despite the asset graph knowing the relationships.

**Critical path**
1. **Add "Run in Console" and "Attach to selected map entity →"** hooks leveraging the shell's selection context.
2. **Wire lint codes to one-click fixes** where safe.
3. Adopt the **`tabId`-scoped save convention** as the app-wide standard (it's already correct here).

---

### 4.7 Cutscene Tool — `cutscene-tool/index.jsx` (1,764) + `CutscenePlayer.jsx` (1,467) + `ExtendedDSLCommands.js`
**Purpose (as built):** Author SpritzCut DSL sequences via a **Visual** or **Text** (Monaco, custom-language) mode, with a live `CutscenePlayer` preview and quick-insert command palette (`@backdrop`, `@char`, `@do playBgm`, transitions, actions).

**Strengths**
- **Dual-mode authoring (visual + code) over one document** is exactly right for a scripting-heavy feature, and both modes are substantial (`1003` for editorMode).
- **A live, close-to-truth player** (1,467 lines) rather than a stub preview — you see what you'll get.
- **Template quick-inserts and a DSL command palette** lower the syntax barrier (`1642–1650, 812–817`).
- **Comment events survive round-trip** through parse→serialize (`52–58`) — a small but telling respect for author intent.

**Weaknesses**
- **The docs describe a timeline with tracks/playhead/scrubbing** (EDITOR_GUIDE §Cutscene) that this tool does **not** have — it's a visual list + text editor (S-6). For cutscene work specifically, a timeline is the industry-standard mental model, and its absence is felt.
- **Event properties (speaker, portrait, camera easing, transition direction)** exist in the DOM parser but the visual surface exposes only four event types (`EVENT_TYPES`, `33–38`) — the visual mode is a subset of what the DSL can express, so users must drop to text for depth (F5 inversion: simple surface can't reach depth).
- **Two large components (3,200+ lines) share the DSL grammar logic** with the engine — a drift risk.

**Critical path**
1. **Build the missing timeline** (tracks + playhead + scrub) as the primary visual mode, with the current list/text as "Advanced." This closes the largest doc-vs-reality gap for a high-value feature.
2. **Expose every DSL event type in the visual editor** (camera, transition, load-zone) so visual mode is complete, not a subset.

---

### 4.8 Menu Editor — `menu-editor/MenuEditor.jsx`
**Purpose (as built):** Edit whole menus documents (`{ menus: { [id]: { title, items:[{id,label,action}] } } }`) with a menu rail, structured item editor, and a **live, keyboard-navigable preview**; migrates legacy shapes on load.

**Strengths**
- **Close-to-truth live preview** with real selection state and arrow-key navigation (`__tests__/MenuEditor.test.jsx` asserts this) — the preview *behaves* like the shipped menu.
- **Robust normalization** of several legacy document shapes on load (`normalizeMenusDocument`) — reduces "invalid file" dead-ends.
- **Sensible tab split** (Items / Menu settings) for small screens.

**Weaknesses**
- **Actions are free-text strings** (`action: 'new_game'`) with no picker of the engine's known actions — the same S-3 reference-by-typing problem.
- **Rewiring on `onSave` depends on the active tool** and interacts with the dual-undo issue (menu edits aren't on the shell bus).

**Critical path**
1. **Action picker** backed by the engine's action registry (S-3).
2. Migrate menu save/undo onto the shell spine (§5).

---

### 4.9 VFX & Skill Timeline — `vfx-skill-editor/VFXSkillEditor.jsx` (713) · RPG Database — `rpg-database/RPGDatabaseEditor.jsx` (323) · Mode / Shader / Network / Skybox / Portal / Behavior / Light editors (`components/*`)
**Purpose (as built):** A vertical of genre-specific authoring tools: VFX timelines built from `@camera/@sprite/@vfx/@hitstop/@damage` tracks with presets; tabular RPG data (classes/skills/items); plus modal editors for modes, shaders, networking, skybox, portals, behaviors, and lights opened from the command palette / "More" menu.

**Strengths**
- **VFX editor is a genuinely nice timeline** with playhead, playback loop, live canvas rendering, and tasteful presets ("Crimson Flame", "Ice Nova") (`1–35, 350–390`). It proves the team *can* build a great timeline — which makes its absence in Cutscene more glaring.
- **RPG DB uses schema-driven default rows** (`TABLE_SCHEMAS`) so "New row" always produces a valid record (F2).
- **Breadth:** genre tools (tactics/Disgaea-like) are rare and valuable differentiation.

**Weaknesses**
- **These tools are opened as modals/dispatched commands, not documents**, so they don't participate in tabs, dirty dots, the save pill, or shell undo — an IA inconsistency (S-1/S-9).
- **Several are shallow** (323-line RPG DB with no validation/relationship pickers; shader/network editors are config forms).
- **Discoverability:** many live only in the command palette/"More," invisible to pointer users.

**Critical path**
1. **Promote the important ones to first-class tabbed documents** (VFX, RPG DB, Mode) so they share save/undo/dirty semantics.
2. **Add relationship pickers** in RPG DB (skills → items, classes → skills) using the asset graph already available.
3. **Expose secondary editors** (shader, network) via visible menu entries, not only the palette.

---

### 4.10 World Overview — `components/ProjectOverview.jsx`
**Purpose (as built):** A landing/dashboard view of the package: manifest settings, world graph linkages (maps ↔ portals), entity behaviors, and asset health via `validateSemantics`.

**Strengths**
- **Gives the product a "home."** A package-level graph view is exactly what large projects need, and it leverages the semantic validator.
- **Landing here on package open** (via `usePackageLoadOrientation`) is a good orientation ritual.

**Weaknesses**
- **Read-mostly:** it visualizes linkages but offers limited one-click navigation/fix. It's a report, not a cockpit.
- **Lacks the "first hour" guidance** a new creator needs (what to do next), duplicating rather than replacing the onboarding need.

**Critical path**
1. **Make it actionable** (click a broken link → jump to the map/portal to fix it).
2. Use it as the **home base for task-oriented onboarding** (§6, R-1).

---

### 4.11 Image / Audio / Model Previews — `image-preview`, `audio-preview`, `model-preview`
**Purpose (as built):** Viewers for package binary assets, opened as `kind: 'preview'` tabs with blob URLs (no base64 leaks) and revocation on close.

**Strengths**
- **Correct memory hygiene:** `createPreviewUrl`/`revokePreviewUrl` with cleanup on tab close/unmount (`app.jsx:130–138, 1175–1186`) — a detail most editors get wrong.
- **Model preview resolves MTL/textures** from the package automatically (docs claim and code supports discovery).
- **Shift-wheel zoom** in the image preview avoids hijacking normal scroll (`image-preview/index.jsx:63–65`).

**Weaknesses**
- **Previews are view-only** — you can't crop an image, trim/loop an audio clip, or re-export a model. For a "workbench" they're endpoints, not steps.
- **Audio preview lacks waveform/waveform-based clip selection** (metadata only), which limits game-audio work.

**Critical path**
1. **Add minimal authoring:** image crop/resize → save, audio trim/loop-point → save, and "use as sprite sheet" hand-off to the Sprite Editor.

---

### 4.12 AI Generator — `ai-generator/*` (~11k lines)
**Purpose (as built):** Optional, provider-gated generation of images/audio/text and full game packages, isolated from the build via `VITE_AI_GENERATOR`, routed through the shared validator and host `writeFile`.

**Strengths**
- **Disciplined isolation** — build flag, capability gate, and "no direct project writes" (`toolRegistry.js:35–57, 188–194`). It won't break offline/air-gapped builds and won't corrupt the project.
- **Modality breadth** (sprite/portrait/audio/cutscene/script/full package) and an orchestrator.
- **`beforeunload` guard** during long generations (`ai-generator/index.jsx:157`) — good.

**Weaknesses**
- **Provider setup is a wall** for most users and the tool is gated off until configured, so it's effectively invisible to new users.
- **Outputs land as generic assets with little editorial hand-off** ("generate → now tweak in the right tool" flow is weak).
- It's the biggest subsystem in the editor by lines but not on the critical creative path for the core audience; treat as an accelerant, not the foundation.

**Critical path**
1. **Make generated assets hand off *into* the right editor** with context pre-filled (generate a sheet → open in Sprite Editor with directions pre-sliced).

---

### 4.13 Onboarding, Templates & First-Run — `onboarding/FirstTimeWizard.jsx`, `data/templates.json`, empty state in `app.jsx`
**Purpose (as built):** An empty-state landing ("Start with a world.") with Open package / Try Elemental Trials / Create blank / template cards, plus a 4-slide wizard accessible via "Guide."

**Strengths**
- **The empty state is genuinely good:** a clear primary path (Open), a zero-cost success path (Try the bundled demo), a blank start, and template cards with descriptions/difficulty (`app.jsx:3797–3888`). Templates are real, content-rich packages (`templates.json`).
- **"Try Elemental Trials"** is the single most valuable onboarding asset the team has — a complete playable example reachable in one click.

**Weaknesses**
- **The wizard never auto-shows** (`showWizard` starts `false`) and is a static brochure when it does (S-6). It teaches nothing about *this* product's actual hardest parts (references, undo, save).
- **No guided task flow** ("make a map, place a door, wire it to another map, press Play"). The product's differentiating idea — connected world-building via portals/triggers — is never *taught*, only assumed.

**Critical path** → see **R-1** (interactive, task-based onboarding) in §6; this is arguably the highest-ROI non-undo investment.

---

## 5. The critical path (ranked roadmap)

This is the ordered sequence I would actually run. It is **dependency-aware**: each phase unblocks the next, and each phase is chosen because it removes a broad class of tedium rather than one symptom.

### Phase 0 — Truth & trust (1–2 weeks)
*Goal: stop the product from breaking promises before adding anything.*
1. **Fix documentation drift** (S-6, Appendix B): update the Editor Guide to match what ships (or ship what the guide says — see Sprite §4.3). Remove/correct every non-existent shortcut. This is cheap and disproportionately valuable.
2. **Add a global `beforeunload` guard** on `dirtyPaths` (S-4) — a one-evening change that prevents data loss.
3. **Remove the duplicate `geometry-editor` registry entry** and any other latent landmines (S-5).

### Phase 1 — One spine: undo, save, dirty (2–4 weeks) — **the single most important investment**
*Goal: make "everything is reversible and I never lose work" true (F3/F8).*
1. **Route every tool's mutations through the `CommandBus`** (S-1/S-2). Use the Tile Editor's `undo-precedence` pattern as the reference for "focused tool wins." Kill per-tool `history` arrays and the map tool's private `window` keydown listener; register map/z-nav keys with `keymap` so they appear in Shortcut Help (S-8).
2. **Make the save pill authoritative:** every tool's dirty state flows into the shell's `dirtyPaths`; shell Save/Autosave/Save-All dispatch to all dirty docs via the `tabId`-scoped convention already used by the Script Editor (S-9).
3. **Surface undo context:** show *what* will be undone (the registry already supports `undoHint`) in a transient status line — this converts an invisible safety net into a felt one.

> **Why first:** this phase alone resolves the D+ trust grade, turns `Ctrl+Z` from a lie into a guarantee, and makes every subsequent tool change safe to ship.

### Phase 2 — The tool does the linking (2–3 weeks)
*Goal: eliminate S-3 across the product (F2).*
1. **Build one `AssetPicker` control** (searchable, thumbnailed, create-inline) and replace *all* free-text reference inputs: map script hooks, entity types, cell events, tileset/mode/BGM, menu actions, tile textures.
2. **Auto-generate IDs** on placement (already partially done — `sprite_1`, `portal_1`) and make them rename-with-cascade (the asset graph in `pixospritz-specs` already provides `simulateRename`).
3. **Make empty/error states actionable everywhere** (S-7): every "missing X" message gets an "Open X" / "Create X" / "Re-point" button.

> **Why second:** it depends on the spine (creating inline assets must be undoable/saveable), and it removes the largest remaining daily tedium.

### Phase 3 — Coherent surface (2–3 weeks)
*Goal: one mental model, lower cognitive entry (F1/F5).*
1. **Unify naming** (rail = title = docs = shortcuts) and **group the tile family** (Tileset → Tile → Geometry) under one Level/Asset surface with a sub-switcher.
2. **Declutter the shell** header and right inspector (selection-aware inspector, primary actions only).
3. **Consolidate map document settings** (Cells/Logic/Sky) into one Settings drawer.

### Phase 4 — Teach the product's idea (2–3 weeks)
*Goal: convert the "connected world" concept from assumed to taught (F6).*
1. **Task-based first-run onboarding** that walks "create a map → place a door → link it to another map → wire a trigger → Play," using the real UI with the bundled demo as scaffolding (R-1).
2. **Contextual tips** for the drag-paint, pickle-any-entity, and portal-linking gestures the first time each tool opens.

### Phase 5 — Depth & polish (ongoing)
*Goal: close the remaining tool-specific gaps documented per-tool above* — sprite pixel editor, cutscene timeline, map height painting, RPG relationship pickers, preview authoring hand-offs.

**Dependency graph (simplified):**
```
Phase 0 (truth) → Phase 1 (spine) → Phase 2 (linking) → Phase 3 (coherence) → Phase 4 (teaching) → Phase 5 (depth)
                                              ↘ (safe to parallelize tool-level polish once spine exists)
```

---

## 6. Further recommendations (beyond the critical path)

These are the "good to great" items, each justified against the fundamentals. They are sequenced after the critical path but several can run in parallel once the spine (Phase 1) exists.

### R-1. Interactive, task-based onboarding (F5, F6) — *highest non-spine ROI*
Replace the brochure wizard with a **guided "first game" quest** embedded in the real UI: on first launch (auto-shown, skippable), walk the user through map creation, door placement, portal linking, and Play, using the bundled **Elemental Trials** demo as the example world. Each step highlights the real control and checks completion. *Justification:* the product's single biggest differentiator — a connected world of maps wired by portals and triggers — is currently invisible to newcomers. Teaching the differentiating concept is the highest-leverage onboarding possible, and the pieces (demo, overview, map inspector) already exist.

### R-2. Selection as a first-class, shared concept (F1, F4)
Promote "the current selection" (asset, map cell, entity, tab) into a shell-level context that the right inspector, command palette ("actions for selection"), and tools all read. *Justification:* it collapses two concurrent inspectors into one truthful one and enables context-sensitive commands (e.g., "Create script for this hook" appears only when an entity is selected). It also feeds R-6 (agent/AX).

### R-3. A "play-test loop" worthy of the name (F6)
Today "Play" and "Test Scene" exist, but the loop of *edit → play → observe → edit* is interrupted by leaving the editor. Add **in-editor play with pause/step and a "return to the exact edit state"** guarantee, and surface runtime errors in the Problems dock with a jump-to-source. *Justification:* for game-makers, the play loop *is* the productivity loop; every context switch out of it costs creative momentum.

### R-4. Reference-integrity guardrails at edit time (F6, F2)
The semantic validator (`pixospritz-specs`) already knows about broken references, renames, and deletes. Surface it **incrementally at edit time**: inline red squiggle on a bad reference input, a "this rename affects 3 references — apply?" prompt, and a delete-with-dependents confirmation that lists them. *Justification:* converts the post-hoc "Problems" panel into preventive guidance; broken references are the #1 silent killer of indie projects.

### R-5. Keyboard-first parity everywhere (F7, accessibility)
Extend the command registry until **every** action (including tool-local ones like map place/erase/pick, sprite slice, cutscene insert) is a registered command with a discoverable shortcut, and make the generated Shortcut Help the single source of truth. *Justification:* the infrastructure is already excellent; finishing the coverage turns the editor into a genuinely fast professional tool and fixes the "shortcuts exist but aren't documented / documented but don't exist" incoherence (S-8/S-6).

### R-6. Lean into the agent/DX advantage (differentiator)
The `window.__PIXO_EDITOR__` bridge and semantic `data-*` attributes are **best-in-class** and rare. Extend them into a documented **automation API** (select, open, validate, script-edit, screenshot-the-stage) and advertise it. *Justification:* AI-assisted game development is the direction of the market; an editor whose every action is addressable via a stable semantic surface is uniquely positioned for agent workflows and automated testing. This is a moat, not a chore.

### R-7. Consistency of "feel" via a tiny interaction kit (F8)
Codify the recurring patterns — empty state, loading, error card, confirm, inline validation, drag-to-assign — into shared components and require every tool to use them. *Justification:* the per-tool divergence (some empty states actionable, some not; some confirms custom) is what makes the suite feel assembled rather than designed. A small kit makes consistency the default instead of a review item.

### R-8. Performance budgets surfaced to the maker (trust)
Expose the docs' guidance ("keep maps under 100×100", power-of-two textures) *inside the editor* as live warnings when a map/texture crosses thresholds, and make Play measure frame time. *Justification:* the editor already validates structure; adding performance guardrails prevents the common "it runs fine in the editor, dies in the game" betrayal.

---

## Appendix A. Scorecard summary

Grades are relative to *professional creative tools* (not to other indie editors). Each systemic finding is mapped to the dimension it most affects.

| Dimension | Grade | Primary drivers (positive / negative) |
|---|:--:|---|
| Conceptual model & IA | **C+** | Shell geometry is right; naming chaos, flat rail, two inspectors (S-1, S-5) |
| Discoverability & learnability | **C** | Rich tooltips & catalog; brochure onboarding, doc drift (S-6) |
| Efficiency & power-user flow | **B−** | Command palette + keymap; inconsistent shortcuts, typed references (S-3, S-8) |
| Trust & safety | **D+** | Three undo systems, no exit guard, some saves not authoritative (S-2, S-4, S-9) |
| Visual & interaction polish | **B** | Asset catalog, VFX/tileset tools polished; cutscene/map inspector heavy |
| Accessibility | **B−** | Strong ARIA in shell/catalog; custom canvases have weaker semantics |
| Reliability / crash containment | **B+** | Error boundaries, lazy load, memory hygiene all present |
| Extensibility / agent-friendliness | **A−** | `__PIXO_EDITOR__`, semantic selectors, spec-driven validation |

**Per-tool grades:**

| Tool | Capability | UX polish | Trust (undo/save) | Critical gap |
|---|:--:|:--:|:--:|---|
| Shell / Catalog | A− | B+ | B | Naming & rail width |
| Map Editor | A | B | **D** | Undo; typed refs; dead-end states |
| Sprite Editor | B | B | C | Not the documented editor; no drawing |
| Tileset Editor | B+ | A− | C | Over-named; relationship unclear |
| Tile Editor | B+ | B | **B+** | Triplet learning curve |
| Geometry Editor | B | B− | C | Duplicate registry entry |
| Script Editor | A | A− | A | No run/attach from editor |
| Cutscene Tool | B+ | B | C | Missing timeline the docs promise |
| Menu Editor | B | B+ | C | Typed actions; not on spine |
| VFX / RPG DB / Mode | B | B− | C | Modal, not documents; shallow data |
| World Overview | B | B+ | n/a | Read-only, not a cockpit |
| Previews | B | B | A | View-only (no authoring) |
| AI Generator | B+ | B | B+ | High setup wall; weak hand-off |
| Onboarding | C | B | n/a | Never auto-shows; no task flow |

---

## Appendix B. Documentation vs. reality delta

Cross-referenced `docs/website/EDITOR_GUIDE.md` against the implementation. These are the promises a new user will test first.

| Doc claim | Reality in code | Impact |
|---|---|---|
| Sprite Editor has Pencil/Brush/Eraser/Fill/Eyedropper/Line/Rect/Ellipse/Selection + P/B/E/F/I/L/R/O/S | Frame slicer only; pixel tools are **dead code** in `sprite-editor/tools/` | High — artists blocked |
| Cutscene has a timeline with tracks, playhead, scrubbing | Visual **list** + text editor; no tracks/playhead | High — wrong mental model |
| Global `Ctrl+Z`/`Ctrl+Y` undo | Shell bus only; **Map Editor undo is buttons-only** | Critical — data safety |
| Map `1-9` select tool, `G` grid, `L` layers | Mode keys exist; `G`/`L` not wired as documented | Medium |
| `Ctrl+S`, `F11`, `Ctrl+O/N` global | Partly present; inconsistent across tools; desktop app differences | Medium |
| "Changes reflected immediately in preview" / auto-save | Autosave opt-in, uneven per-tool | Medium |
| "Import File" via right-click folder; context menus | Catalog has Add/Import/Del buttons; doc's right-click flow differs | Low/Medium |
| "First-time setup guides you through…" | Wizard exists but **doesn't auto-show** and is static | Medium |

**Recommendation:** treat the Editor Guide as a testable spec. Each row becomes either a fix or a doc edit in Phase 0.

---

## Appendix C. Evidence index (for reviewers replicating the audit)

| Finding | Key source locations |
|---|---|
| S-1 two paradigms | `shell/toolRegistry.js:59–195`; `app.jsx:1129–1173`; `shell/migrateTool.jsx` |
| S-2 three undo systems | `app.jsx:504–563`; `UnifiedMapEditor.jsx:1342–1383, 1371–1383, 517–564`; `tile-editor/index.jsx:22–23`, `undo-precedence.js` |
| S-3 typed references | `UnifiedMapEditor.jsx:1612–1653, 1691–1706, 2034+, 2730–2800`; `menu-editor/MenuEditor.jsx` action strings |
| S-4 no exit guard | `grep beforeunload src` → only `ai-generator`, `shared/hooks/useProject.js:177` |
| S-5 naming/dupes | `shell/toolRegistry.js:133–152` (dup geometry); `IconRail.jsx:36–160` labels |
| S-6 doc drift | `docs/website/EDITOR_GUIDE.md`; `sprite-editor/tools/*` (unused) |
| S-7 dead-end states | `UnifiedMapEditor.jsx:1569–1596` |
| S-8 fragmented keys | `keymap.js`; `UnifiedMapEditor.jsx:517–564`; `components/SceneTest.jsx:71`; `onboarding/FirstTimeWizard.jsx:71` |
| S-9 uneven save | `app.jsx:248–256, 258–267, 1105–1115`; per-tool `setDirty`/`pushHistory` |
| Onboarding | `app.jsx:272, 3797–3888`; `onboarding/FirstTimeWizard.jsx:4–41` |
| DX strengths | `packages/editor/README.md:70–73`; `AssetCatalog.jsx` `data-*`; `EditorShell.jsx` ARIA |

---

## Closing assessment

PixoSpritz's editor is a **B− capability delivered at a C− experience**, and the distance between those letters is almost entirely explained by four coherent problems: **undo isn't real, references aren't resolved, the tools speak different dialects, and the product doesn't teach its own best idea.** None require a rewrite. Phases 0–2 are a few focused weeks and will move trust from D+ to A−, which is the precondition for everything creative and ambitious that follows. The bones here are good — better than most — and the cross-linked asset catalog and the automation bridge are genuine differentiators worth protecting. Fix the spine, make the tool do the linking, unify the vocabulary, then teach the connected-world idea. Do that, and the editor stops being tedious and becomes the thing it is trying to be: a world-building workbench that gets out of the creator's way.
