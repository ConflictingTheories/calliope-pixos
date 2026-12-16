/**
 * ---------------------------------------------------------------
 *                AI Generator - Services Index
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Central export point for all AI generator services.
 */

// Core AI service (local-first: Ollama / llama.cpp / LM Studio default,
// cloud providers opt-in)
export { AIService, aiService, AI_PROVIDERS, PROVIDER_META } from './aiService.js';

// Hardware profiler + local model catalog
export {
  profileHardware,
  tierForHardware,
  HARDWARE_TIERS,
  TIER_LABELS,
} from './hardwareProfiler.js';
export {
  MODEL_CATALOG,
  TASK_DOMAINS,
  modelsForTier,
  getModelsForTask,
  recommendModels,
  recommendSpecialistSuite,
  getModelById,
} from './modelCatalog.js';
export {
  LocalModelManager,
  localModelManager,
  DEFAULT_OLLAMA_URL,
  DEFAULT_SIDECAR_URL,
} from './localModelManager.js';
export {
  generateProceduralGlb,
  generateProceduralMap,
  generateProceduralOverlaySheet,
  generateNetworkConfig,
  generateCharacterBuildOffline,
} from './proceduralGenerators.js';

// MCP-style tool layer
export { AI_TOOLS, getTool, listTools, runTool, validateToolArgs } from './aiTools.js';

// Context assembler (user-controlled project context)
export { assembleContext, describeInclusion, CONTEXT_BUDGETS } from './contextAssembler.js';

// Prompt analysis
export { analyzePrompt, ASSET_TYPES, DIRECTIONS, SPRITE_PRESETS } from './promptAnalyzer.js';

// Image generation
export {
  generatePortrait,
  generateSpritesheet,
  generateSpriteFrame,
  generateTileset,
  generateEffect,
  generateBackdrop,
  base64ToBlob,
  resizeImage,
  extractRegion,
  composeSpritesheet,
} from './imageGenerator.js';

// Audio generation
export {
  VOICES,
  AUDIO_FORMATS,
  generateSpeech,
  generateDialogueAudio,
  generateDialogueCollection,
  arrayBufferToBase64,
  base64ToArrayBuffer,
  createAudioBlob,
  createAudioDataUri,
  estimateSpeechDuration,
  generateSilentAudio,
} from './audioGenerator.js';

// Text generation
export {
  generateSpriteConfig,
  generateCutscene,
  generateScript,
  generateNPCStates,
  generateDialogueLines,
  generateMapConfig,
  generateManifest,
} from './textGenerator.js';

// DSL Specifications
export {
  PIXOSCRIPT_SPEC,
  PIXOCUT_SPEC,
  SPRITE_CONFIG_SPEC,
  MANIFEST_SPEC,
  MAP_SPEC,
  TILESET_SPEC,
  PACKAGE_STRUCTURE,
  getSystemPrompt,
  SPRITESHEET_LAYOUTS,
  calculateFrameCoordinates,
  generateSpriteConfigFromLayout,
} from './dslSpecifications.js';

// Asset Validation
export {
  validateSpriteConfig,
  validateCutscene,
  validateScript,
  validateManifest,
  processPortraitImage,
  processSpritesheetImage,
  analyzeSpritesheet,
} from './assetValidation.js';

// Game Package Orchestrator (Full Game Generation)
export {
  GamePackageOrchestrator,
  GameConcept,
  createGamePackageOrchestrator,
} from './gamePackageOrchestrator.js';

// Asset orchestration
export { AssetOrchestrator, createOrchestrator, GenerationStatus } from './assetOrchestrator.js';

// Schemas
export {
  SPRITE_CONFIG_SCHEMA,
  NPC_STATES_SCHEMA,
  CUTSCENE_SCHEMA,
  SCRIPT_SCHEMA,
  TILESET_SCHEMA,
  MAP_SCHEMA,
  AUDIO_SCHEMA,
  DIALOGUE_LINES_SCHEMA,
  GENERATION_PLAN_SCHEMA,
} from './schemas.js';

// Game Templates (Pre-built demos)
export {
  GAME_TEMPLATES,
  TEMPLATE_CATEGORIES,
  COMPLEXITY,
  getTemplateById,
  getTemplatesByCategory,
  getTemplatesByComplexity,
  getFeaturedTemplates,
  getStarterTemplates,
  searchTemplatesByTag,
  getAllTags,
} from './gameTemplates.js';
