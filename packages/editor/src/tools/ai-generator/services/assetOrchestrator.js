/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * AI Generator - Asset Orchestrator
 * Orchestrates the generation of complete asset packages,
 * handling dependencies, file linking, and proper placement
 * in the package structure.
 */

import { analyzePrompt, DIRECTIONS } from './promptAnalyzer.js';
import { base64ToBlob } from './imageGenerator.js';
import { runTool } from './aiTools.js';
import { createAudioBlob } from './audioGenerator.js';
import { generateSpriteConfig } from './textGenerator.js';
import {
  generateSpritePackageForOrchestrator,
  runModalityGeneration,
  synthesizeProceduralWav,
} from './orchestratorModalities.js';

export { synthesizeProceduralWav };

/**
 * Asset type to folder mapping for organizing generated files
 */
const FOLDER_MAP = {
  sprite: 'sprites',
  portrait: 'textures',
  spritesheet: 'textures',
  audio: 'audio',
  music: 'audio',
  sfx: 'audio',
  trigger: 'triggers',
  callback: 'callbacks',
  script: 'callbacks',
  cutscene: 'cutscenes',
  shader: 'shaders',
  model: 'models',
  mesh: 'models',
  gtlf: 'models',
  obj: 'models',
  mtl: 'models',
  config: '',
  tileset: 'tilesets',
  map: 'maps',
  mode: 'modes',
  texture: 'textures',
  dialogue: 'dialogues',
  story: 'story',
  character: 'characters',
  overlay: 'sprites/overlays',
  network: '',
  glb: 'models',
};

/**
 * Generation status
 */
export const GenerationStatus = {
  PENDING: 'pending',
  IN_PROGRESS: 'in-progress',
  COMPLETED: 'completed',
  FAILED: 'failed',
  SKIPPED: 'skipped',
};

/**
 * Asset Orchestrator class for managing complex multi-asset generation
 */
export class AssetOrchestrator {
  /**
   * @param {{ writeFile?: any, onProgress?: Function, onStatusChange?: Function, assembledContext?: any, [key: string]: any }} [options] - Options.
   */
  constructor(options = {}) {
    this.writeFile = options.writeFile;
    this.onProgress = options.onProgress || (() => {});
    this.onStatusChange = options.onStatusChange || (() => {});
    this.generatedAssets = [];
    this.errors = [];
    // Tool context shared by every runTool dispatch: assembled project
    // context (when the UI provides it) plus the repository for
    // context tools like list_project_assets.
    this.toolContext = {
      assembledContext: options.assembledContext ?? null,
      projectRepository: options.projectRepository ?? null,
      assetInventory: options.assetInventory ?? [],
    };
  }

  /**
   * Dispatch a generation tool with uniform arg validation and
   * result envelope. Throws on tool failure so callers keep their
   * existing try/catch structure.
   * @param {string} name - Name.
   * @param {Array} args - Args.
   * @param {Function} [onRetry] - On retry.
   * @returns {Promise<*>}
   */
  async callTool(name, args, onRetry = null) {
    const res = await runTool(name, args, { ...this.toolContext, onRetry });
    if (!res.ok) throw new Error(`[${name}] ${res.error}`);
    return res.result;
  }

  /**
   * Generate assets based on a user prompt
   * @param {string} prompt - User's natural language prompt
   * @returns {Promise<object>} Generation results
   */
  async generateFromPrompt(prompt) {
    // Analyze the prompt
    this.onStatusChange({ phase: 'analyzing', message: 'Analyzing prompt...' });
    const analysis = analyzePrompt(prompt);

    // Generate based on analysis
    return this.executeGenerationPlan(analysis);
  }

  /**
   * Generates a targeted specialist asset directly for a chosen modality
   * (`story`, `map`, `3d`, `overlay`, `character`, `sfx`, `music`, `network`, `config`,
   * or falls back to `generateFromPrompt`).
   * @param {string} modality
   * @param {string} prompt
   * @param {object} [options]
   * @returns {Promise<object>}
   */
  async generateForModality(modality, prompt, options = {}) {
    return runModalityGeneration(this, modality, prompt, options);
  }

