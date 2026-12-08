# PixoSpritz Local AI Sidecar (<= 16 GB RAM)

Zero-dependency local model router and RAM-budget manager for offline game creation in PixoSpritz Studio.

## Quick Start

```bash
# Check hardware budget and recommended <= 16 GB specialist suite
node tools/local-ai/local-ai-server.mjs --status

# Start the local AI sidecar on http://127.0.0.1:11435
npm run start:local-ai

# Pull the full <= 16 GB Ollama specialist suite (text/story/code/config)
node tools/local-ai/local-ai-server.mjs --pull-suite
```

## Optional Local Media Backends

Set environment variables before starting the sidecar if you run local media servers:

- `OLLAMA_HOST=http://localhost:11434`
- `LOCAL_SD_URL=http://localhost:7860/v1/images/generations` (ComfyUI / Automatic1111)
- `LOCAL_TTS_URL=http://localhost:8000/v1/audio/speech` (Piper / Kokoro)
- `LOCAL_3D_URL=http://localhost:8090/v1/3d/generations` (TripoSR / Shap-E)

When a media server is not running, PixoSpritz automatically falls back to its built-in 0 MB RAM procedural generators (GLB 3D meshes, WAV SFX & looping BGM scores, compatible sprite overlay sheets, and maps).
