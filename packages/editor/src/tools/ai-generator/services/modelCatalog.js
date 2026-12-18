/**
 * ---------------------------------------------------------------
 *            AI Generator - Local Model Catalog
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 *
 * Curated small-purposed local offline models per task domain and
 * hardware tier, engineered to run inside <= 16 GB total system RAM
 * via sequential single-specialist model loading/unloading.
 */

import { HARDWARE_TIERS } from './hardwareProfiler.js';

export const TASK_DOMAINS = [
  { id: 'orchestrator', label: 'Orchestrator & Planning', modality: 'text' },
  { id: 'story', label: 'Story, Narrative & Plot', modality: 'text' },
  { id: 'dialogue', label: 'Dialogue & Cutscenes', modality: 'text' },
  { id: 'code', label: 'PixoScript & Shaders', modality: 'text' },
  { id: 'level_design', label: 'Map & Level Design', modality: 'text' },
  { id: 'config', label: 'RPG DB, Items & Config', modality: 'text' },
  { id: 'network', label: 'Multiplayer & Network Config', modality: 'text' },
  { id: 'sprites', label: 'Sprites & Tilesets (2D)', modality: 'image' },
  { id: 'overlays', label: 'Modular Overlays & Outfits', modality: 'image' },
  { id: '3d_objects', label: '3D Objects (.glb)', modality: '3d' },
  { id: 'tts', label: 'Voice / Dialogue TTS', modality: 'audio' },
  { id: 'sfx', label: 'Sound Effects (SFX)', modality: 'audio' },
  { id: 'music', label: 'Background Music (BGM)', modality: 'audio' },
];