  /**
   * Execute a generation plan from analyzed prompt
   * @param {object} analysis - Analyzed prompt data
   * @returns {Promise<object>} Generation results
   */
  async executeGenerationPlan(analysis) {
    const results = {
      success: true,
      assets: [],
      errors: [],
      analysis,
    };

    const { spriteConfig, audioConfig, textConfig, metadata } = analysis;

    try {
      // Generate sprite assets if needed
      if (spriteConfig) {
        this.onStatusChange({ phase: 'generating', message: 'Generating sprite assets...' });
        const spriteResults = await this.generateSpritePackage(
          analysis.originalPrompt,
          spriteConfig,
          metadata
        );
        results.assets.push(...spriteResults.assets);
        if (spriteResults.errors.length > 0) {
          results.errors.push(...spriteResults.errors);
        }
      }

      // Generate audio if needed
      if (audioConfig) {
        this.onStatusChange({ phase: 'generating', message: 'Generating audio...' });
        const audioResults = await this.generateAudioAsset(
          analysis.originalPrompt,
          audioConfig,
          metadata
        );
        if (audioResults.asset) {
          results.assets.push(audioResults.asset);
        }
        if (audioResults.error) {
          results.errors.push(audioResults.error);
        }
      }

      // Generate text content if needed
      if (textConfig) {
        this.onStatusChange({ phase: 'generating', message: 'Generating text content...' });
        const textResults = await this.generateTextAsset(
          analysis.originalPrompt,
          textConfig,
          metadata
        );
        if (textResults.asset) {
          results.assets.push(textResults.asset);
        }
        if (textResults.error) {
          results.errors.push(textResults.error);
        }
      }

      results.success = results.errors.length === 0;
    } catch (error) {
      results.success = false;
      results.errors.push({
        phase: 'orchestration',
        message: error.message,
        error,
      });
    }

    this.onStatusChange({
      phase: 'complete',
      message: results.success ? 'Generation complete!' : 'Generation completed with errors',
      results,
    });

    return results;
  }

  /**
   * Generate a complete sprite package
   * @param {string} description - Sprite description
   * @param {object} config - Sprite configuration
   * @param {object} metadata - Additional metadata
   * @returns {Promise<object>}
   */
  async generateSpritePackage(description, config, metadata = {}) {
    return generateSpritePackageForOrchestrator(this, description, config, metadata);
  }

  /**
   * Generate sprite configuration JSON with proper frame coordinates
   * @param {string} description - Sprite description
   * @param {object} config - Sprite configuration
   * @param {string} name - Sprite name
   * @returns {Promise<object>}
   */
  async generateSpriteJson(description, config, name) {
    const { tileSize, sheetSize, directions, framesPerDirection } = config;

    // Calculate frame positions based on layout
    const frames = {};
    const directionOrder =
      directions === 8
        ? ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'] // Standard 8-direction layout
        : ['SE', 'SW', 'NW', 'NE']; // Canonical 4-direction isometric layout

    for (let d = 0; d < directionOrder.length; d++) {
      const direction = directionOrder[d];
      const row = d;
      frames[direction] = [];

      for (let f = 0; f < framesPerDirection; f++) {
        const x = f * tileSize[0];
        const y = row * tileSize[1];
        frames[direction].push([x, y]);
      }
    }

    // Build draw offsets
    const drawOffset = {};
    const offsetValue = [-0.15, -0.15, -1];
    for (const dir of DIRECTIONS) {
      if (frames[dir]) {
        drawOffset[dir] = [...offsetValue];
      }
    }

    // Create base configuration
    const spriteConfig = {
      type: 'sprite',
      src: `${name}.png`,
      sheetSize,
      tileSize,
      state: 'intro',
      frames,
      drawOffset,
      hotspotOffset: [0.5, 0.5, 0],
      bindCamera: config.preset === 'character',
      enableSpeech: true,
    };

    // Add portrait if configured
    if (config.needsPortrait || config.includePortrait) {
      spriteConfig.portraitSrc = `${name}_portrait.png`;
    }

    // Try to get AI-enhanced configuration
    try {
      const aiConfig = await generateSpriteConfig(description, config);

      // Merge AI suggestions with our calculated values
      // Keep our calculated frames but take other suggestions
      return {
        ...spriteConfig,
        ...aiConfig,
        frames: spriteConfig.frames, // Always use calculated frames
        sheetSize: spriteConfig.sheetSize,
        tileSize: spriteConfig.tileSize,
      };
    } catch {
      // Fall back to calculated config
      return spriteConfig;
    }
  }

