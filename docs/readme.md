# PixoSpritz Documentation Index

Welcome to the authoritative documentation for the **PixoSpritz** game engine, editor studio, and `.pxz` Spritz format.

## Getting Started & Creator Docs

- [Getting Started Guide](GETTING_STARTED.md): Create a spritz, paint a zone, wire NPCs and portals, and playtest in minutes.
- [Canonical Glossary](GLOSSARY.md): One-noun-per-concept vocabulary and documentation source-of-truth conventions.
- [Mental Models](creator/MENTAL_MODELS.md): How zones, portals, modes, the State Database, and `.pxa` avatars fit together.
- [Studio IDE Guide](creator/STUDIO_IDE.md): Walkthrough of the Studio Workspaces (`World | Tiles | Chars | Story | Systems | UI | Code`), Map Editor, Sprite/Tileset/3D Block Editors, Cutscene Director, RPG Database, VFX, and Shader Editors.
- [Zones, Maps & Portals](creator/ZONES_AND_PORTALS.md): Sculpt 2.5D/3D zones, link portals on the World graph, and configure `pxz://` federated portals.
- [PixoScript Guide](creator/PIXOSCRIPT_GUIDE.md): Creator guide to `.pxs` triggers, State DB flags, dialogue, and mode hooks.
- [Cutscenes & Pixel-Art VFX](creator/CUTSCENES_AND_VFX.md): Direct SpritzCut 2.0 (`.pxc`) timelines and dual-buffer pixel-art VFX.
- [Multiplayer & Live Sessions](creator/MULTIPLAYER_GUIDE.md): Configure `manifest.network`, run `pixospritz-server`, and sync avatars and co-op events.
- [Desktop Suite & Offline Mode](creator/DESKTOP_AND_OFFLINE.md): Use PixoSpritz Studio + Console Player offline with no account required.
- [Modding & `.pxpack` Asset Packs](creator/MODDING_AND_PACKS.md): Remix `.pxz` worlds, import `.pxpack` bundles, and publish free games to the Game Gallery.
- [Creator Economy & Payout Mechanics](creator/CREATOR_ECONOMY.md): 90/10 revenue split, `.pxz`/`.pxpack` publishing, Stripe Checkout/Connect payouts, download tokens, and refunds.
- [Creator Tutorials](creator/TUTORIALS.md): Step-by-step project walkthroughs from first zone to multiplayer and BYOC avatars.
- [Creator FAQ](creator/FAQ.md): Licensing, platforms, desktop packaging, and scripting overview.
- [Core Engine Internals (`core-js`)](internal/CORE_JS_INTERNALS.md): `GLEngine`, `SpritzPlayer`, rendering, world, audio, physics, cutscenes, and networking.
- [Local-First AI Generator](specifications/ai-generator-local-first.md): Using local Ollama, llama.cpp, or LM Studio (or opt-in cloud models) inside the Code workspace.

## Formats & Specifications

- [Specifications Index](specifications/README.md): Canonical `.pxz` Spritz archive specification and JSON schemas (`packages/specs`).
- [SpritzCut DSL (`.pxc`) Reference](specifications/cutscenes.md): Cutscene syntax for characters, portraits, backdrops, dialogue, cut-ins, transitions, and audio.

## Scripting (PixoScript / Lua)

- [PixoScript Engine API Reference](scripting/PIXOSCRIPT_REFERENCE.md): `pixos.*` runtime API, mode lifecycles (`setup.pxs`, `update.pxs`, `teardown.pxs`), 2.5HD tactical camera, Geo Chains, and sandbox rules.
- [PixoScript Standard Library](scripting/stdlib.md): Lua base, math, string, table, coroutine, debug, and sandboxed modules.

## Internal Engineering & Architecture

- [Internal Engineering Docs](internal/README.md): Monorepo architecture, `core-js` internals, Studio architecture, cross-platform parity, and contributor workflows.
- [Code & Documentation Conventions](CONVENTIONS.md): Module layout, barrel files, JSDoc standards, and service registration conventions.
- [Cross-Platform Engine Parity (JS / C / ARM)](internal/CROSS_PLATFORM_PARITY.md): Spec alignment between WebGL2 (`packages/core-js`) and native C/OpenGL (`packages/core-c`).
- [Package Architecture Summary](./PACKAGES.md): Overview of every package in the monorepo.
- [Contribution Guide](internal/CONTRIBUTING.md): Workflow, linting, testing, and verification expectations.
