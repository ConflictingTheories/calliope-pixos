/**
 * ---------------------------------------------------------------
 *                AI Generator - Asset Orchestrator
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Orchestrates the generation of complete asset packages,
 * handling dependencies, file linking, and proper placement
 * in the package structure.
 */

import { analyzePrompt, DIRECTIONS, SPRITE_PRESETS } from './prompt-analyzer.js';
import { base64ToBlob } from './image-generator.js';
import { runTool } from './ai-tools.js';
import { createAudioBlob } from './audio-generator.js';
import { generateSpriteConfig, generateNPCStates } from './text-generator.js';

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
   * Creates a new AssetOrchestrator instance.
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
    if (!modality || modality === 'auto') {
      return this.generateFromPrompt(prompt);
    }
    const name = this.sanitizeName(options.name || this.extractName(prompt) || 'generated');
    const results = { success: true, assets: [], errors: [], modality };
    this.onStatusChange({ phase: 'generating', message: `Running ${modality} specialist...` });

    try {
      if (modality === 'story') {
        const res = await this.callTool('generate_story_arc', { prompt });
        results.assets.push({
          type: 'config',
          subtype: 'story',
          name: `${name}_story.json`,
          path: `story/${name}_story.json`,
          content: JSON.stringify(res.story, null, 2),
          contentType: 'application/json',
        });
      } else if (modality === 'map') {
        const res = await this.callTool('generate_map_level', { description: prompt, id: name });
        results.assets.push({
          type: 'config',
          subtype: 'map',
          name: 'map.json',
          path: res.path || `maps/${name}/map.json`,
          content: JSON.stringify(res.map, null, 2),
          contentType: 'application/json',
        });
      } else if (modality === '3d') {
        const res = await this.callTool('generate_3d_object', {
          description: prompt,
          name,
          autoBakeSprite: Boolean(options.autoBakeSprite),
        });
        results.assets.push({
          type: 'binary',
          subtype: '3d-model',
          name: `${res.name}.glb`,
          path: res.modelPath,
          content: new Blob([res.glbBytes], { type: 'model/gltf-binary' }),
          contentType: 'model/gltf-binary',
        });
        if (res.baked) {
          results.assets.push({
            type: 'config',
            subtype: 'sprite',
            name: `${res.baked.spriteId}.json`,
            path: `sprites/${res.baked.spriteId}.json`,
            content: JSON.stringify(res.baked.config, null, 2),
            contentType: 'application/json',
          });
          if (res.baked.image) {
            results.assets.push({
              type: 'image',
              subtype: 'spritesheet',
              name: `${res.baked.spriteId}.png`,
              path: `textures/sprites/${res.baked.spriteId}.png`,
              base64: res.baked.image,
              content: base64ToBlob(res.baked.image),
              contentType: 'image/png',
            });
          }
        }
      } else if (modality === 'sprite' || modality === 'spritesheet') {
        const spriteConfig = {
          ...SPRITE_PRESETS.character,
          preset: 'character',
          includePortrait: modality === 'sprite',
          needsPortrait: modality === 'sprite',
        };
        const spriteRes = await this.generateSpritePackage(prompt, spriteConfig, {
          name,
          ...options,
        });
        results.assets.push(...spriteRes.assets);
        results.errors.push(...spriteRes.errors);
        results.success = results.errors.length === 0;
      } else if (modality === 'portrait') {
        const { image: portraitBase64 } = await this.callTool('generate_portrait', {
          description: prompt,
          style: options.style || 'pixel art',
        });
        results.assets.push({
          type: 'image',
          subtype: 'portrait',
          name: `${name}_portrait.png`,
          path: `textures/portraits/${name}_portrait.png`,
          content: base64ToBlob(portraitBase64, 'image/png'),
          contentType: 'image/png',
          base64: portraitBase64,
        });
      } else if (modality === 'audio') {
        const audioType = /\b(music|bgm|soundtrack|theme|melody)\b/i.test(prompt)
          ? 'music'
          : /\b(voice|speech|narrat|say|speak|dialogue)\b/i.test(prompt)
            ? 'voice'
            : 'sfx';
        const audioRes = await this.generateAudioAsset(
          prompt,
          { type: audioType },
          { name, ...options }
        );
        if (audioRes.asset) results.assets.push(audioRes.asset);
        if (audioRes.error) {
          results.errors.push(audioRes.error);
          results.success = false;
        }
      } else if (modality === 'cutscene') {
        const cutRes = await this.generateTextAsset(
          prompt,
          { type: 'cutscene' },
          { name, ...options }
        );
        if (cutRes.asset) results.assets.push(cutRes.asset);
        if (cutRes.error) {
          results.errors.push(cutRes.error);
          results.success = false;
        }
      } else if (modality === 'script') {
        const scrRes = await this.generateTextAsset(
          prompt,
          { type: 'script' },
          { name, ...options }
        );
        if (scrRes.asset) results.assets.push(scrRes.asset);
        if (scrRes.error) {
          results.errors.push(scrRes.error);
          results.success = false;
        }
      } else if (modality === 'overlay') {
        const slotMatch = prompt.match(
          /\b(hair|hat|outfit|armor|weapon|offhand|back|accessory|eyes)\b/i
        );
        const slot = slotMatch ? slotMatch[1].toLowerCase() : 'outfit';
        const res = await this.callTool('generate_overlay_sheet', {
          slot,
          id: name,
          description: prompt,
        });
        results.assets.push({
          type: 'config',
          subtype: 'overlay',
          name: `${name}.json`,
          path: res.path,
          content: JSON.stringify(res.config, null, 2),
          contentType: 'application/json',
        });
        results.assets.push({
          type: 'image',
          subtype: 'overlay-sheet',
          name: `${name}.png`,
          path: res.imagePath,
          base64: res.image,
          content: base64ToBlob(res.image),
          contentType: 'image/png',
        });
      } else if (modality === 'character') {
        const res = await this.callTool('generate_character_build', {
          description: prompt,
          id: name,
        });
        results.assets.push({
          type: 'config',
          subtype: 'character',
          name: `${name}.json`,
          path: res.path,
          content: JSON.stringify(res.character, null, 2),
          contentType: 'application/json',
        });
      } else if (modality === 'sfx') {
        const res = await this.callTool('generate_sfx', { description: prompt });
        results.assets.push({
          type: 'audio',
          subtype: 'sfx',
          name: `${name}.wav`,
          path: `audio/sfx/${name}.wav`,
          content: new Blob([res.wav], { type: 'audio/wav' }),
          contentType: 'audio/wav',
        });
      } else if (modality === 'music') {
        const res = await this.callTool('generate_music', { description: prompt });
        results.assets.push({
          type: 'audio',
          subtype: 'music',
          name: `${name}.wav`,
          path: `audio/bgm/${name}.wav`,
          content: new Blob([res.wav], { type: 'audio/wav' }),
          contentType: 'audio/wav',
        });
      } else if (modality === 'network') {
        const res = await this.callTool('generate_network_config', { description: prompt });
        results.assets.push({
          type: 'config',
          subtype: 'network',
          name: 'network.json',
          path: 'network.json',
          content: JSON.stringify(res.config, null, 2),
          contentType: 'application/json',
        });
        results.assets.push({
          type: 'text',
          subtype: 'script',
          name: 'network_sync.pxs',
          path: 'scripts/network_sync.pxs',
          content: res.script,
          contentType: 'text/plain',
        });
      } else if (modality === 'config') {
        const kind = /status/i.test(prompt)
          ? 'statuses'
          : /item|weapon|armor/i.test(prompt)
            ? 'items'
            : 'character-schema';
        const res = await this.callTool('generate_game_config', { kind, description: prompt });
        results.assets.push({
          type: 'config',
          subtype: kind,
          name: res.path.split('/').pop(),
          path: res.path,
          content: JSON.stringify(res.data, null, 2),
          contentType: 'application/json',
        });
      } else {
        return this.generateFromPrompt(prompt);
      }
    } catch (err) {
      results.success = false;
      results.errors.push({ phase: modality, message: err.message });
    }

    this.onStatusChange({
      phase: 'complete',
      message: results.success
        ? `Generated ${results.assets.length} asset(s)!`
        : 'Completed with errors',
      results,
    });
    return results;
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
    const results = {
      assets: [],
      errors: [],
    };

    const spriteName = this.sanitizeName(
      metadata.name || this.extractName(description) || 'new-sprite'
    );
    const folderPath = `sprites/${config.preset || 'characters'}`;

    // Token-saving fast path: if a matching 3D .glb/.gltf model is available in
    // the project repository (or supplied via metadata.modelPath), bake it
    // deterministically via `bake_3d_sprite` instead of spending LLM/image tokens.
    try {
      let modelPath = metadata.modelPath || null;
      const repo = this.toolContext?.projectRepository;
      if (!modelPath && repo && typeof repo.list === 'function') {
        const allFiles = await repo.list('');
        const models = (Array.isArray(allFiles) ? allFiles : []).filter(p =>
          /\.(glb|gltf|obj)$/i.test(p)
        );
        const tokens = `${spriteName} ${description}`
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter(t => t.length >= 3);
        modelPath =
          models.find(m => {
            const base = m.split('/').pop().toLowerCase();
            return tokens.some(tok => base.includes(tok));
          }) || null;
      }

      if (modelPath) {
        this.onProgress({
          current: 1,
          step: 1,
          total: 2,
          message: `Baking 3D model ${modelPath} deterministically (0 tokens)...`,
        });
        const baked = await this.callTool('bake_3d_sprite', {
          modelPath,
          spriteId: spriteName,
          cellWidth: Array.isArray(config.tileSize) ? config.tileSize[0] : config.tileSize || 96,
          cellHeight: Array.isArray(config.tileSize) ? config.tileSize[1] : config.tileSize || 128,
          directions: config.directions || 8,
          framesPerClip: config.framesPerDirection || 4,
          preset: config.preset || 'character',
        });
        results.assets.push({
          type: 'config',
          name: `${baked.spriteId}.json`,
          path: `sprites/${baked.spriteId}.json`,
          content: JSON.stringify(baked.config, null, 2),
          contentType: 'application/json',
        });
        if (baked.pixoscriptDeclaration) {
          results.assets.push({
            type: 'text',
            subtype: 'script',
            name: `${baked.spriteId}.pxs`,
            path: `scripts/sprites/${baked.spriteId}.pxs`,
            content: baked.pixoscriptDeclaration,
            contentType: 'text/plain',
          });
        }
        if (baked.image) {
          results.assets.push({
            type: 'image',
            subtype: 'spritesheet',
            name: `${baked.spriteId}.png`,
            path: `textures/sprites/${baked.spriteId}.png`,
            content: base64ToBlob(baked.image, 'image/png'),
            contentType: 'image/png',
            base64: baked.image,
          });
        }
        this.onProgress({
          current: 2,
          step: 2,
          total: 2,
          message: '3D sprite bake complete (0 tokens used).',
        });
        return results;
      }
    } catch {
      // Fall through to standard AI generation if 3D baking is not applicable
    }

    try {
      // Step 1: Generate sprite configuration JSON
      this.onProgress({
        current: 1,
        step: 1,
        total: 4,
        message: 'Generating sprite configuration...',
      });

      const spriteJson = await this.generateSpriteJson(description, config, spriteName);

      const jsonPath = `${folderPath}/${spriteName}.json`;
      const jsonContent = JSON.stringify(spriteJson, null, 2);

      results.assets.push({
        type: 'config',
        name: `${spriteName}.json`,
        path: jsonPath,
        content: jsonContent,
        contentType: 'text/json',
      });

      // Step 2: Generate SE Master Spritesheet Anchor FIRST (reference-locked multi-pass)
      let masterAnchorBase64 = null;
      this.onProgress({
        current: 2,
        step: 2,
        total: 4,
        message: 'Generating SE master spritesheet anchor...',
      });

      try {
        const { image: spritesheetBase64 } = await this.callTool(
          'generate_spritesheet_image',
          {
            description,
            tileSize: config.tileSize,
            directions: config.directions,
            framesPerDirection: config.framesPerDirection,
            chromaKey: config.chromaKey || '#FF00FF',
            pass: 'se_master_anchor',
          },
          retryInfo => {
            this.onStatusChange({
              phase: 'rate-limited',
              message: `Spritesheet: ${retryInfo.message}`,
              retryInfo,
            });
          }
        );
        masterAnchorBase64 = spritesheetBase64;
        const sheetPath = `${folderPath}/${spriteName}.png`;
        const sheetBlob = base64ToBlob(spritesheetBase64, 'image/png');
        results.assets.push({
          type: 'image',
          subtype: 'spritesheet',
          name: `${spriteName}.png`,
          path: sheetPath,
          content: sheetBlob,
          contentType: 'image/png',
          base64: spritesheetBase64,
        });
        spriteJson.src = `${spriteName}.png`;
      } catch (error) {
        results.errors.push({
          phase: 'spritesheet',
          message: `Failed to generate spritesheet: ${error.message}`,
          retryable: true,
          retryContext: {
            type: 'spritesheet',
            description,
            config,
            outputPath: `${folderPath}/${spriteName}.png`,
            spriteName,
          },
        });
      }

      // Step 3: Generate Reference-Locked Portrait (4x2 expression sheet) using SE master anchor
      if (config.needsPortrait || config.includePortrait) {
        this.onProgress({
          current: 3,
          step: 3,
          total: 4,
          message: 'Generating reference-locked portrait...',
        });

        try {
          const { image: portraitBase64 } = await this.callTool(
            'generate_portrait',
            {
              description,
              referenceImage: masterAnchorBase64,
              chromaKey: config.chromaKey || '#FF00FF',
            },
            retryInfo => {
              this.onStatusChange({
                phase: 'rate-limited',
                message: `Portrait: ${retryInfo.message}`,
                retryInfo,
              });
            }
          );

          const portraitPath = `${folderPath}/${spriteName}_portrait.png`;
          const portraitBlob = base64ToBlob(portraitBase64, 'image/png');

          results.assets.push({
            type: 'image',
            subtype: 'portrait',
            name: `${spriteName}_portrait.png`,
            path: portraitPath,
            content: portraitBlob,
            contentType: 'image/png',
            base64: portraitBase64,
          });

          // Update JSON to reference portrait
          spriteJson.portraitSrc = `${spriteName}_portrait.png`;
        } catch (error) {
          results.errors.push({
            phase: 'portrait',
            message: `Failed to generate portrait: ${error.message}`,
            retryable: true,
            retryContext: {
              type: 'portrait',
              description,
              referenceImage: masterAnchorBase64,
              config: { style: config.style || 'pixel art' },
              outputPath: `${folderPath}/${spriteName}_portrait.png`,
              spriteName,
            },
          });
        }
      }

      // Step 4: Generate callbacks/hooks if needed
      if (config.needsHooks) {
        this.onProgress({
          current: 4,
          step: 4,
          total: 4,
          message: 'Generating behavior scripts...',
        });

        try {
          const states = await generateNPCStates(description, {
            role: config.preset,
            personality: metadata.style || 'neutral',
          });

          if (states && states.states) {
            spriteJson.states = states.states;
          }
        } catch (error) {
          results.errors.push({
            phase: 'scripts',
            message: `Failed to generate scripts: ${error.message}`,
          });
        }
      }

      // Update the JSON asset with final content
      const jsonAsset = results.assets.find(a => a.type === 'config');
      if (jsonAsset) {
        jsonAsset.content = JSON.stringify(spriteJson, null, 2);
      }
    } catch (error) {
      results.errors.push({
        phase: 'sprite-package',
        message: error.message,
        error,
      });
    }

    return results;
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
 * Synthesizes a valid 16-bit PCM WAV byte array locally for loopable JRPG music or SFX.
 * @param {string} description
 * @param {'music'|'sfx'} [type='sfx']
 * @returns {Uint8Array}
 */