  /**
   * Generate an audio asset
   * @param {string} description - Audio description
   * @param {object} config - Audio configuration
   * @param {object} metadata - Additional metadata
   * @returns {Promise<object>}
   */
  async generateAudioAsset(description, config, metadata = {}) {
    const result = { asset: null, error: null };
    const name = this.sanitizeName(metadata.name || this.extractName(description) || 'audio');
    const folder = config.type === 'music' ? 'audio/music' : 'audio/sfx';

    try {
      if (config.type === 'voice') {
        // Generate speech from the prompt/description via the tool layer
        const { audio: audioBuffer } = await this.callTool('generate_audio', {
          text: description,
          voice: config.voice || 'alloy',
          format: config.format || 'mp3',
        });

        const audioBlob = createAudioBlob(audioBuffer, config.format || 'mp3');

        result.asset = {
          type: 'audio',
          subtype: config.type,
          name: `${name}.${config.format || 'mp3'}`,
          path: `${folder}/${name}.${config.format || 'mp3'}`,
          content: audioBlob,
          contentType: `audio/${config.format || 'mpeg'}`,
        };
      } else {
        // Local procedural PCM WAV synthesis for loopable JRPG music & tactical SFX
        const wavBytes = synthesizeProceduralWav(description, config.type);
        const audioBlob = new Blob([wavBytes], { type: 'audio/wav' });

        result.asset = {
          type: 'audio',
          subtype: config.type,
          name: `${name}.wav`,
          path: `${folder}/${name}.wav`,
          content: audioBlob,
          contentType: 'audio/wav',
        };
      }
    } catch (error) {
      result.error = {
        phase: 'audio',
        message: error.message,
        retryable: config.type === 'voice',
        retryContext:
          config.type === 'voice'
            ? {
                type: 'audio',
                text: description,
                config: {
                  voice: config.voice || 'alloy',
                  format: config.format || 'mp3',
                  subtype: config.type,
                },
                outputPath: `${folder}/${name}.${config.format || 'mp3'}`,
              }
            : null,
      };
    }

    return result;
  }

  /**
   * Generate a text asset (script, cutscene, dialogue)
   * @param {string} description - Content description
   * @param {object} config - Text configuration
   * @param {object} metadata - Additional metadata
   * @returns {Promise<object>}
   */
  async generateTextAsset(description, config, metadata = {}) {
    const result = { asset: null, error: null };

    try {
      const name = this.sanitizeName(metadata.name || this.extractName(description) || 'content');
      let content = '';
      let ext = '';

      switch (config.type) {
        case 'cutscene':
          ext = 'pxc';
          ({ cutscene: content } = await this.callTool('generate_cutscene', {
            description,
          }));
          // apply mood/length via metadata for future tool args; preserved here
          break;

        case 'script':
          ext = 'pxs';
          ({ script: content } = await this.callTool('generate_script', {
            description,
            triggerType: 'callback',
          }));
          break;

        case 'config':
          ext = 'json';
          {
            const { config: configObj } = await this.callTool('generate_sprite_config', {
              description,
              preset: 'character',
              tileSize: 32,
              directions: 4,
              framesPerDirection: 4,
            });
            content = JSON.stringify(configObj, null, 2);
          }
          break;

        default:
          ext = 'pxc';
          ({ cutscene: content } = await this.callTool('generate_cutscene', {
            description,
          }));
      }

      const folder = FOLDER_MAP[config.type] || 'dialogues';

      result.asset = {
        type: 'text',
        subtype: config.type,
        name: `${name}.${ext}`,
        path: folder ? `${folder}/${name}.${ext}` : `${name}.${ext}`,
        content,
        contentType: ext === 'json' ? 'application/json' : 'text/plain',
      };
    } catch (error) {
      result.error = {
        phase: 'text',
        message: error.message,
      };
    }

    return result;
  }

  /**
   * Write all generated assets to the zip filesystem
   * @param {Array} assets - Array of generated assets
   * @param {function} writeFile - Function to write files to zip
   * @returns {Promise<object>} Write results
   */
  async writeAssetsToZip(assets, writeFile) {
    const results = {
      success: [],
      failed: [],
    };

    for (const asset of assets) {
      try {
        let content = asset.content;

        // Convert Blob to appropriate format if needed
        if (content instanceof Blob) {
          if (asset.contentType.startsWith('text/') || asset.contentType === 'application/json') {
            content = await content.text();
          }
          // For binary files, the writeFile function should handle Blob
        }

        await writeFile(asset.path, content);
        results.success.push(asset);
      } catch (error) {
        results.failed.push({
          asset,
          error: error.message,
        });
      }
    }

    return results;
  }

