# AI Generator — Local-First Architecture

The AI asset generator (`packages/editor/src/tools/ai-generator/`) is a local-first, optional studio tool integrated under the **Code** workspace. It has no hard dependency from the rest of the editor shell and requires no API keys, accounts, or subscriptions in its default configuration.

## Provider Layer (`services/aiService.js`)

Providers are organized into two groups:

- **Local (default):** Ollama, llama.cpp server, and LM Studio. All speak OpenAI-compatible chat APIs (`/v1/chat/completions`, `/v1/models`). The default provider is **Ollama** at `http://localhost:11434`. Local providers need no API key, and `isConfigured()` returns `true` for them.
- **Cloud (opt-in, advanced):** OpenAI, Anthropic, Google, and Custom endpoints. Cloud providers require the user's own API key or subscription; PixoSpritz stores keys only in local configuration.

Key exports:

- `PROVIDER_META`: per-provider label, group, key requirement, default endpoint, chat/health paths, and description.
- `getLocalBaseUrl()`: per-provider endpoint resolution with user override.
- `checkLocalHealth()`: non-throwing check returning `{ ok, models, error }`.
- `localChatCompletion()`: OpenAI-compatible POST with best-effort `response_format: { type: 'json_object' }` for providers that support it.
- `localGenerateImage()` / `generateImage()` / `generateAudio()`: routes through the configured local image/TTS endpoint (SD- or TTS-compatible server) when set, falling back to a configured cloud provider or returning a "not configured" error.

## Hardware Profiler & Specialist Model Catalog

`services/hardwareProfiler.js`:

- `profileHardware(env)`: non-throwing hardware probe. On Node it reads `os.totalmem()` and `os.cpus()` (via injectable `env.nodeOs` for tests); in browsers it inspects `navigator.hardwareConcurrency`, `navigator.deviceMemory`, `performance.memory`, and `navigator.gpu`. Unknown values default to the conservative tier.
- `tierForHardware({ ramGB, discreteGpu })`: maps to `small` (<=8 GB), `medium` (16 GB), or `large` (32 GB+ or discrete GPU).

`services/modelCatalog.js` & `services/localModelManager.js`:

- `MODEL_CATALOG`: curated small-purpose local models across 13 game-creation `TASK_DOMAINS` (`orchestrator`, `story`, `dialogue`, `code`, `level_design`, `config`, `network`, `sprites`, `overlays`, `3d_objects`, `tts`, `sfx`, `music`).
- `recommendSpecialistSuite(profile, ramBudgetGB = 16)`: selects a specialist suite where each individual model stays <= 5.8 GB RAM, using sequential single-model swapping via `LocalModelManager.prepareForModel()` to keep peak active RAM under 16 GB.
- `tools/local-ai/local-ai-server.mjs` (`npm run start:local-ai`): zero-dependency local sidecar HTTP server (`:11435`) and CLI (`--status`, `--pull-suite`) enforcing `LocalRamGuard` and routing chat, image, audio, and 3D requests, falling back to built-in procedural synthesizers (`services/proceduralGenerators.js`: valid `.glb` meshes, `map.json`, aligned sprite overlay sheets, `network.json`, character builds, and WAV SFX/BGM).

## Tool Layer (`services/aiTools.js`)

Generation capabilities are registered as structured tools with `name`, `description`, `inputSchema` (JSON Schema), and `handler`. `validateToolArgs` enforces required fields, primitive types, and enums before execution; `runTool(name, args, ctx)` returns a uniform `{ ok, tool, result | error }` envelope and never throws.

Registered tools include `bake_3d_sprite`, `generate_sprite`, `generate_sprite_config`, `generate_spritesheet_image`, `generate_portrait`, `generate_tileset`, `generate_audio`, `generate_script`, `generate_cutscene`, `create_spritz_scaffold`, `list_project_assets`, plus specialist tools `generate_story_arc`, `generate_dialogue`, `generate_map_level`, `generate_3d_object`, `generate_overlay_sheet`, `generate_character_build`, `generate_sfx`, `generate_music`, `generate_network_config`, and `generate_game_config`.

`services/assetOrchestrator.js` dispatches through `runTool` via `this.callTool(name, args, onRetry)` rather than calling generator functions directly. Orchestration (retries, file writing, progress) stays in the orchestrator while model interaction goes through the tool registry.

## Context Assembler (`services/contextAssembler.js`)

`assembleContext({ includeCurrentFile, includeProject, includeAssets, currentDocument, projectRepository, manifest, selection })` builds a budgeted structured context:

- File content is capped at 8k chars, asset listings at 120 entries, manifest at 4k chars, and total summary at 12k chars, with truncations noted in the output.
- `describeInclusion()` renders a human-readable summary (for example, `"current file + assets"`) so the UI displays what the model receives.

## UI (`index.jsx`, `SetupPanel.jsx`)

- **Setup** tab: provider picker (local group default, cloud group labeled as advanced), per-provider endpoint/key fields, connection check with detected model list, hardware tier card with recommended models and text-model override, and explicit context toggles (current file, project listing, assets).
- `handleGenerate` assembles context once per run according to the active toggles and passes it to both orchestrators.

## Tests

Unit tests live under `packages/editor/src/tools/ai-generator/services/__tests__/`: `hardwareProfiler.test.js`, `aiTools.test.js`, and `contextAssembler.test.js`. Run with `npx vitest run packages/editor/src/tools/ai-generator`.
