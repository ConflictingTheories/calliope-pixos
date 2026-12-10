# PixoSpritz — Consolidated Audit & Go-To-Market Game Plan

**Date:** 8 December 2026  
**Lenses:** (1) Software & game-design consultant — UX/UI, navigation, workflow, creator mental
models, mechanics, graphics, scripting. (2) Product / growth / onboarding / marketing consultant —
positioning, copy, friction, first-hour joy, expert empowerment.  
**Method:** Fresh source audit of `packages/editor`, `packages/website`, `packages/console`,
`packages/player-desktop`, `packages/core-js`, `packages/core-c`, `packages/script`,
`packages/specs`, `packages/server`, `packages/demos`, templates, and all doc trees. Findings are
evidence-linked to files. Where this audit contradicts an earlier document in the repo, the
contradiction is stated explicitly — trust the code, not the prior prose.

**Companion docs already in repo:** `docs/audits/EDITOR_UX_AUDIT.md`,
`docs/audits/STUDIO_EXPERIENCE_AUDIT_2026.md`, `docs/audits/AUDIT_IMPLEMENTATION_STATUS.md`,
`docs/GTM_GAME_PLAN.md` (all three audits + GTM plan were untracked at audit time). This document
supersedes them where they disagree; much of the GTM plan in `GTM_GAME_PLAN.md` remains sound and
is carried forward, corrected, and re-sequenced below.

---

## 0. Executive summary

**One-sentence verdict:** PixoSpritz is a real, playable, unusually complete browser-first world
studio wrapped around a genuinely ownable idea — _one cartridge, every screen_ — whose product
surface still asks a newcomer to learn the file system before they learn the craft, and whose
public marketing promises a store, a handheld runtime, and shared universes that the shipped code
does not yet deliver.

**What is real (verified in source):**

- A WebGL2 HD-2D engine (`core-js`): 32-point-light fragment lighting, billboarded sprites over
  3D tile geometry, per-zone atmosphere/post, GPU particles + a CPU pixel-VFX library, a rich
  orbital/follow/scripted camera, and a ~150-function `pixos.*` scripting API on a Lua-syntax
  interpreter (`packages/script`).
- SpritzCut cutscenes (`PxcPlayer`, ~2,100 lines) with dialogue, cut-ins, camera/VFX/audio
  commands, `@label/@goto/@choice/@if` branching, and `.vfx.json` timelines — the most complete
  creator-facing system in the product.
- Semantic package validation at load, a problems dock, per-tool error boundaries, multi-tab
  shell, command palette, global content search, save branching with checksums, and a portable
  `.pxz` spec with CLI tooling, migrations, and a conformance corpus (`packages/specs`).
- Six demos that actually build to `.pxz` archives, four of them finishable original-IP slices,
  plus a new first-cartridge quest, coach marks, a Help hub, and perspective-filtered tooling in
  the editor.

**What is not yet real — and is currently marketed as if it were:**

1. **A store, checkout, accounts, and publishing.** Preview banners now say "no payment yet" on
   three pages, but the homepage has no banner, page bodies still promise "Account or Guest
   Checkout," "cloud sync and direct storefront publishing," and "redownload your purchased
   library anytime" — and the offline checkout code still fabricates "Order Confirmed / Email
   Receipt Sent" for purchases that never happened.
2. **A handheld runtime for the flagship wedge.** The C runtime's vendored `stb_image.h` is an
   explicit stub returning a magenta checkerboard
   (`packages/core-c/src/vendor/stb_image.h:47-54`); there is no SDL2/PortMaster backend file in
   `core-c/src`; `pixos.*` parity is ~20 C bindings vs ~150 in JS. "Your game on a $90 handheld"
   is the right wedge — it is not yet filmable truth.
3. **Federated shared-universe travel.** `universe.json` validation expects `worlds` as an array
   (`specs/src/universe.js`); `PortalManager.loadUniverse` expects an object map. The one shipped
   federated portal (`emberfall-haven`) only toasts the URI. Cross-package travel is spec +
   resolver, not travel.
4. **A remix path.** The marketing funnel is Play → Remix → Make → Share. Implementation is
   Play ✓ / Remix ✗ / Make ~ / Share ~. "Inspect in Demo Editor" links to a generic demo editor
   with no package parameter — it does not open the game you just played.
5. **A canonical battle / quest / shop.** There is no beginner battle system, no shop in any demo
   or template, quests are flag-shaped one-offs, farming is an unused 80-line pack, and
   platformer physics is hand-rolled Lua copied per demo. The reusable packs
   (`packages/demos/packs/`) are imported by **zero** demos and **zero** templates.

**Three load-bearing risks that outrank every UX nicety:**

- **IP exposure in the public bundle.** `balamb-garden` is a Final Fantasy VIII demake — named
  characters (Squall/Quistis/Zell/Selphie), Shiva/Ifrit/GF summons, Triple Triad, Gunblade
  Trigger — shipped inside `packages/website/catalog.json`, the console catalog, and the built
  `.pxz` (`packages/website/dist/`). Aether Chronicles' manifest sells four publishers' marks in
  one sentence ("Octopath-inspired… Jak & Daxter… FF8/Star Ocean 3… Disgaea 2"), and "Mana"
  branding is pervasive across the live homepage, store, and ecosystem data.
- **Licensing that repels the exact audience it needs.** `CC-BY-NC-SA-4.0` applied to engine
  _software_, with Tier-2 contact literally "[CONTACT PLACEHOLDER — Kyle to fill in before any
  release]" (`LICENSE:29`), while the website advertises "commercial licenses available." No
  price, no terms, no statement that creators own their games. A hobbyist who might sell on
  itch.io reads NC+SA and leaves.
- **No imagery.** A visual product whose hero is a CSS gradient grid at 10% opacity, whose
  `about-video` slot is a dashed box containing a text list, and whose only image assets are
  SVGs saved with `.png` extensions. For HD-2D, the screenshot _is_ the positioning. There isn't
  one above the fold.

**The one-sentence prescription (unchanged in spirit, corrected in detail):**
Make the first 15 minutes a guided act of authorship ending in a shareable cartridge; make
"Remix in Studio" one click from every played game; pull the franchise demake out of the public
bundle this week; publish a one-page creator license; and do not campaign on handhelds until one
cartridge actually renders textured on an RG-class device.

---

## 1. Scorecard (fresh, evidence-based)

| Area                       | Rating                  | One-line reason                                                                                                              |
| -------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Vision / differentiation   | **Strong**              | Cartridge across screens + HD-2D look + world graph is genuinely distinct and ownable.                                       |
| Engine depth (JS)          | **Strong**              | Lighting, VFX, camera, SpritzCut, saves, events all real; modes are script plugins, not built-ins.                           |
| Editor authoring depth     | **Strong**              | 20+ real tools; breadth ahead of path-between-tools.                                                                         |
| Information architecture   | **Adequate**            | Perspectives help; focused rail hides advanced tools, rail click opens an arbitrary first file.                              |
| First-run onboarding       | **Adequate (improved)** | Two-intent front door + quest + coach marks landed; still passive, quest fires on modal-open, wizard duplicates demo target. |
| Mental-model clarity       | **Weak→Adequate**       | Stage/cartridge/graph are good models; four names per object, portals that don't move when doors move.                       |
| Cross-asset workflow       | **Weak**                | Six artifacts per NPC; inspector links are sibling heuristics, not parsed wiring; intent verbs deferred.                     |
| Feedback & iteration       | **Adequate**            | Play-from-here + devtools drawer exist; flush race, partial hot-reload, `Ctrl+T` dead in inputs.                             |
| Error prevention/recovery  | **Adequate**            | Strong validators, but live pill reads saved zip, not the broken buffer in front of you; three undo stacks.                  |
| Copy & brand consistency   | **Weak**                | `Pixospritz` fixed in editor source; "Mana," checkout/cloud promises, and `.pxpack` survive on the site.                     |
| Trust in public surfaces   | **Weak**                | Banners honest, bodies/code still fake orders, any-password login, publish-that-downloads.                                   |
| Accessibility              | **Adequate**            | Good ARIA/keymap bones; tablist misuse, no skip link, focus-trap excludes checkboxes, canvas tools pointer-first.            |
| Marketing presentation     | **Weak**                | Excellent tagline ("One Cartridge, Every Screen"); zero screenshots/video/OG above the fold.                                 |
| SEO / discoverability      | **Weak**                | No OG/canonical/sitemap/JSON-LD; docs client-rendered and unindexable per-topic.                                             |
| Handheld (C/ARM) readiness | **Weak**                | Real EGL/GBM platform layer; texture stub, no SDL backend, ~20/150 bindings.                                                 |
| Shared universes           | **Weak (specular)**     | Resolver + `.pxa` data layer real; travel unwired, contracts mismatch, one BYOC demo.                                        |