  /**
   * Retry failed assets from a previous generation
   * This conserves tokens by only regenerating the failed assets
   * @param {Array} failedErrors - Array of error objects with retryContext
   * @returns {Promise<object>} Results with newly generated assets
   */
  async retryFailedAssets(failedErrors) {
    const results = {
      success: true,
      assets: [],
      errors: [],
    };

    const retryableErrors = failedErrors.filter(err => err.retryable && err.retryContext);
    const total = retryableErrors.length;

    for (let i = 0; i < retryableErrors.length; i++) {
      const error = retryableErrors[i];
      const ctx = error.retryContext;

      this.onProgress({
        current: i + 1,
        step: i + 1,
        total,
        message: `Retrying ${ctx.type}...`,
      });

      try {
        switch (ctx.type) {
          case 'portrait': {
            this.onStatusChange({ phase: 'retrying', message: `Regenerating portrait...` });

            const { image: portraitBase64 } = await this.callTool('generate_portrait', {
              description: ctx.description,
              style: ctx.config.style || 'pixel art',
            });

            const portraitBlob = base64ToBlob(portraitBase64, 'image/png');

            results.assets.push({
              type: 'image',
              subtype: 'portrait',
              name: `${ctx.spriteName}_portrait.png`,
              path: ctx.outputPath,
              content: portraitBlob,
              contentType: 'image/png',
              base64: portraitBase64,
            });
            break;
          }

          case 'spritesheet': {
            this.onStatusChange({ phase: 'retrying', message: `Regenerating spritesheet...` });

            const { image: spritesheetBase64 } = await this.callTool('generate_spritesheet_image', {
              ...ctx.config,
              description: ctx.description,
            });

            const sheetBlob = base64ToBlob(spritesheetBase64, 'image/png');

            results.assets.push({
              type: 'image',
              subtype: 'spritesheet',
              name: `${ctx.spriteName}.png`,
              path: ctx.outputPath,
              content: sheetBlob,
              contentType: 'image/png',
              base64: spritesheetBase64,
            });
            break;
          }

          case 'audio': {
            this.onStatusChange({ phase: 'retrying', message: `Regenerating audio...` });

            const { audio: audioData } = await this.callTool('generate_audio', {
              text: ctx.text,
              voice: ctx.config?.voice,
              format: ctx.config?.format || 'mp3',
            });

            const audioBlob = createAudioBlob(audioData, 'audio/mpeg');

            results.assets.push({
              type: 'audio',
              subtype: ctx.config.subtype || 'speech',
              name: ctx.outputPath.split('/').pop(),
              path: ctx.outputPath,
              content: audioBlob,
              contentType: 'audio/mpeg',
            });
            break;
          }

          default:
            results.errors.push({
              phase: ctx.type,
              message: `Unknown retry type: ${ctx.type}`,
              retryable: false,
            });
        }
      } catch (retryError) {
        // Re-add to errors with updated message
        results.errors.push({
          ...error,
          message: `Retry failed: ${retryError.message}`,
        });
      }
    }

    results.success = results.errors.length === 0;

    this.onStatusChange({
      phase: 'complete',
      message: results.success
        ? `Retry complete! Generated ${results.assets.length} asset(s)`
        : `Retry completed with ${results.errors.length} error(s)`,
      results,
    });

    return results;
  }

  /**
   * Sanitize a name for use as a filename
   * @param {string} name - Raw name
   * @returns {string} Sanitized name
   */
  sanitizeName(name) {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 50);
  }

  /**
   * Extract a potential name from description
   * @param {string} description - Description text
   * @returns {string|null}
   */
  extractName(description) {
    // Look for quoted names
    const quotedMatch = description.match(/["']([^"']+)["']/);
    if (quotedMatch) return quotedMatch[1];

    // Look for "named X" or "called X"
    const namedMatch = description.match(/(?:named|called)\s+(\w+)/i);
    if (namedMatch) return namedMatch[1];

    // Extract first noun-like word
    const words = description.split(/\s+/);
    for (const word of words) {
      if (word.length > 3 && /^[a-z]+$/i.test(word)) {
        const lower = word.toLowerCase();
        if (
          !['create', 'generate', 'make', 'build', 'with', 'that', 'this', 'have', 'has'].includes(
            lower
          )
        ) {
          return lower;
        }
      }
    }

    return null;
  }
}

/**
 * Create an orchestrator instance with the given options
 * @param {object} options - Orchestrator options
 * @returns {AssetOrchestrator}
 */
export function createOrchestrator(options) {
  return new AssetOrchestrator(options);
}

export default AssetOrchestrator;