export function synthesizeProceduralWav(description = '', type = 'sfx') {
  const sampleRate = 22050;
  const durationSec = type === 'music' ? 4.0 : 0.35;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const desc = String(description).toLowerCase();
  // Minor pentatonic RPG motif
  const scale = [220, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    if (type === 'music') {
      const step = Math.floor(t * 4) % 8;
      const freq = scale[(step * 3) % scale.length];
      const bass = scale[Math.floor(t * 2) % 3] * 0.5;
      const env = Math.exp(-((t * 4) % 1) * 2.5);
      sample =
        Math.sin(2 * Math.PI * freq * t) * 0.35 * env + Math.sin(2 * Math.PI * bass * t) * 0.25;
    } else if (desc.includes('hit') || desc.includes('slash') || desc.includes('crit')) {
      const env = Math.exp(-t * 14);
      const sweep = 480 * Math.exp(-t * 8) + 90;
      sample = (Math.sin(2 * Math.PI * sweep * t) + (Math.random() * 2 - 1) * 0.4) * env * 0.6;
    } else {
      const env = Math.exp(-t * 8);
      const freq = desc.includes('heal') ? 523.25 + t * 300 : 440 + t * 180;
      sample = Math.sin(2 * Math.PI * freq * t) * env * 0.5;
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return new Uint8Array(buffer);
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