**Corrections to the prior audit record** (claims in `AUDIT_IMPLEMENTATION_STATUS.md` /
`STUDIO_EXPERIENCE_AUDIT_2026.md` that fresh source review overturns — do not re-litigate these
as open work, and do not trust the status doc where it says otherwise):

- `docs/GLOSSARY.md` **does not exist** (`ls` verified), despite the status doc claiming it was
  "added… linked from the docs index." `docs/readme.md` has no glossary link.
- The "Mana-style" descriptor was **not** removed from the public homepage: `index.html:146,172`,
  `store.html:8,45,51`, and `data/ecosystem.json` (10+ hits) still carry it. The sweep failed.
- Autotiling, play-from-here (`spawnOverride`), the authorable World graph ("Link on Graph"
  writes two-way portals), map mode legend (`MapModeTabs.jsx`), rail group headers, global
  search (`Ctrl+P`), and in-context map entity panels all **already existed** before the last
  audit pass. The status doc's "Already" table on these is correct.
- Intent verbs ("New NPC") and unified undo remain **deferred** — still the two biggest
  structural debts (see §3.3, §3.8).
- The console fake-evaluation and "Publish to SVRN"→"Export release bundle" renames **did**
  land in the editor. The equivalent dishonesty survives on the _website_ (checkout, login,
  publish form), which that pass only bannered.

---

# PART A — Software & Game-Design Consultant Audit

## 2. Mental models: the right ideas, taught inconsistently

PixoSpritz has four genuinely good models. The problem is never the model; it is that the UI
teaches a fifth, file-shaped model underneath it.

| Model                                                                                                                                                 | Where it works                                          | Where the UI betrays it                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The stage** — manifest boots, zone is the stage, scripts are events, State DB remembers, cutscenes take the stage (`docs/creator/MENTAL_MODELS.md`) | Docs, HelpHub concepts                                  | Creator thinks in files: sidecars, tuples, manifest registration spread over six tools                                                                                                                               |
| **The cartridge** — one inspectable `.pxz`                                                                                                            | Hero, export toast ("Your cartridge is ready"), console | Called spritz / pixozine / package / cartridge interchangeably; `format:"spritz"` in schema vs `"pixozine"` default in spec §1                                                                                       |
| **World-as-graph** — maps are nodes, portals are edges                                                                                                | World Overview visualizes + links                       | **Most demos ship `portals=[]`**; travel is hardcoded x/y proximity tables in `update.pxs`. Move the door in the editor, the game doesn't move. The graph lies about runtime truth.                                  |
| **Perspectives** — World / Story / Craft / Code                                                                                                       | Rail filtering is the best IA decision in the product   | Focused mode filters only `perspective.tools`, dropping `advancedTools` (Shader/Network/AI/History invisible in Code, which shows _only_ Script). Unlisted tools fall back to World, so the pill jumps inexplicably. |

**Naming debt is still a product problem, and it is now measurable:** four divergent catalogs
(`website/catalog.json`, `console/public/demos/catalog.json`, `data/ecosystem.json`,
`data/games.json` — the last feeding a dead `loadGames()` that targets a `#gamesGrid` element on
no page), three doc trees (`docs/creator/` is the real website source via `sync-docs.mjs` but is
_never mentioned_ in `docs/readme.md`, which indexes the stale `docs/website/` tree instead),
three API generations across demos (`pixos.load_map` in docs vs `pixos.set_zone/set_mode` in
newer demos vs `pixos.run_scene/get_caller` in example-spritz), two camera implementations, and
two trigger vocabularies — four, counting physics volumes, behaviors, zone scripts, and
CallbackManager events.

