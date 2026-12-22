# Local-First AI Studio Guide

The **AI Asset Studio** is a local-first, optional assistant built into PixoSpritz Studio under the **Code** workspace. It requires no accounts, subscriptions, or cloud API keys in its default setup — everything can run on your own machine or fall back to built-in procedural generators.

## Supported Providers

- **Local (default):** **Ollama**, **llama.cpp server**, and **LM Studio** (all via OpenAI-compatible endpoints). Local providers require no API key and keep your project assets private on your machine.
- **Cloud (opt-in, advanced):** OpenAI, Anthropic, Google, and custom OpenAI-compatible endpoints. Cloud keys are stored only in your local browser/app settings and never sent to PixoSpritz servers.

## Hardware Tiers & Specialist Models

Studio automatically profiles available memory and GPU support to recommend an appropriate local model suite:

- **Small tier (≤ 8 GB RAM):** Lightweight quantized models for dialogue, PixoScript, and JSON data generation.
- **Medium tier (16 GB RAM):** Sequential single-model swapping across specialist tasks (story, dialogue, PixoScript, level design, sprites, overlays, 3D props, and audio) while staying under a 16 GB RAM budget.
- **Large tier (32 GB+ or discrete GPU):** Higher-capacity models for rapid multi-step asset generation.

When no local image, 3D, or audio model is running, Studio automatically falls back to built-in procedural synthesizers to generate valid `.glb` props, starter `map.json` layouts, aligned sprite overlay sheets, character sheets, and `.wav` SFX/BGM.

## Available Studio Generation Tools

The AI Studio produces standard PixoSpritz cartridge assets directly inside your open project:

- **World & Design:** `map.json` layouts, tilesets, `network.json`, and game database tables.
- **Characters & Art:** Sprite sheets, character JSON sheets, modular overlay sheets, portraits, and 3D `.glb` props.
- **Story & Code:** PixoScript (`.pxs`) triggers/modes, SpritzCut (`.pxc`) cutscenes, story arcs, and dialogue trees.
- **Audio:** Procedural or model-synthesized `.wav` sound effects and music loops.

## Project Context Controls

In the **Setup** tab, you explicitly control what the assistant can read before generating:

- **Current File** — includes the active tab you are editing.
- **Project Structure** — includes your `manifest.json` and cartridge layout.
- **Asset Catalog** — includes names and paths of existing sprites, maps, audio, and scripts so generated files link cleanly.