export const MODEL_CATALOG = [
  // ---- Text: Orchestrator / Planning / Config / Network ----
  {
    id: 'qwen2.5:3b',
    modality: 'text',
    tasks: ['orchestrator', 'config', 'network', 'level_design'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'ollama',
    ref: 'ollama pull qwen2.5:3b',
    params: '3B (Q4_K_M)',
    ramGB: 2.2,
    diskGB: 1.9,
    why: 'Fast JSON/schema planner and config orchestrator; runs smoothly in ~2.2 GB RAM.',
  },
  {
    id: 'phi4-mini',
    modality: 'text',
    tasks: ['orchestrator', 'config', 'level_design'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'ollama',
    ref: 'ollama pull phi4-mini',
    params: '3.8B (Q4_K_M)',
    ramGB: 2.6,
    diskGB: 2.5,
    why: 'Compact reasoning specialist for structured level layouts and RPG database balancing.',
  },
  {
    id: 'qwen2.5:7b',
    modality: 'text',
    tasks: ['orchestrator', 'config', 'network', 'level_design'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'ollama',
    ref: 'ollama pull qwen2.5:7b',
    params: '7B (Q4_K_M)',
    ramGB: 5.2,
    diskGB: 4.7,
    why: 'High-accuracy multi-step orchestrator & schema generator within 16 GB RAM budget.',
  },
  {
    id: 'qwen2.5:14b',
    modality: 'text',
    tasks: ['orchestrator', 'config', 'level_design'],
    tier: HARDWARE_TIERS.LARGE,
    provider: 'ollama',
    ref: 'ollama pull qwen2.5:14b',
    params: '14B (Q4_K_M)',
    ramGB: 9.8,
    diskGB: 9.0,
    why: 'Deepest local planning and schema adherence when 32 GB+ or discrete GPU is available.',
  },

  // ---- Text: Code / PixoScript / Shaders ----
  {
    id: 'qwen2.5-coder:3b',
    modality: 'text',
    tasks: ['code', 'network'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'ollama',
    ref: 'ollama pull qwen2.5-coder:3b',
    params: '3B (Q4_K_M)',
    ramGB: 2.2,
    diskGB: 1.9,
    why: 'Tiny Lua/PixoScript and GLSL shader specialist; ~2.2 GB RAM footprint.',
  },
  {
    id: 'qwen2.5-coder:7b',
    modality: 'text',
    tasks: ['code', 'network'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'ollama',
    ref: 'ollama pull qwen2.5-coder:7b',
    params: '7B (Q4_K_M)',
    ramGB: 5.2,
    diskGB: 4.7,
    why: 'Sharp Lua/PixoScript, shader, and WebSocket network handler generation on 16 GB RAM.',
  },

  // ---- Text: Story / Narrative / Plot / Dialogue ----
  {
    id: 'gemma3:4b',
    modality: 'text',
    tasks: ['story', 'dialogue'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'ollama',
    ref: 'ollama pull gemma3:4b',
    params: '4B (Q4_K_M)',
    ramGB: 3.3,
    diskGB: 3.0,
    why: 'Expressive story arcs, quests, and character dialogue in ~3.3 GB RAM.',
  },
  {
    id: 'llama3.1:8b',
    modality: 'text',
    tasks: ['story', 'dialogue', 'orchestrator'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'ollama',
    ref: 'ollama pull llama3.1:8b',
    params: '8B (Q4_K_M)',
    ramGB: 5.8,
    diskGB: 4.9,
    why: 'Rich branching narrative, lore, and dialogue voice while staying well under 16 GB.',
  },
  {
    id: 'mistral:7b',
    modality: 'text',
    tasks: ['story', 'dialogue'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'ollama',
    ref: 'ollama pull mistral:7b',
    params: '7B (Q4_K_M)',
    ramGB: 4.8,
    diskGB: 4.1,
    why: 'Fast, punchy narrative pacing and RPG cutscene script writer.',
  },

  // ---- Image: Sprites / Overlays / Tilesets ----
  {
    id: 'sd15-pixelart',
    modality: 'image',
    tasks: ['sprites', 'overlays'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'local-sd',
    ref: 'sd15-pixelart (ComfyUI / Local Sidecar)',
    params: '~1B UNet (fp16)',
    ramGB: 2.8,
    diskGB: 2.1,
    why: 'Lightweight pixel-art sprite, tileset, and outfit overlay generator (~2.8 GB RAM).',
    endpointHint: 'Runs via Local Sidecar (:11435) or ComfyUI / SD WebUI endpoint.',
  },
  {
    id: 'sdxl-turbo',
    modality: 'image',
    tasks: ['sprites', 'overlays'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'local-sd',
    ref: 'sdxl-turbo (ComfyUI / Local Sidecar)',
    params: '~3.5B UNet (4-step)',
    ramGB: 5.5,
    diskGB: 6.5,
    why: '4-step fast backdrops, portraits, and detailed overlay sheets inside 16 GB RAM.',
    endpointHint: 'Runs via Local Sidecar (:11435) or ComfyUI / SD WebUI endpoint.',
  },
  {
    id: 'sdxl-base',
    modality: 'image',
    tasks: ['sprites', 'overlays'],
    tier: HARDWARE_TIERS.LARGE,
    provider: 'local-sd',
    ref: 'sdxl-base + refiner',
    params: '~6.6B total',
    ramGB: 10.5,
    diskGB: 13.0,
    why: 'Highest fidelity local image pipeline when 32 GB+ or discrete GPU is present.',
    endpointHint: 'Configure a local SD-compatible image endpoint in AI settings.',
  },
  {
    id: 'procedural-pixel',
    modality: 'image',
    tasks: ['sprites', 'overlays'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'builtin',
    ref: 'Built-in deterministic pixel & overlay synthesizer',
    params: '0B (procedural)',
    ramGB: 0,
    diskGB: 0,
    why: 'Zero-download, 0 MB RAM deterministic fallback for aligned overlay sheets & tiles.',
  },

  // ---- 3D Objects (.glb) ----
  {
    id: 'shap-e-small',
    modality: '3d',
    tasks: ['3d_objects'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'local-sidecar',
    ref: 'shap-e-small (Local Sidecar)',
    params: '~300M',
    ramGB: 2.5,
    diskGB: 1.4,
    why: 'Compact text-to-3D prop/weapon generator exporting .glb for the 3D Sprite Baker.',
    endpointHint: 'Managed by Local Sidecar (:11435); falls back to procedural .glb.',
  },
  {
    id: 'triposr-mini',
    modality: '3d',
    tasks: ['3d_objects'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'local-sidecar',
    ref: 'triposr-mini (Local Sidecar)',
    params: '~1.1B',
    ramGB: 3.8,
    diskGB: 2.2,
    why: 'Fast single-image/concept to 3D .glb mesh reconstruction in <= 4 GB RAM.',
    endpointHint: 'Managed by Local Sidecar (:11435); falls back to procedural .glb.',
  },
  {
    id: 'procedural-glb',
    modality: '3d',
    tasks: ['3d_objects'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'builtin',
    ref: 'Built-in procedural GLB mesh synthesizer',
    params: '0B (procedural)',
    ramGB: 0,
    diskGB: 0,
    why: 'Instant 0 MB RAM parametric GLB generator (weapons, hats, capes, props) ready to bake.',
  },

  // ---- Audio: TTS / SFX / Music ----
  {
    id: 'piper-voice',
    modality: 'audio',
    tasks: ['tts'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'local-tts',
    ref: 'piper-en_US-lessac-medium',
    params: '~110M ONNX',
    ramGB: 0.15,
    diskGB: 0.06,
    why: 'Ultra-fast offline neural dialogue voice in ~150 MB RAM.',
    endpointHint: 'Runs via Local Sidecar (:11435) or Piper TTS server.',
  },
  {
    id: 'kokoro-82m',
    modality: 'audio',
    tasks: ['tts'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'local-tts',
    ref: 'kokoro-82m',
    params: '82M',
    ramGB: 0.35,
    diskGB: 0.32,
    why: 'Expressive multi-voice character speech in ~350 MB RAM.',
    endpointHint: 'Runs via Local Sidecar (:11435) or local TTS endpoint.',
  },
  {
    id: 'audiogen-small',
    modality: 'audio',
    tasks: ['sfx'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'local-sidecar',
    ref: 'audiogen-small (450M)',
    params: '450M',
    ramGB: 1.8,
    diskGB: 1.6,
    why: 'Offline neural sound-effect generator (footsteps, swords, magic) in ~1.8 GB RAM.',
    endpointHint: 'Managed by Local Sidecar (:11435); falls back to built-in WAV synth.',
  },
  {
    id: 'musicgen-small',
    modality: 'audio',
    tasks: ['music'],
    tier: HARDWARE_TIERS.MEDIUM,
    provider: 'local-sidecar',
    ref: 'musicgen-small (300M)',
    params: '300M',
    ramGB: 2.2,
    diskGB: 1.9,
    why: 'Offline looping BGM composer (town, dungeon, boss themes) in ~2.2 GB RAM.',
    endpointHint: 'Managed by Local Sidecar (:11435); falls back to built-in chiptune score synth.',
  },
  {
    id: 'xtts-v2',
    modality: 'audio',
    tasks: ['tts'],
    tier: HARDWARE_TIERS.LARGE,
    provider: 'local-tts',
    ref: 'Coqui XTTS-v2 server',
    params: '~500M',
    ramGB: 3.2,
    diskGB: 2.0,
    why: 'Voice cloning and multilingual TTS when VRAM/RAM headroom allows.',
    endpointHint: 'Configure a local TTS endpoint in AI settings.',
  },
  {
    id: 'procedural-synth',
    modality: 'audio',
    tasks: ['sfx', 'music'],
    tier: HARDWARE_TIERS.SMALL,
    provider: 'builtin',
    ref: 'Built-in deterministic WAV SFX & Score synthesizer',
    params: '0B (procedural)',
    ramGB: 0,
    diskGB: 0,
    why: 'Zero-RAM instant offline WAV sound effects & seamless looping BGM.',
  },
];

/**
 * Models for a tier + modality, ordered with the tier default first.
 * Falls back to the nearest lower tier when a tier has no entry.
 * @param {*} tier - Tier.
 * @param {*} modality - Modality.
 * @returns {Array<any>}
 */
export function modelsForTier(tier, modality) {
  const order = [HARDWARE_TIERS.SMALL, HARDWARE_TIERS.MEDIUM, HARDWARE_TIERS.LARGE];
  const idx = order.indexOf(tier);
  const start = idx >= 0 ? idx : 0;
  for (let i = start; i >= 0; i--) {
    const found = MODEL_CATALOG.filter(m => m.tier === order[i] && m.modality === modality);
    if (found.length > 0) return found;
  }
  return [];
}

/**
 * Returns candidate models for a specialist task domain within a RAM ceiling.
 * @param {string} task
 * @param {number} [maxRamGB=16]
 * @returns {Array<object>}
 */
export function getModelsForTask(task, maxRamGB = 16) {
  const cap = Number(maxRamGB) || 16;
  return MODEL_CATALOG.filter(
    m => Array.isArray(m.tasks) && m.tasks.includes(task) && (m.ramGB ?? 0) <= cap
  ).sort((a, b) => (b.ramGB ?? 0) - (a.ramGB ?? 0));
}

/**
 * Recommended default models for a hardware profile (preserving legacy shape).
 * @param {object} profile - from profileHardware()
 * @returns {object} { text, image, audio, tier }
 */
export function recommendModels(profile) {
  const tier = profile?.tier ?? HARDWARE_TIERS.SMALL;
  return {
    text: modelsForTier(tier, 'text')[0] ?? null,
    image: modelsForTier(tier, 'image')[0] ?? null,
    audio: modelsForTier(tier, 'audio')[0] ?? null,
    tier,
  };
}

/**
 * Recommends a complete multi-specialist suite tailored to fit inside `ramBudgetGB`
 * (default 16 GB) using sequential single-model swapping so peak active RAM never
 * exceeds the user's machine budget.
 * @param {object} [profile]
 * @param {number} [ramBudgetGB=16]
 * @returns {{ ramBudgetGB: number, singleModelCapGB: number, peakActiveRamGB: number, totalDiskGB: number, byTask: object }}
 */
export function recommendSpecialistSuite(profile = null, ramBudgetGB = 16) {
  const detectedRam = profile?.ramGB;
  const budget = Math.max(
    4,
    Math.min(
      Number(ramBudgetGB) || 16,
      typeof detectedRam === 'number' && detectedRam > 0 ? detectedRam : 16
    )
  );
  // Reserve OS + Editor/Browser headroom (~55% of budget, min 4.5 GB) so peak active
  // specialist RAM stays comfortably <= 6 GB on a 16 GB machine.
  const singleModelCap =
    budget <= 8 ? 3.5 : budget <= 16 ? Math.min(6.5, budget - 6.0) : Math.max(8.0, budget - 6.0);

  const byTask = {};
  const uniqueModels = new Map();
  let peakActiveRamGB = 0;

  for (const domain of TASK_DOMAINS) {
    const candidates = getModelsForTask(domain.id, singleModelCap).filter(
      m => m.provider !== 'builtin'
    );
    const chosen = candidates[0] || getModelsForTask(domain.id, budget)[0] || MODEL_CATALOG[0];
    byTask[domain.id] = chosen;
    if (chosen) {
      uniqueModels.set(chosen.id, chosen);
      if ((chosen.ramGB ?? 0) > peakActiveRamGB) {
        peakActiveRamGB = chosen.ramGB ?? 0;
      }
    }
  }

  let totalDiskGB = 0;
  for (const m of uniqueModels.values()) {
    totalDiskGB += m.diskGB ?? 0;
  }

  return {
    ramBudgetGB: budget,
    singleModelCapGB: Math.round(singleModelCap * 10) / 10,
    peakActiveRamGB: Math.round(peakActiveRamGB * 10) / 10,
    totalDiskGB: Math.round(totalDiskGB * 10) / 10,
    byTask,
  };
}

/**
 * Gets model by ID.
 * @param {string} id - ID.
 * @returns {*|null}
 */
export function getModelById(id) {
  return MODEL_CATALOG.find(m => m.id === id) ?? null;
}