> **Design principle:** the glossary is a UX surface. Ship `docs/GLOSSARY.md` for real this
> time (the prior pass claimed it and didn't), enforce one noun per concept in UI/docs/marketing/
> errors/filenames with a banned-words lint, and make the spec layout match the runtime layout
> (`maps/<id>/{map,cells,heights}.json`, `modes/<name>/{setup,update,teardown}.pxs` are absent
> from spec §1 today).

### 2.1 Graphics: HD-2D that looks the part, spec'd past the renderer

Real: sun + hemisphere + vertex AO/emissive + up to 32 point lights with flicker, Bayer-dithered
occlusion silhouettes, tile-overlay shader channels for tactics, per-zone atmosphere and post
(bloom/vignette/CRT), six skybox variants, GPU particles plus a pixel-VFX library
(slash/explosion/heal/rain + `bayer_fade`, `iris_wipe`, `battle_shatter` transitions). That is a
credible HD-2D dressing kit, and Verdant Sanctum / Emberfall Haven prove it visually — which is
why the absence of screenshots on the site is so costly.

Not real, and currently implied: **no shadow maps, no depth-of-field/tilt-shift** ("shadow" in
JS is LOD flags; `scene/spritz.js:215` literally reads `// blur depth of field -- todo`). The
shared `specs/shaders/common/lighting.glsl` (spot lights, `castShadow`, fresnel) is **not
included by the JS fragment shader** — anyone authoring to it is authoring to a fiction. Two
camera systems (legacy `_legacyYawDeg` smoothing + rig-managed) branch in nearly every method;
`applyHD2DPreset` documents 26° FOV / 26-unit distance and sets 34° / legacy zoom −16.5.

**Subtle, outsized fixes:**

- Autotiling exists but defaults **off** (`useState(false)`, `UnifiedMapEditor.jsx:368`). For a
  tileset with relations, default it on; the first painted floor should edge itself. “Paint a
  tile, watch it become a path” is the single most joyful first minute available — currently it
  requires finding a checkbox.
- Delete or quarantine `lighting.glsl` as "reference for C renderer" so shader authors stop
  chasing `castShadow`.
- The map's default paint tile is the literal string `'FLOOR'` (`UnifiedMapEditor.jsx:367`). A
  tileset without `FLOOR` paints dangling references silently until validation. Default to the
  tileset's first entry and warn at paint time.

### 2.2 Scripting: powerful, large, and undiscoverable

`pixos.*` is ~150 functions; the only API reference is JSDoc inside a 2,498-line closure
(`PixoScriptLibrary.js`). There is no `.d.ts`, no LuaLS stub, no completion registry, no hover
docs. `describePolicy()`/`knownCapabilities()` exist programmatically with no editor surface.
Three async idioms coexist (legacy `pixos.sync({…})` thunks, regex-sniffed `parseAsync` linear
style, and raw callbacks) with no signature telling you which a call expects; failures mostly
return `false/null/[]` with a `console.warn`. Lua `coroutine.*` is a documented stub —
`yield` throws "outside of coroutine" (`script/src/lib/coroutine.ts:160`). C side has real Lua
coroutines; JS creators get promises. That asymmetry will confuse exactly the Lua-fluent users
PixoScript targets.

Editor-side, compounding it: Script Editor "Run" only lints (`handleRunCheck`), Format is a
trim+indent heuristic that destroys intentional alignment, lint markers never reach the Problems
dock, and the shell console honestly says it does not execute PixoScript — correct, but then
nothing in the editor executes a script except full playtest. Mode Editor uses bare textareas
(no Monaco, no lint) and has **no teardown field** despite HelpHub/ToolCoach/catalog all
promising "setup, update and teardown." Shader files clicked in the catalog open in Monaco
(registry), while the rail's Shader Editor opens the live-preview tab — same extension, two
tools, no explanation. Broken shaders save as "WIP" by design, which is fine, but nothing says so
in the catalog.

**Subtle, outsized fixes:**

- Generate a `pixos.d.ts` + LuaLS stubs from the registry you already have
  (`knownCapabilities()`), wire Monaco completion/hover. This is the highest-leverage scripting
  fix available; "~150 functions you must memorize" is the current onboarding tax for logic.
- One async idiom, decided and documented: linear `await`-style yields everywhere yielding
  exists; deprecate `pixos.sync` with a lint warning, not silence.
- Mode Editor: Monaco for setup/update/**teardown**, teardown scaffolded by New File dialog
  (today it scaffolds only setup+update+`mode.json`).
- Clicking a `.pxsl` should open the shader editor; Monaco becomes "edit source" inside it.

### 2.3 Modes are content, not engine — say so, then ship the content

`ModeManager` is a registry/lifecycle shell. There is no built-in explore/tactics/fight/VN/
platformer in `core-js/src` — grep finds comments and HUD helpers. "Explore" is a demo module.
That architecture is honest and flexible (genre belongs in `.pxs` packs, per
`ROADMAP_RECOMMENDATIONS.md` principle 1), but then the _packs are the product_ for a beginner,
and today:

- **Battle:** no canonical beginner battle. Four demos hand-roll four incompatible ones (Verdant
  449 lines, Balamb 302, Aether 193, Skyward real-time). Emberfall's named "duel" trigger
  instantly sets a flag with zero combat. Aether/Skyward floor player HP at 10
  (`math.max(10,…)`) — failure is impossible, and a new creator copying them learns no-fail as
  the pattern.
- **Quests:** `packs/quest-journal` exists (register/advance/complete + HUD) with gold/item
  rewards declared in `data/quests.json` that the module never pays out. Imported by zero demos.
  Shipped "quests" are flag checks (Emberfall's 3-step panel, Verdant's sundial×3).
- **Shops/economy:** absent everywhere. The nearest objects are a `merchant_cart` with no store
  trigger, a `shopkeeper-mira` sprite id with no script, and dialogue-only innkeepers. Currency
  is unspent counters. For an RPG-shaped tool, "how do I make a shop?" is a top-3 beginner
  question with no answer in the product.
- **Farming:** `packs/world-clock` (80 lines, `plant/water/can_harvest`, no `harvest()`, no
  yield/sell loop, imported by nothing).
- **Platformer:** gravity `0.018`, jump `0.26` hand-copied into two demos' Lua with manual
  `vz` integration and hardcoded bounds rectangles bypassing `can_walk`. Docs teach a _JavaScript_
  physics API (`physicsManager.addBody`) that the PixoScript creator path cannot reach.

And the kicker: four demos ship **byte-identical duplicates** of every trigger under both
`scripts/` and `triggers/` (11–17 files each). A beginner who edits the copy the runtime doesn't
prefer will conclude the editor is broken. Balamb/example-spritz use `triggers/` only; manifest
`format` values disagree (`spritz` vs `pixozine` vs absent, plus three parallel manifests in
example-spritz).

> **The fix is curation, not code volume:** promote the packs into templates. One `turn-battle`
> pack wired into the Tactical template with a victory condition a player can actually lose;
> one `quest-journal` wired into Starter Courtyard's elder (start/advance/complete with a real
> item payout); one minimal shop (buy/sell against a currency counter, wired to a `merchant`
> sprite) as a sixth template; one platformer template whose gravity lives in _one_ documented
> `pixos` helper instead of copied constants. Delete the duplicate `scripts/`≡`triggers/`
> trees from shipped demos. Until then, do not market battle/quest/shop/VN/puzzle modes —
> `vn` and `puzzle` exist in docs (`MENTAL_MODELS.md:26`) and nowhere in shipped modes.

### 2.4 The editor-as-game: pacing, challenge, juice

Judge the editor by Hunicke's aesthetics and it is uneven in instructive ways:

- **Fantasy / expression:** the demos are colorful; the editor is an austere dark dev-tool.
  Acceptable — until you remember the user is a pixel artist who chose this tool _for_ color.
  The cartridge-weight status readout and export toast are the right instinct; extend them
  (below) rather than re-theming everything.
- **Challenge / pacing:** template labels escalate, content doesn't. "Advanced" Tactical Grid
  RPG has _less_ working logic than the beginner Starter Courtyard (empty `update.pxs`, a
  one-line dialogue script, an unused geo-panel table). "Space Shooter" ships no shooting
  (`bullet.pxs` = an unused local; mode is `explore`). A difficulty curve that lies teaches
  creators to distrust labels everywhere.
- **Discovery:** coach marks cover ~20 tools but gate on an open package and omit Portal/Light/
  Behavior/Skybox/Avatar. HelpHub claims "each tool explains itself" and "Ctrl+K reaches every
  tool" — the palette lists only ~28 registered shell commands; there is no "open Sprite Editor"
  command. Over-claimed help is worse than absent help.
- **The quest is well-built and then mis-wired (subtle, outsized):** steps complete from real
  events — good. But `tested` fires when the playtest _modal opens_ (`app.jsx:588-590`), not
  when a frame renders, and `exported` listens only for ExportDialog's event — publishing the
  SVRN bundle (the other ship path) doesn't complete the quest or update cartridge weight.
  Two one-line wiring fixes turn the quest from theatre into truth.
- **Constraints as identity (the PICO-8 lesson):** "fit your world in a cartridge" is a creative
  budget, not a technical limit. You already show cartridge _weight_ post-export. Add a capacity
  meter against a stated budget (e.g. 64 MB ARM warning already exists in preflight) in the
  status bar: `cartridge 1.3 MB / 64 MB`. Cheap, identity-forming, and it makes the handheld
  story legible before the handheld runtime is ready.
- **Juice, sparingly:** a soft pulse when a portal links two-way in the World graph, a stamp
  animation on export, a chime when validation goes from errors→clean. One delightful moment per
  major action. Creators remember how a tool _feels_ at the exact moments they succeeded.

### 2.5 Shell & navigation gotchas a first-timer actually hits

Ranked by likelihood (all verified in source; see Appendix for file refs):

1. **Rail click opens an arbitrary file.** "Sprite" focuses the last sprite tab or silently
   opens `candidates[0]` in walk order. Twelve sprites → the twelfth click is a lottery. Rail
   tools with no file fall to scratch tabs that save to fixed paths (`cutscenes/new_scene.pxc`,
   `tilesets/default/geometry.json`) with no Save-As — authorship overwrites authorship.
2. **Closing all tabs resurrects the welcome hero** — including demo buttons that replace the
   loaded zip. Loading a package/template silently discards dirty in-memory state (no confirm),
   and reload loses the session entirely (tabs are in-memory React state).
3. **Save saves one document.** The header button shows the dirty _count_ but writes the active
   tab; Save All hides in the status bar / `Ctrl+Shift+S`. Autosave is off by default and tools
   that don't listen for `px:shell-save` silently no-op. "Safe by default" is the promise; one
   lost hour breaks it.
4. **Inspector links are heuristics, not wiring.** `buildAssetCatalog` never parses JSON;
   "Uses/Used by" derives from same-directory siblings. Real references (`tileset.src`, sprite
   `src: textures/…`, script hook strings) can show empty or wrong — while HelpHub task 2
   teaches users to trust them. Delete's confirm also warns from these heuristics, then deletes
   non-undoably and orphans sidecars. Parse the manifest + `src` fields; you already have
   `asset-graph.js` (FNV-1a, deterministic) in specs. Use it.
5. **Validation can say "Project valid" over a broken buffer.** Live validation reads zip
   entries, not unsaved tool state; full preflight (missing cells/tilesets/sprite refs/portals)
   runs only at export — and export doesn't block on errors. Script lint is trapped in the
   Script Editor. Run preflight on dirty buffers (debounced) and feed Problems/catalog from it;
   make export _block_ on errors or require an explicit "export anyway" acknowledgement.
6. **Three undo systems, one key.** Shell CommandBus (saves), per-tool snapshot histories
   (Map/Sprite/Tileset/…), and core `CommandHistory` (Tile, focus-gated). `Ctrl+Z` can undo
   text, a tile stroke, a save-rewrite, or nothing — depending on focus. There are no visible
   undo buttons despite a comment claiming them (`canUndo` state is captured and discarded,
   `app.jsx:829-845`). One named, per-document history with visible buttons and labels
   ("Undo: Paint tiles") is a trust feature, not polish.
7. **Map silent failures:** missing `cells.json` → blank map with a console warning only;
   clearing heights/attributes doesn't delete the sidecar, so stale data resurrects on reload;
   canvas click in placement modes _creates_ an entity when a newcomer meant to select.
8. **Playtest flush race:** `flushDirtySaves` waits a microtask + in-flight writes, but
   migrated-tool saves `await repository.read` before writing — playtest can boot stale
   content. `Ctrl+T` is dead while typing in inputs/Monaco (input guard allows only
   Save/Search/Palette). Hot-reload covers `.pxs/.pxc/.vfx.json` + some JSON, not map edits.
9. **Saved workspace layout isn't restored on load** (read at mount, applied only from menu
   click). The resizable map panel handle is mouse-only (no `role=separator`/keyboard).
10. **Tile Editor presets reference `FLAT_ALL`/`FLOOR`** by name; in tilesets without them,
    presets create dangling refs. Walkability lives in map Cells attributes, but the README
    sells the Tile Editor as "design tilesets with collision data" — it has no collision field.

**The NPC test remains the audit in miniature.** Intent: "add a villager who says hello."
Product: sprite JSON + sheet + script + manifest sprite entry + mode (maybe) + map placement +
trigger binding (+ cutscene if dramatic). New File dialog scaffolds sidecars and patches the
manifest for maps/sprites/tilesets/modes/shaders — good bones — but generic `.pxs`/`.pxc`
creation gets no manifest registration, and there is still no single **intent verb**. Build
exactly one to prove the pattern: **New NPC** from the map (right-click cell → Add NPC → name →
pick/reuse sheet → writes sprite + script stub + manifest entries + placement + opens inspector,
one undoable transaction). If that flow feels inevitable, generalize to New Room / New Portal /
New Quest. Estimate stands at 3–5 weeks for the vertical.

### 2.6 Accessibility & microcopy (small strings, real trust)

- Wizard focus trap collects only buttons — step-3 checkboxes tab to the background. Initial
  focus lands on Skip, not the primary CTA. Perspective pills and dock tabs use
  `tablist/tab` roles with no tabpanel/arrow-key semantics. No skip link; `prefers-reduced-
motion` barely applied; catalog sync dot is a non-focusable `aria-label` span.
- HelpHub/coach over-claims (above) and the Script coach tip ("Ctrl+K finds engine commands")
  describes commands that don't exist while the console explicitly refuses to execute
  PixoScript. Every string should answer _what is this / what can I do / what happened_ — the
  error copy framework ("Couldn't open X — it may have been renamed. [Locate] [Recreate]")
  doesn't exist yet; raw `"not found: maps/foo/map.json"` still surfaces in toasts.

---

# PART B — Product, Growth, Onboarding & Marketing Audit

## 3. Copy & presentation: the storefront sells a platform that isn't shipped

The homepage hero ("One Cartridge, Every Screen" + three competing CTAs, all new-tab) leads
with Play — correct. Everything below it over-claims breadth (visual novels, dioramas, movies,
puzzles — only RPG slices are demoed) and platform facts (federated portals, portable avatars,
standalone desktop builds — see §0). The Platform section is the least honest copy on the site:
"Account or Guest Checkout" (`index.html:146`), "sign in… for cloud sync and direct storefront
publishing" (`:156`), "publish `.pxpack`… and redownload your purchased library anytime"
(`:161`) — **with no preview banner on this page**, while the three destination pages carry
banners their own bodies then contradict ("permanent redownloads," "linked automatically to your
PixoSpritz Account," USD pricing + library history on `creator.html`). Four donation links
(GitHub Sponsors/Patreon/Ko-fi/Buy Me a Coffee) sit beside a commercial storefront — three too
many; pick one ("Support development on GitHub Sponsors") and let the store carry commerce when
commerce exists.

Underneath the copy, the code still fakes outcomes: offline checkout fabricates order/download
tokens and renders "✅ Order Confirmed / Email Receipt Sent" (`ecosystem.js:534-548`); the server
issues download tokens without charging anything (no Stripe/PayPal code exists in
`packages/server/src`); paid "VFX Grimoire $9" downloads the Emberfall _game_ `.pxz` because no
`.pxpack` files exist to deliver; login accepts any email + 6-char password offline and grants
different demo libraries on website vs console; the publish form has no file input and mints a
hardcoded Emberfall listing in localStorage; demo credentials
(`creator@pixospritz.dev / pixospritz`) are printed on the live page _and_ in the console.
Fix the bodies and the code, not just the banners — or remove the store/creator surfaces from
nav until Gate 3 (§5).

**Asset hygiene:** the three image files on the entire site are SVGs with `.png` extensions
declared `image/png`; `data/games.json` reuses one placeholder for 2 of 3 games and its loader
is dead code; "View Source" links omit the `packages/` prefix and 404. The site `dist` is
85 MB (demos 62 MB, editor 22 MB) published wholesale.

### Copy rewrites (highest value, lowest cost)

| Where                    | Current                                                                          | Rewrite                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Homepage platform cards  | "with Account or Guest Checkout" / "cloud sync and direct storefront publishing" | Delete claims: "Browse creator-made packs" / "Open the Studio — no account needed to create"                                                                                              |
| Store subtitle           | "permanent redownloads… Guest Checkout with email receipt"                       | "Preview the catalog. Purchases open with the Hub launch — join the waitlist" (only if a waitlist exists; else delete the section)                                                        |
| Fourth donation link set | GitHub/Patreon/Ko-fi/BMC                                                         | One link + "PixoSpritz is free for individuals & education. Commercial licensing funds development."                                                                                      |
| Hero sub                 | "visual novels, dioramas, puzzles, and interactive movies"                       | "Small HD-2D worlds — RPGs, tactics, and story-driven adventures" (prove what you claim; add genres as demos land)                                                                        |
| Validation pill          | "Validation not run"                                                             | "Not checked yet — Check now"                                                                                                                                                             |
| Export itch option       | "Upload-ready HTML5 folder"                                                      | "HTML5 bundle + console runtime (copy `game.pxz` alongside — guide included)" — or bundle the runtime (better)                                                                            |
| Docs FAQ licensing       | "free under CC-BY-NC-SA… commercial licenses available"                          | Link the one-page creator promise (§5.3) once it exists; until then: "Free for hobby & education. Selling your game: see Licensing (pricing publishing soon — creators own their games.)" |

### SEO/discoverability (currently near-zero)

No OpenGraph/Twitter/canonical/JSON-LD/sitemap on any page; `docs.html` has no meta description
and renders all topics from one URL via CDN markdown — crawlers and no-JS visitors get "Loading
Documentation…". Netlify catch-all `/* → /index.html 200` manufactures soft-404s; root
`_redirects` points at paths that don't exist in `dist`. Console shares have no OG cards despite
the console having an excellent embed-snippet builder (`App.jsx:673-720`) — extend that to
copy-link + OG cover art per cartridge. Target pages worth ranking for, honestly:
"HD-2D game maker in your browser," "RPG Maker alternative that exports one file," "play .pxz on
Anbernic" (only once true), "make a PS1-style RPG without code."

## 4. The funnel: Play → Remix → Make → Share

| Stage     | Status    | Evidence                                                                                                                                                 |
| --------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Play**  | ✓ Strong  | Hero Play, Game Store "Play in Console", console hub with validation inspection, drag-drop, embeds                                                       |
| **Remix** | ✗ Absent  | Zero Remix/clone/fork in website or console. "Inspect in Demo Editor" → generic `?mode=demo`, no package param. Console cards: Play / .pxz / Embed only. |
| **Make**  | ~ Partial | Editor + templates + quest exist; no bridge carrying a played spritz into Studio; no template download from site                                         |
| **Share** | ~ Partial | Embed snippet + `.pxz` download real; no copy-link, no social share, "publish" is localStorage fiction                                                   |

**Remix is the highest-ROI feature in this entire document.** Spec it concretely:

1. Console + Game Store cards gain **"Remix in Studio"** → `editor/index.html?mode=demo&pxz=<url>`
   (the editor already loads packages from URL/manifest paths; `manifest-url.js` proves the URL
   handling on the player side).
2. Inside Studio, a ribbon on remixed packages: _"You're remixing Emberfall Haven by PixoSpritz.
   Changes are yours; export makes a new cartridge."_ — attribution + ownership in one line.
3. On export from a remix, offer "Share your remix" (copy-link once Hub-lite exists; `.pxz`
   download + embed snippet until then).

That single link closes the loop the whole GTM story depends on: a player becomes a creator
without leaving context, which is the Dreams/Core lesson PixoSpritz exists to honor without
their walled gardens.

**Onboarding reality check.** "Build your first game in 10 minutes" (`GETTING_STARTED.md:3`) is
true only for _opening_ the pre-built Starter Courtyard (<2 min to walk-and-talk). The
documented blank path requires hand-editing JSON for `defaultSpawn`, Behavior Editor setup, and
a portal whose target must exist first (chicken-and-egg, `GETTING_STARTED.md:70-71`). Creator
Tutorial 1 references an "**Explore RPG template**" that does not exist in `templates.json`.
Realistic novice times: first _modified_ game ~10 min (template path); first _custom_ game
(portal + flag quest + cutscene) **45–60 minutes**; anything battle/platformer-shaped means
porting hundreds of lines from a demo. Publish the honest version ("remix a world in 2 minutes,
make your first custom cartridge in under an hour") and instrument time-to-first-tile /
playtest / export to prove it. The quest already gives you the events; it just needs the two
wiring fixes in §2.4 and a guided in-canvas step ("change the elder's line — watch it play")
instead of a checklist that counts modal opens.

## 5. IP, licensing, desktop — the launch blockers

### 5.1 IP: pull the demake from the public bundle this week

- `balamb-garden`: direct FFVIII demake (see §0). No licence/disclaimer in its manifest.
  Procedural `.obj` models save it from _ripped assets_, not from derivative-work exposure.
  **Action:** remove from `catalog.json` ×2, console catalog, and `dist` bundles; keep in a
  private `examples/ip-probes/` (gitignored or clearly labelled non-commercial learning
  material) if you want it for engine testing. Never sell it; never campaign with it.
- `aether-chronicles` manifest/description: rewrite to original-IP language ("an original
  tactical mini-RPG with geo-tile bonuses and a sentinel boss") — the mechanics can stay, the
  four publishers' names go.
- "Mana" everywhere (homepage, store meta/search, ecosystem data, announcement titles): replace
  with your owned vocabulary — "modular 48×64 hero rigs" is already in the copy elsewhere and
  is better. Add a Credits page (Kenney CC0 attribution belongs in every `.pxz` NOTICE, not
  just a catalog description boast).
- Genre labels "HD-2D" / "Mana-style" as _identity_: HD-2D is closely associated with Square
  Enix's marketing. Use it descriptively in comparison ("HD-2D-inspired") privately; coin the
  owned public descriptor — e.g. **"layered pixel dioramas"** / "pixel 2.5D worlds" — for the
  category line, website meta, and press kit.

### 5.2 Desktop player: solid player, broken distribution story

`player-desktop/main.cjs` is well-hardened (sandbox, context isolation, path allowlists, 256 MB
caps) — credit where due. But the README says to place the game at
`packages/player-desktop/assets/game.pxz`; the code looks in `resources/game.pxz` /
`__dirname/game.pxz` and never `assets/`; electron-builder bundles only the console build; no
`assets/` dir exists. Following the docs produces a plain player, not a standalone game. There
are zero download links on the site for the player the FAQ advertises, no code-signing/icon
(the referenced `icon.png` doesn't exist), and no size disclosure: marketing celebrates
0.5–3 MB cartridges while the Electron runtime is ~235 MB in `node_modules`.

**Fix order:** align README ↔ `main.cjs` ↔ builder config; ship/call it honestly ("PixoSpritz
Player, ~200 MB, free") with real download buttons; plan the Tauri/native-`core-c` migration
(<10 MB) as the itch/Steam story — the roadmap already scopes this correctly. Until the bundled
export actually bundles, rename the ExportDialog "Steam" option to what it is (a config + guide
pack with test AppID 480) — currently the same over-claim pattern as itch.

### 5.3 Licensing: decide, publish one page, then market

`LICENSE:28-33` is a draft with a placeholder contact and a "have a lawyer review" notice —
while `index.html:282,301-303,342` and `README.md:89` sell Tier 2 as available. CC-BY-NC-SA for
software is the wrong tool (Creative Commons itself recommends against it for code: no patent
grant, no source/binary distinction), NC frightens exactly the hobbyists who monetize later on
itch.io/Patreon/YouTube, and SA raises "must my game be share-alike?" anxiety whether or not it
legally applies. Perceived risk _is_ the risk.

**Recommended model** (carried from `GTM_GAME_PLAN.md`, still correct):

| Offering                                            | Terms                                                                            | Why                                                      |
| --------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Spec + runtime (`.pxz`, `core-js`, `core-c` player) | Permissive (MIT/Apache-2.0)                                                      | The cartridge economy grows when anyone can play/host it |
| Studio — Free                                       | Individuals, education, commercial under a revenue threshold (e.g. <$10k/yr)     | Adoption + trust at the top of the funnel                |
| Commercial license                                  | One-time per seat (~$149) or annual (~$99), **0% royalties**, white-label splash | Legible, plannable, aligned                              |
| Hub Pro                                             | ~$8/mo: custom domain, analytics, private worlds, relay rooms                    | Recurring revenue tied to real value                     |
| Marketplace                                         | 10–15% fee, rig-compatible packs                                                 | Ecosystem revenue without taxing games                   |

**One-page creator promise** (ship before public beta; get a lawyer to bless Tier-2 terms):

> **You own your world.** Everything you make in PixoSpritz is yours — sell it, share it, remix
> it. We take no royalty. **We own the tools** (Studio, runtime, format are licensed, not sold).
> **You can always leave:** export your `.pxz` and source assets anytime, no permission needed.
> **We make money from** commercial licenses, hosting, and the marketplace — not from your game.
> **AI stays on your machine by default.** We don't train on your work.

Delete invented universe "license" badges ("CC-BY-SA Community Canon," "Creator Revenue
Share" in `ecosystem.json`) until defined, reconcile copyright years (LICENSE 2020–2025 vs
footer © 2026), and replace `"SEE LICENSE IN LICENSE"` package strings with SPDX identifiers.

---

# PART C — Go-To-Market Game Plan

## 6. Positioning

**Category:** Do not enter "game engine" (you will be judged against Godot/Unity and lose on
features) and do not enter "no-code game maker" (a feature, not an identity). Enter **the
portable world cartridge**: a creative format + studio for layered pixel worlds that play
anywhere and connect to each other.

> **For** pixel storytellers who have outgrown drag-and-drop engines but don't want to become
> programmers, **PixoSpritz** is the HD-2D world studio that turns your game into **one
> cartridge you can play on the web, on desktop, or on the handheld in your bag.** Unlike RPG
> Maker or a general engine, it gives you a visual world graph, a portable open format, and
> PixoScript for when you want more.

**Messaging hierarchy:**

- Hero: _One Cartridge, Every Screen._ (Keep — it's the best line in the repo.)
- Verb (buttons/trailers): _Make a world. Ship a cartridge._
- Pillars: **The look** (pixel sprites + 3D props + dynamic lights + hand-crafted VFX) →
  **The cartridge** (one inspectable `.pxz`, web/desktop/handheld) → **The connected world**
  (portals + portable `.pxa` avatars — promise carefully; travel is unwired) → **The studio**
  (World/Story/Craft/Code, visual first).
- **What we are not (say it plainly):** not a general 3D engine; not an MMO platform (today);
  not an AI game generator (local-first accelerator, opt-in — and fix the gate bug in §2.5/§7
  before showing it to anyone); not a walled garden; not a AAA pipeline. Small, beautiful,
  _finished_ games.

**Proof ladder** (each rung needs a demo, not a paragraph): 20-second look loop → 60-second
"change it and play it" → cartridge-on-every-screen clip (web now; handheld only when §5.2/§7
gates pass) → remix-in-one-click → license page.

**Naming architecture** (enforce everywhere — UI, docs, templates, marketing, errors):

| Surface           | Name                                     | Retire                                              |
| ----------------- | ---------------------------------------- | --------------------------------------------------- |
| Ecosystem         | PixoSpritz                               | Pixospritz, Pixos                                   |
| Editor            | PixoSpritz Studio                        | Spritz Studio, Editor, IDE                          |
| File              | Spritz (`.pxz`)                          | pixozine/package in UI                              |
| Metaphor          | Cartridge                                | "cartridge" as file type in UI                      |
| Web player        | PixoSpritz Console                       | Online Console/Web Player interchangeably           |
| Desktop/handheld  | PixoSpritz Player                        | Console/emulator                                    |
| Hub               | PixoSpritz Hub                           | SVRN, Storefront/Game Store as whole-platform names |
| Showcase          | Pixozine (curated collection/zine)       | synonym for the file                                |
| Script / cutscene | PixoScript (`.pxs`) / SpritzCut (`.pxc`) | PixosScript, Lua, Cutscene JSON                     |

SVRN: if it means something, define it in one line everywhere; if it's internal ingestion
infrastructure, rename it publicly. No user should have to ask what the acronym in a publish
button means — and with "Publish" now honestly renamed to "Export release bundle" in the
editor, finish the job on the website.

## 7. Audience & beachhead

| Segment                                                         | Job to be done                                              | Priority                                          |
| --------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------- |
| **Pixel storyteller** (RPG Maker/PICO-8/Aseprite alumni, 18–40) | "Finish a small RPG that looks like my childhood favorites" | **Beachhead**                                     |
| **Retro handheld owner** (Anbernic/Miyoo/Deck)                  | "Play new games on the device I own"                        | **Wedge** — after ARM gate                        |
| **Worldbuilder** (Roblox/Dreams/Core refugees)                  | "Make a world with friends"                                 | Growth (shared-play proof first)                  |
| **Educator / workshop**                                         | "Teach design with a free, safe, browser tool"              | Adoption/trust (needs curriculum pack)            |
| **Micro-indie** (2–5 people)                                    | "Ship a commercial pixel game faster"                       | Revenue later (needs license clarity)             |
| **Streamer/YouTuber**                                           | Novel content                                               | Amplifier (needs finishable, filmable cartridges) |

**Beachhead persona — "Sam, 31, retro RPG maker":** owns an RG353V + Steam Deck; half-finished
RPG Maker game from college; draws in Aseprite; intimidated by Godot, bored by RPG Maker's
stale look, fascinated by HD-2D. Sam needs in 30 minutes: a world that looks like the fantasy
(a real screenshot, not a gradient), one change that runs, a cartridge file they can keep, and a
next step small enough to finish. Sam is lost by: a manifest, a wizard with twelve choices, an
account gate, a fake checkout, or a demo link that 404s (see `games.json` source links).

**Flagship pick (decision needed):** Emberfall Haven is the current hero demo but its "duel" is
an instant flag-set with no combat and its federated portal only toasts. **Verdant Sanctum** is
the most complete _finishable_ original slice (real tactics victory, secret grotto gating,
exploration warp) — polish Verdant to "send to a friend" quality and make it the face; keep
Emberfall as the 20-second look reel. Whichever you pick, it must be a good _game_, not a tech
demo, and renamed/reframed IP probes (Balamb) must not be it.

## 8. Launch gates & sequence

A public launch multiplies whatever exists. Earn each gate.

### Gate 0 — Credible (before any public beta)

- [ ] Balamb demake + Aether/Mana franchise copy scrubbed from all public catalogs/`dist`; Credits page (Kenney CC0)
- [ ] One-page creator license published; `LICENSE` placeholder resolved; Tier-2 price/terms live or Tier-2 claims removed
- [ ] Store/Creator/Game-Store bodies + code stop faking orders/logins/publishes (banners alone are insufficient) — or surfaces leave nav
- [ ] Player-desktop bundled-game path fixed end-to-end (README ↔ code ↔ builder) + real download links + stated size
- [ ] Remix deep-link works (console card → Studio with package loaded + ribbon)
- [ ] Glossary shipped for real; one catalog source of truth generated; `docs/GLOSSARY.md` claim in status doc corrected
- [ ] Hero has real screenshot(s) + 20s loop; OG/canonical on homepage/console

### Gate 1 — Lovable (before inviting creators)

- [ ] Observed (not asserted): beginner makes a playable _modified_ cartridge in <30 min; 5/10 testers say "I want to keep going" unprompted
- [ ] New NPC intent verb proves the cross-asset pattern (§2.5)
- [ ] Validation on dirty buffers; export blocks on errors (or explicit override); one undo with labels
- [ ] AI panel health-checks providers (fallback reachable — see §9 bug) or AI leaves the default rail

### Gate 2 — Shareable (before growth marketing)

- [ ] Every cartridge: playable web link + embed + OG cover card + copy-link share
- [ ] "Made in Studio → Remix" lineage on console cards; creator profiles (minimal)
- [ ] Hub-lite gallery (free, no payments): upload `.pxz` → catalog entry with hash/size/genre

### Gate 3 — Publishable/commercial (before charging)

- [ ] Hub upload/versioning/takedown; payments + receipts/refunds/tax real; privacy/terms/DMCA published; support address with response promise
- [ ] ARM proof: one cartridge rendering _textured_ on RG353V-class hardware via PortMaster/SDL2, same file as web (requires replacing `stb_image` stub + closing the binding gaps for that cartridge's mode)

### Phases

| Phase                             | Weeks                       | Exit criteria                                                                                                                                                                                                                     |
| --------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Foundations**                | 0–6                         | Gate 0. A stranger opens the link, gets the promise in 10s, plays a demo, hits no lie. Record look/make videos from the real product.                                                                                             |
| **B. Closed alpha (50 creators)** | 6–10                        | Gate 1. 40%+ export in session 1; 10+ published worlds; top-10 friction list acted on; "Founding Cartographer" cohort with direct founder access                                                                                  |
| **C. Public beta + Hub-lite**     | 10–20                       | Gate 2. 500 WAU creators, 100+ gallery cartridges, D7 ≥25%, 10 cartridges played by 20+ players each. Release Pixozine #1 (curated bundle)                                                                                        |
| **D. Handheld wedge**             | overlaps C, after ARM proof | Gate 3 (ARM half). PortMaster package, 2–3 device-tested, one-page install, 60s "edit → export → play on handheld" video. Target: 10k handheld plays/downloads in 8 weeks; 5 creators who "came for the handheld, stayed to make" |
| **E. Shared-universe jam**        | ~6 wks after C/D            | One hub world (`pixospritz-festival` already exists as seed), 50+ zone entries, shared `.pxa`, every entry playable from one link — _after_ federated travel actually loads the other package                                     |
| **F. 1.0 + commercial**           | when Gate 3 met             | Commercial license launch, marketplace pilot (20 creators), Hub Pro. 10 paying seats before public monetization push                                                                                                              |

**Honest sequencing note:** the prior plans put the handheld wedge early. Fresh evidence
(texture stub, no SDL backend, 20/150 bindings, `tileset.c` JSON load returning false) says
the wedge is a _proof project_, not a campaign. Run it as Phase A engineering with a kill
criterion ("one textured cartridge on RG353V or we defer the campaign"), and meanwhile win the
web-cartridge story, which is true today.

## 9. The subtle-wins backlog (impact × effort, sequenced)

### Now — trust & front door (days–weeks)

1. **IP scrub** (§5.1). Highest legal ROI in the repo; mostly deletions.
2. **License decision + one-page promise** (§5.3). Blocks the pro segment entirely until done.
3. **Stop faking commerce:** remove offline "Order Confirmed/Email Receipt" generation, any-
   password login fallbacks (both surfaces), hardcoded publish listings. Keep preview banners;
   fix bodies to match.
4. **Remix link** (§4). One URL param + ribbon. The funnel's missing middle.
5. **AI health-check bug:** `isConfigured()` returns true for any keyless provider without
   probing (`ai-service.js:292-296`); the main panel never calls `checkLocalHealth()`, so the
   template-fallback banner is unreachable with the default (Ollama) provider and Generate
   fails only after the click. Probe on open; show "No local model detected — start from a
   template, or connect Ollama/LM Studio" with the already-built starter writes wired in.
   Also gate the rail tool on the existing-but-unused `isToolAvailable()`.
6. **Quest wiring:** `tested` after first rendered frame; `exported` also on SVRN-bundle
   export; cartridge-weight updates on both paths.
7. **Autotile default-on** when the tileset defines relations; default paint tile = first
   tileset entry, warn on dangling names at paint time.
8. **Hero media:** capture Emberfall/Verdant screenshots + 20s loop; add OG tags; fix
   SVG-as-PNG assets; one donation link.
9. **Desktop story:** fix bundled-game path trio; add downloads + size; rename Steam export
   honestly until it bundles.
10. **Docs canon:** pick `docs/creator/` as truth, point `docs/readme.md` at it, delete/redirect
    `docs/website/`, re-run `sync-docs.mjs`, fix `docs/README.md` case links (404s on
    GitHub/Linux), add the missing glossary, correct Tutorial 1's nonexistent template and
    GETTING_STARTED's JSON-edit step (or better: remove the step — spawn should be a map tool,
    not hand-edited JSON).

### Next — collapse intention→result (6–12 weeks)

11. **New NPC intent verb** (§2.5) → then New Room/Portal/Quest.
12. **Parse, don't guess:** inspector/catalog links from `asset-graph.js` + manifest/`src`
    fields; delete warns with _parsed_ referrers and cleans sidecars; make delete undoable.
13. **Validation on buffers:** debounced preflight over dirty docs feeding Problems + catalog
    badges + script lint; export blocks on errors.
14. **One undo:** per-document named history, visible buttons, `Ctrl+Z` predictable in every
    tool; wire `__PIXO_EDITOR__` dirty (currently always `false` — tabs store dirtiness in
    `dirtyPaths`, not `t.dirty`).
15. **Playtest truth:** fix flush race (await tool writes, not one microtask); allow `Ctrl+T`
    from Monaco/inputs; hot-reload map/tileset edits or restart-with-message; play-from-here
    already exists — surface it where the selected cell is.
16. **Packs into templates** (§2.3): wired turn-battle (losable), quest (pays out), shop,
    platformer helper. Delete demo `scripts/`≡`triggers/` duplicates.
17. **Scripting discoverability:** generated `pixos.d.ts` + LuaLS stubs + Monaco
    completion/hover; one async idiom; Mode Editor teardown + Monaco; `.pxsl` click opens
    Shader Editor.
18. **Session safety:** confirm before discarding dirty package on load; persist tabs/package
    reference across reload (or at minimum warn); Save All visible; autosave on by default
    with non-listening tools reporting themselves.

### Later — raise the ceiling

19. **Cartridge capacity meter** + export stamp ritual (§2.4).
20. **Workspace layouts that restore** + keyboard-resizable panels; bulk entity edit; find/
    replace project-wide (search exists, capped at 200 files/60 results — lift + cache).
21. **Sprite identity decision:** keep slicer/animator (honest, good) + Aseprite/Tiled/LDtk
    importers (absent in engine scope today — editor `AssetImportDialog` coverage notwithstanding,
    ship the import story or stop implying it); add a _small_ pixel pencil for touch-ups only
    if users ask. Align the two sprite scaffolds (384×512/96×128 vs 128×128/32×32).
22. **Federated travel** (fix universe contract mismatch, load other package, enforce transfer
    rules + namespace saves) → then the jam. **Authoritative server avatar path** (validated
    handler exists but `api.js` wires the bypassing one) before any multiplayer campaign.
    **Sandbox enforcement decision:** the designed boundary (worker, capability tiers) is real
    code but gameplay scripts run host-realm with full `pixos` — either wire the boundary for
    untrusted packages or document the trust model honestly ("`.pxz` scripts are trusted code,
    like mods"). Never claim sandboxed-by-default while bypassing it; C side likewise never
    calls `lua_sandbox_apply`.
23. **C parity burn-down** for the handheld cartridge profile: texture decoding (replace stub),
    `pixos` bindings the flagship uses, tileset JSON load, archive→zone load. Conformance
    subsets are honestly labelled in C tests — keep that honesty in marketing.

## 10. Community, loyalty & metrics

**Loyalty loop:** Discover a cartridge → Play instantly → Wonder "how?" → **Remix** → Make a
small change → Share → Belong (jam/showcase/Discord) → Return because the world grows. Every
step except Remix exists in some form; build Remix and the loop closes.

**Rituals/identity:** weekly Pixozine showcase (3–5 cartridges), monthly themed challenge,
quarterly shared-universe jam, seasonal hub-world canon; `.pxa` avatars + creator shelves;
"Cartographer" ranks (First Charter → Cartographer → Worldwright); played-on-handheld badges
(once true); a physical sticker/zine for the first hundred — surprisingly powerful, genuinely
cheap. **First 100 true fans:** hand-recruit from RPG Maker/PICO-8/pixel/handheld Discords,
name them (Founding Cartographers), play _their_ games, give direct founder access, ask each
for one friend when proud. 100 × 5 cartridges × 100 plays = 50,000 plays — a community, not a
vanity metric.

**North star:** weekly cartridges exported (captures making; correlates with everything
downstream). Funnel gates: Visit→Play >25% · Play load-success >80% · Player→Studio-open >10%
(needs Remix) · Studio→modify+playtest >40% · Session-1 export >25% (alpha 40%) · D7 ≥25% /
D30 ≥10% · second cartridge >30% · cartridges played by another person >50% · remixes/cartridge

> 0.2 · handheld downloads 10k/8wks post-proof-video · 10 paying seats before monetization push.
> Health: median time-to-first-export (<30 min target), top abandonment step (<20% anywhere),
> demo load failure ≈0, support/100 creators, Sean Ellis test ("would you be upset if PixoSpritz
> disappeared?") on the alpha cohort.

**Content pillars (pick three to sustain):** Made in PixoSpritz (showcases/interviews) · How
it's made (HD-2D techniques, portal graph, PixoScript snippets) · Build in public (founder
making a game _and_ the tool) · The handheld hour (only post-proof) · Worlds connect (jam
lore) · Craft of small games (finish-your-game advice). Channels: weekly devlog (home base/SEO),
biweekly YouTube (shorts 20–60s loops + long builds), Bluesky/Mastodon, Discord (inner circle),
itch.io page per release, Reddit only with real news (r/RPGMaker, r/SBCGaming post-proof,
r/gamedev), Hacker News once per phase for the technical story (spec, ARM parity, local-first).

**First 90 days (concrete):**

- **Weeks 1–2:** IP scrub; license decision; commerce fakery removed; hero screenshot/loop
  captured; flagship (Verdant) picked + "done" defined.
- **Weeks 3–4:** Remix link shipped; AI health gate; quest wiring; autotile/default-tile
  fixes; docs canon + glossary; analytics funnel instrumented.
- **Weeks 5–8:** New NPC vertical; validation-on-buffers; one-undo prototype; three proof
  videos recorded from real product; press kit + one-page license live; Verdant polished to
  "send to a friend."
- **Weeks 9–12:** 50 alpha creators recruited one-by-one; weekly prompts; two observed
  sessions; ship top-5 friction fixes; private showcase; go/no-go on public beta with evidence.
  In parallel (timeboxed): ARM proof spike — textured cartridge on RG353V or defer wedge.

## 11. Risks

| Risk                                             | L×I            | Mitigation                                                                                     |
| ------------------------------------------------ | -------------- | ---------------------------------------------------------------------------------------------- |
| IP claim from public FF8 demake / franchise copy | M×**Critical** | Scrub public bundle now (§5.1); private probes only; credits page                              |
| License ambiguity repels creators/pros           | H×H            | §5.3 this month; lawyer-blessed Tier 2                                                         |
| Handheld wedge marketed before runtime works     | H×H            | Proof-gated Phase D; web cartridge carries launch                                              |
| Solo scope/burnout (12 packages, 20+ tools)      | H×H            | Golden path only; packs>core features; say no to store/marketplace/co-op-authoring until gates |
| Fake-commerce trust collapse on launch post      | M×H            | Remove generators of fake orders/logins/publishes (§9.3)                                       |
| Naming/catalog fragmentation compounds           | H×M            | Glossary + banned-words lint + one generated catalog                                           |
| "HD-2D" borrowed-brand risk                      | M×M            | Owned descriptor publicly; descriptive use only                                                |
| AI dead-end embarrassment (looks ready, isn't)   | M×M            | Health gate + template fallback (§9.5); never lead with AI                                     |
| Sandbox over-claim → malicious `.pxz` incident   | M×H            | Honest trust model or wired boundary (§9.22)                                                   |
| Demo breaks at launch                            | M×H            | Golden-path E2E (open→playtest→export→console-load) in CI; known-issues page                   |

## 12. Decisions needed from the founder

1. **License:** move software/runtime off CC-BY-NC-SA to permissive + publish the one-page
   promise? _(Recommended: yes, before public beta.)_
2. **Flagship:** Verdant Sanctum (recommended — most finishable) or Emberfall as the face?
   And is Balamb demoted to private probe today?
3. **Beachhead:** pixel storyteller (recommended) with handheld wedge _after_ ARM proof —
   accept the re-sequencing, or fund the ARM spike first?
4. **Storefront:** prepared to run payments/tax/refunds/abuse — or does the store leave nav
   until Gate 3? _(Recommended: leave nav; Hub-lite gallery first.)_
5. **Openness:** fully open spec + permissive runtime, proprietary Studio? _(Recommended: yes.)_
6. **Identity:** studio-first, shared-worlds-next — confirm no co-op-authoring promises until
   shared _play_ (federated travel) is real.
7. **Runway/metric:** months available, and the one number that would mean "stop/pivot"?

---

## Appendix A — Evidence map (spot-verified refs)

- Front door / quest / coach / HelpHub: `packages/editor/src/app.jsx:454-459,5247-5334,5383-5399`;
  `onboarding/quest.js:11-16`; `shell/ToolCoach.jsx`; `onboarding/HelpHub.jsx:98-105`.
- Perspectives hide advanced tools: `shell/perspectives.js:15-74`; `shell/IconRail.jsx:220-227`.
- Rail arbitrary-file + scratch paths: `app.jsx:4077-4655` (scratch saves
  `cutscenes/new_scene.pxc` `app.jsx:4592-4617`).
- Heuristic catalog links: `shell/useAssetCatalog.js:328-418`; delete/orphans `app.jsx:4939-4957`.
- Three undos: `core/commands/commandBus.js`; `map-editor/UnifiedMapEditor.jsx` `pushHistory`;
  `tile-editor/undo-precedence.js`; discarded `canUndo` `app.jsx:829-845`.
- Validation split: live `app.jsx:1350-1439` vs preflight `core/validation/preflightValidator.js`.
- Export honesty: itch runtime manual `zip-manager/ExportDialog.jsx:190-204`; Steam guide
  `ExportDialog.jsx:205-240`; URL `app.jsx:927-946` + `svrn-publish/upload.js:63-96`.
- AI gate: `ai-generator/services/ai-service.js:292-296`; unused `isToolAvailable`
  `shell/toolRegistry.js:211-214`; fallback writes `ai-generator/index.jsx:451-499`.
- Scripting: `core-js/src/engine/scripting/PixoScriptLibrary.js` (~2,498 lines);
  `packages/script/src/lib/coroutine.ts:160-164` stub; snippet sniff
  `PixoScriptInterpreter.js:112-118`.
- Specs/runtime drift: `specs/PIXOZINE_FORMAT.md` §1 vs `core-js/src/engine/scene/zone.js:43-67,507-520`;
  universe contract `specs/src/universe.js` vs `PortalManager.js:61-98`; federated no-travel
  `PortalManager.js:166-178` + `AvatarManager.js:80-93`.
- Sandbox split: `script-policy.js` (designed) vs host-realm `PixoScriptInterpreter` +
  `script/src/index.ts` `new Function`; C `lua_sandbox_apply` never called
  (`core-c/src/scripting/lua_manager.c:472-482`).
- C/ARM blockers: `core-c/src/vendor/stb_image.h:47-54` magenta stub; ~20 bindings
  `lua_manager.c:412-449`; TODOs `move_sprite/sprite_dialogue:374-395`, `tileset.c:189`.
- Server authority bypass: validated `v2/zoneHandler.js:308-375` vs wired `v2/api.js:164-177`.
- Demos/packs/templates: `packages/demos/packs/` imported by zero demos/templates (grep);
  HP floors `aether-chronicles`/`skyward-citadel` setups; `portals=[]` in Balamb/Skyward/
  templates; byte-identical `scripts/`≡`triggers/` in emberfall/verdant/aether/skyward.
- Website trust/IP/SEO: `index.html:146,156,161,172,262-264,280-303,342`; `store.html:38-51`;
  `js/ecosystem.js:485-559,601-647,766-783`; `creator.html:54,93-105`;
  `catalog.json:11,24-27`; console demo creds `packages/console/src/App.jsx:827,848`;
  no OG/sitemap (grep); docs render `packages/website/docs.html:123,159`.
- Desktop path: `packages/player-desktop/README.md:11` vs `main.cjs:32-43` vs
  `electron-builder.json:3`.
- Licensing: `LICENSE:28-33` placeholder + draft notice; site claims `index.html:282,301-303`.

## Appendix B — Glossary worth shipping (for real this time)

PixoSpritz (platform) · PixoSpritz Studio (editor) · Spritz `.pxz` (file; "cartridge" is the
marketing metaphor) · PixoSpritz Console (web player) · PixoSpritz Player (desktop/handheld) ·
PixoSpritz Hub (online home, when live) · Pixozine (curated cartridge collection/zine) ·
PixoScript `.pxs` · SpritzCut `.pxc` · Zone/Map · Mode · Tileset/Tile. Enforce in UI, docs,
templates, marketing, errors, filenames. One column, everywhere.

---

**The bet, in one paragraph:** PixoSpritz has a genuine technical artifact (one cartridge every
screen), an emotional aesthetic (layered pixel worlds), and a social vision (worlds that
connect). Its market is not "everyone who wants to make a game" — it is the thousands of pixel
storytellers who want to finish one small, beautiful thing and carry it in their pocket. Win a
hundred of them deeply: a workshop that teaches by doing, a remix button that turns players
into authors, a license that respects ownership, and public surfaces that never claim one inch
more than the code delivers. The market is a consequence of that community — not the other way
around.
