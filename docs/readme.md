# PixoSpritz Documentation Index

Welcome to the authoritative documentation for the **PixoSpritz** game engine, editor studio, and `.pxz` / Pixozine format.

## Getting Started & Editor

- [Getting Started Guide](GETTING_STARTED.md) — Create a package, paint a zone, wire NPCs and portals, and run your game in under 10 minutes.
- [Editor Guide](website/EDITOR_GUIDE.md) — Complete walkthrough of the Studio Perspectives (`World | Story | Craft | Code`), Map Editor, Sprite/Tileset/3D Block Editors, Cutscene Director, RPG Database, VFX & Shader Editors.
- [Tutorials](website/TUTORIALS.md) — Step-by-step project tutorials from first zone to published `.pxz`.
- [FAQ](website/FAQ.md) — Licensing, platforms, desktop packaging, and scripting overview.
- [Core JavaScript API Reference](website/00-pixospritz-api.md) — `GLEngine`, `SpritzPlayer`, rendering, world, audio, physics, cutscenes, and networking.
- [Local-First AI Generator](ai-generator-local-first.md) — Using local Ollama / llama.cpp / LM Studio or opt-in cloud models inside the Code perspective.

## Formats & Specifications

- [Specifications Index](specifications/README.md) — Canonical `.pxz` / Pixozine archive specification and JSON schemas (`packages/specs`).
- [SpritzCut DSL (`.pxc`) Reference](specifications/cutscenes.md) — Cutscene syntax for characters, portraits, backdrops, dialogue, cut-ins, transitions, and audio.

## Scripting (PixoScript / Lua)

- [PixoScript Engine API Reference](scripting/PIXOSCRIPT_REFERENCE.md) — `pixos.*` runtime API, mode lifecycles (`setup.pxs`, `update.pxs`, `teardown.pxs`), HD-2D tactical camera, Geo Chains, and sandbox rules.
- [PixoScript Standard Library](scripting/stdlib.md) — Lua base, math, string, table, coroutine, debug, and sandboxed modules.

## Architecture, Parity & Contributing

- [Cross-Platform Engine Parity (JS / C / ARM)](arm/cross-platform-parity.md) — Spec alignment between WebGL2 (`packages/core-js`) and native C/OpenGL (`packages/core-c`).
- [Package Architecture Summary](../packages/SUMMARY.md) — Overview of every package in the monorepo.
- [Contribution Guide](contributions/Readme.md) — Workflow, linting, testing, and PR expectations.
- [Editor UX Audit Archive](audits/EDITOR_UX_AUDIT.md) — Historical UX assessment and Phase 1–3 implementation status.
