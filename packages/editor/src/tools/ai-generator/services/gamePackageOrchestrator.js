/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * AI Generator - Game Package Orchestrator
 * High-level orchestrator for generating complete game packages
 * from a single prompt. Creates sprites, maps, scripts, cutscenes,
 * audio, and manifest in proper PixoSpritz structure.
 * CRITICAL: This orchestrator VALIDATES that all required assets
 * are generated before declaring success. A game package is NOT
 * complete without:
 * - At least 1 player sprite (config + image)
 * - At least 1 NPC sprite (config + image)
 * - At least 1 cutscene
 * - At least 1 map with cells
 * - A valid manifest.json
 */

import { generateManifest } from './textGenerator.js';
import { base64ToBlob } from './imageGenerator.js';
import { runTool } from './aiTools.js';
import { SPRITESHEET_LAYOUTS, calculateFrameCoordinates } from './dslSpecifications.js';
import { validateSpriteConfig, validateManifest } from './assetValidation.js';
import { debug } from '../../../shared/debugLogger.js';
import { AssetTracker, GameConcept } from './gameConceptModel.js';
import {
  createPlaceholderTilesetTexture,
  generateCompleteTileset,
  generateSimpleCells,
  sanitizeName,
} from './gamePackageDefaults.js';

export { GameConcept };

/**
 * Game Package Orchestrator
 * Generates complete game packages from high-level descriptions
 */
export class GamePackageOrchestrator {
  /**
   * @param {{ writeFile?: any, onProgress?: Function, onStatusChange?: Function, assembledContext?: any, projectRepository?: any }} [options] - Options.
   */
  constructor(options = {}) {
    this.writeFile = options.writeFile;
    this.onProgress = options.onProgress || (() => {});
    this.onStatusChange = options.onStatusChange || (() => {});
    this.tracker = new AssetTracker();
    this.maxRetries = 3;
    // Tool-layer context (assembled project context + repository), shared
    // with any runTool dispatches this orchestrator performs.
    this.toolContext = {
      assembledContext: options.assembledContext ?? null,
      projectRepository: options.projectRepository ?? null,
    };
  }

  /**
   * Dispatch a model interaction through the shared tool layer.
   * Mirrors AssetOrchestrator.callTool: uniform {ok, result|error} envelope,
   * throws on tool failure, wires rate-limit retries to status updates.
   * @param {string} name - Name.
   * @param {Array} args - Args.
   * @returns {Promise<*>}
   */
  async callTool(name, args) {
    const res = await runTool(name, args, {
      ...this.toolContext,
      onRetry: info =>
        this.onStatusChange({ phase: 'rate-limited', message: info.message, retryInfo: info }),
    });
    if (!res.ok) throw new Error(`[${name}] ${res.error}`);
    return res.result;
  }

  /**
   * Analyze a game concept prompt to extract structured information.
   * The model interaction goes through the `analyze_game_concept` tool;
   * this method owns the domain step (GameConcept construction + validation).
   * @param {string} prompt - High-level game description
   * @returns {Promise<GameConcept>}
   */
  async analyzeGameConcept(prompt) {
    this.onStatusChange({ phase: 'analyzing', message: 'Analyzing game concept...' });

    let conceptData;
    try {
      ({ conceptData } = await this.callTool('analyze_game_concept', { prompt }));
    } catch (error) {
      throw new Error(`Failed to analyze game concept: ${error.message}`);
    }

    debug(
      'GameOrchestrator',
      ' Parsed concept data:',
      JSON.stringify(conceptData).substring(0, 200)
    );

    const gameConcept = new GameConcept(conceptData);

    // Validate and fix up the concept
    const validation = gameConcept.validate();
    if (!validation.valid) {
      console.warn('[GameOrchestrator] Concept had issues, auto-fixed:', validation.errors);
    }

    return gameConcept;
  }

  /**
   * Generate a complete game package from a prompt
   * @param {string} prompt - High-level game description
   * @returns {Promise<object>} Generation results with all assets
   */
  async generateGamePackage(prompt) {
    debug('GameOrchestrator', ' ========================================');
    debug('GameOrchestrator', ' STARTING FULL GAME GENERATION');
    debug('GameOrchestrator', ' ========================================');

    this.tracker.reset();

    const results = {
      success: false,
      assets: [],
      errors: [],
      concept: null,
      manifest: null,
      validation: null,
    };

    try {
      // ================================================================
      // STEP 1: Analyze the game concept
      // ================================================================
      debug('GameOrchestrator', ' STEP 1: Analyzing game concept...');
      this.onStatusChange({ phase: 'analyzing', message: 'Analyzing game concept...' });

      const concept = await this.analyzeGameConcept(prompt);
      results.concept = concept;

      debug('GameOrchestrator', ' Concept:', {
        title: concept.title,
        characters: concept.characters.length,
        locations: concept.locations.length,
        cutscenes: concept.cutscenes.length,
      });

      this.onProgress({
        current: 1,
        step: 1,
        total: 9,
        message: `Designing "${concept.title}"...`,
      });

      // Track asset paths for manifest
      const assetPaths = {
        sprites: [],
        cutscenes: [],
        maps: [],
        tilesets: ['common'],
        modes: ['explore'],
      };

      // ================================================================
      // STEP 2: Generate PLAYER character (REQUIRED)
      // ================================================================
      debug('GameOrchestrator', ' STEP 2: Generating PLAYER character...');
      this.onStatusChange({
        phase: 'generating',
        message: 'Creating player character (REQUIRED)...',
      });

      const playerChar = concept.characters.find(c => c.type === 'player') || concept.characters[0];

      if (!playerChar) {
        throw new Error('CRITICAL: No player character in game concept!');
      }

      debug(
        'GameOrchestrator',
        ' Player:',
        playerChar.name,
        '-',
        playerChar.description?.substring(0, 50)
      );

      const playerAssets = await this.generateCharacterAssetsWithRetry(
        playerChar,
        'characters',
        { layoutName: 'character4', includePortrait: true },
        'player'
      );

      results.assets.push(...playerAssets.assets);
      results.errors.push(...playerAssets.errors);

      // Track what was generated
      for (const asset of playerAssets.assets) {
        if (asset.type === 'config') this.tracker.markGenerated('player-sprite-config', asset.path);
        if (asset.type === 'image' && asset.subtype === 'spritesheet')
          this.tracker.markGenerated('player-sprite-image', asset.path);
      }

      if (playerAssets.assets.length > 0) {
        assetPaths.sprites.push(`characters/${this.sanitizeName(playerChar.name)}`);
      }

      this.onProgress({ current: 2, step: 2, total: 9, message: 'Player character created' });

      // ================================================================
      // STEP 3: Generate NPC characters (REQUIRED - at least 1)
      // ================================================================
      debug('GameOrchestrator', ' STEP 3: Generating NPC characters...');
      this.onStatusChange({ phase: 'generating', message: 'Creating NPCs (REQUIRED)...' });

      const npcs = concept.characters.filter(c => c.type === 'npc');
      debug('GameOrchestrator', ' Found', npcs.length, 'NPCs');

      // Ensure at least one NPC
      if (npcs.length === 0 && concept.characters.length > 1) {
        const fallbackNpc =
          concept.characters.find(c => c.type !== 'player') || concept.characters[1];
        if (fallbackNpc) {
          fallbackNpc.type = 'npc';
          npcs.push(fallbackNpc);
          debug('GameOrchestrator', ' Auto-promoted character to NPC:', fallbackNpc.name);
        }
      }

      for (const npc of npcs.slice(0, 3)) {
        debug('GameOrchestrator', ' Generating NPC:', npc.name);

        const npcAssets = await this.generateCharacterAssetsWithRetry(
          npc,
          'npc',
          { layoutName: 'npc', includeStates: true, includePortrait: true },
          'npc'
        );

        results.assets.push(...npcAssets.assets);
        results.errors.push(...npcAssets.errors);

        // Track what was generated
        for (const asset of npcAssets.assets) {
          if (asset.type === 'config') this.tracker.markGenerated('npc-sprite-config', asset.path);
          if (asset.type === 'image' && asset.subtype === 'spritesheet')
            this.tracker.markGenerated('npc-sprite-image', asset.path);
        }

        if (npcAssets.assets.length > 0) {
          assetPaths.sprites.push(`npc/${this.sanitizeName(npc.name)}`);
        }
      }

      this.onProgress({ current: 3, step: 3, total: 9, message: 'NPCs created' });

      // ================================================================
      // STEP 4: Generate enemies (optional)
      // ================================================================
      debug('GameOrchestrator', ' STEP 4: Generating enemies (optional)...');
      this.onStatusChange({ phase: 'generating', message: 'Creating enemies...' });

      const enemies = concept.characters.filter(c => c.type === 'enemy');

      for (const enemy of enemies.slice(0, 2)) {
        try {
          const enemyAssets = await this.generateCharacterAssetsWithRetry(
            enemy,
            'monsters',
            { layoutName: 'monster', includePortrait: false },
            'enemy'
          );
          results.assets.push(...enemyAssets.assets);
          results.errors.push(...enemyAssets.errors);

          if (enemyAssets.assets.length > 0) {
            assetPaths.sprites.push(`monsters/${this.sanitizeName(enemy.name)}`);
          }
        } catch (error) {
          console.error(
            '[GameOrchestrator] Enemy generation failed (non-critical):',
            error.message
          );
          results.errors.push({ phase: 'enemy', message: error.message, retryable: true });
        }
      }

      this.onProgress({ current: 4, step: 4, total: 9, message: 'Enemies created' });

      // ================================================================
      // STEP 5: Generate CUTSCENES (REQUIRED - at least intro)
      // ================================================================
      debug('GameOrchestrator', ' STEP 5: Generating cutscenes (REQUIRED)...');
      this.onStatusChange({ phase: 'generating', message: 'Writing cutscenes (REQUIRED)...' });

      // Ensure we have an intro cutscene
      const introCutscene =
        concept.cutscenes.find(c => c.trigger === 'intro') || concept.cutscenes[0];

      if (!introCutscene) {
        // Create a default intro cutscene
        concept.cutscenes.unshift({
          id: 'intro',
          trigger: 'intro',
          description: `Introduction to ${concept.title}. The hero begins their journey.`,
          characters: [playerChar.name, npcs[0]?.name].filter(Boolean),
        });
      }

      for (const cutscene of concept.cutscenes.slice(0, 3)) {
        debug('GameOrchestrator', ' Generating cutscene:', cutscene.id);

        try {
          const cutsceneContent = await this.generateCutsceneWithRetry(cutscene, concept);

          const cutscenePath = `cutscenes/${this.sanitizeName(cutscene.id)}.pxc`;

          results.assets.push({
            type: 'text',
            subtype: 'cutscene',
            name: `${this.sanitizeName(cutscene.id)}.pxc`,
            path: cutscenePath,
            content: cutsceneContent,
            contentType: 'text/plain',
          });

          this.tracker.markGenerated('cutscene', cutscenePath);
          assetPaths.cutscenes.push(cutscenePath);
        } catch (error) {
          console.error('[GameOrchestrator] Cutscene failed:', cutscene.id, error.message);
          results.errors.push({
            phase: 'cutscene',
            message: error.message,
            cutscene: cutscene.id,
            retryable: true,
          });
        }
      }

      this.onProgress({ current: 5, step: 5, total: 9, message: 'Cutscenes written' });

      // ================================================================
      // STEP 6: Generate NPC scripts
      // ================================================================
      debug('GameOrchestrator', ' STEP 6: Generating scripts...');
      this.onStatusChange({ phase: 'generating', message: 'Writing NPC scripts...' });

      // Generate callback for each NPC — via the generate_script tool.
      for (const npc of npcs.slice(0, 3)) {
        try {
          const { script: scriptContent } = await this.callTool('generate_script', {
            description: `${npc.displayName || npc.name}: ${npc.personality || 'friendly'} ${npc.role || 'villager'}`,
            triggerType: 'npc',
            spriteName: this.sanitizeName(npc.name),
          });

          const scriptPath = `callbacks/npc_${this.sanitizeName(npc.name)}.pxs`;

          results.assets.push({
            type: 'text',
            subtype: 'script',
            name: `npc_${this.sanitizeName(npc.name)}.pxs`,
            path: scriptPath,
            content: scriptContent,
            contentType: 'text/plain',
          });
        } catch (error) {
          console.error('[GameOrchestrator] Script failed:', npc.name, error.message);
          results.errors.push({ phase: 'script', message: error.message, retryable: true });
        }
      }

      this.onProgress({ current: 6, step: 6, total: 9, message: 'Scripts written' });

      // ================================================================
      // STEP 7: Generate TILESET (REQUIRED - 3 files)
      // ================================================================
      debug('GameOrchestrator', ' STEP 7: Generating tileset (REQUIRED)...');
      this.onStatusChange({ phase: 'generating', message: 'Creating tileset (REQUIRED)...' });

      try {
        // Generate all 3 tileset files
        const tilesetFiles = this.generateCompleteTileset(concept.setting);

        // tileset.json - main config with textures
        results.assets.push({
          type: 'config',
          subtype: 'tileset',
          name: 'tileset.json',
          path: 'tilesets/common/tileset.json',
          content: JSON.stringify(tilesetFiles.tileset, null, 2),
          contentType: 'application/json',
        });

        // geometry.json - 3D geometry definitions
        results.assets.push({
          type: 'config',
          subtype: 'geometry',
          name: 'geometry.json',
          path: 'tilesets/common/geometry.json',
          content: JSON.stringify(tilesetFiles.geometry, null, 2),
          contentType: 'application/json',
        });

        // tiles.json - tile type definitions
        results.assets.push({
          type: 'config',
          subtype: 'tiles',
          name: 'tiles.json',
          path: 'tilesets/common/tiles.json',
          content: JSON.stringify(tilesetFiles.tiles, null, 2),
          contentType: 'application/json',
        });

        // Generate tileset texture image
        debug('GameOrchestrator', ' Generating tileset texture...');
        try {
          const tilesetImageBase64 = await this.generateTilesetTexture(concept.setting);

          if (tilesetImageBase64) {
            results.assets.push({
              type: 'image',
              subtype: 'tileset-texture',
              name: 'tileset.png',
              path: 'tilesets/common/tileset.png',
              content: base64ToBlob(tilesetImageBase64, 'image/png'),
              contentType: 'image/png',
              base64: tilesetImageBase64,
            });
            debug('GameOrchestrator', ' ✓ Tileset texture generated');
          }
        } catch (texError) {
          console.error(
            '[GameOrchestrator] Tileset texture failed (using placeholder):',
            texError.message
          );
          // Create a simple placeholder tileset texture
          const placeholderBase64 = this.createPlaceholderTilesetTexture();
          results.assets.push({
            type: 'image',
            subtype: 'tileset-texture',
            name: 'tileset.png',
            path: 'tilesets/common/tileset.png',
            content: base64ToBlob(placeholderBase64, 'image/png'),
            contentType: 'image/png',
            base64: placeholderBase64,
          });
        }

        this.tracker.markGenerated('tileset', 'tilesets/common/tileset.json');
      } catch (error) {
        console.error('[GameOrchestrator] Tileset generation failed:', error.message);
        results.errors.push({ phase: 'tileset', message: error.message, retryable: true });
      }

      this.onProgress({ current: 7, step: 7, total: 9, message: 'Tileset created' });

      // ================================================================
      // STEP 8: Generate MAP (REQUIRED)
      // ================================================================
      debug('GameOrchestrator', ' STEP 8: Generating map (REQUIRED)...');
      this.onStatusChange({ phase: 'generating', message: 'Creating starting zone (REQUIRED)...' });

      const startLocation = concept.locations[0] || {
        id: 'start',
        name: 'Starting Area',
        description: 'A peaceful starting area',
      };

      try {
        const mapConfig = this.generateZoneConfig(startLocation, concept);
        const mapPath = `maps/${this.sanitizeName(startLocation.id)}/map.json`;

        results.assets.push({
          type: 'config',
          subtype: 'map',
          name: 'map.json',
          path: mapPath,
          content: JSON.stringify(mapConfig, null, 2),
          contentType: 'application/json',
        });

        this.tracker.markGenerated('map-config', mapPath);

        // Generate cells
        const cells = this.generateSimpleCells(15, 15);
        const cellsPath = `maps/${this.sanitizeName(startLocation.id)}/cells.json`;

        results.assets.push({
          type: 'config',
          subtype: 'cells',
          name: 'cells.json',
          path: cellsPath,
          content: JSON.stringify(cells, null, 2),
          contentType: 'application/json',
        });

        this.tracker.markGenerated('map-cells', cellsPath);
        assetPaths.maps.push(this.sanitizeName(startLocation.id));
      } catch (error) {
        console.error('[GameOrchestrator] Map generation failed:', error.message);
        results.errors.push({ phase: 'map', message: error.message, retryable: true });
      }

      this.onProgress({ current: 8, step: 8, total: 9, message: 'Zone created' });

      // ================================================================
      // STEP 9: Generate MANIFEST (REQUIRED)
      // ================================================================
      debug('GameOrchestrator', ' STEP 9: Generating manifest (REQUIRED)...');
      this.onStatusChange({ phase: 'finalizing', message: 'Creating package manifest...' });

      const manifest = generateManifest(assetPaths);
      manifest.initialZones = assetPaths.maps.slice(0, 1);
      manifest.title = concept.title;
      manifest.description = concept.synopsis;

      const validatedManifest = validateManifest(manifest);
      // P6-10: invalid output cannot commit — a failed manifest validation
      // aborts the package instead of emitting a broken spritz.
      if (!validatedManifest.valid) {
        throw new Error(
          `AI-generated manifest failed validation: ${validatedManifest.errors.join('; ')}`
        );
      }
      results.manifest = validatedManifest.manifest;

      results.assets.push({
        type: 'config',
        subtype: 'manifest',
        name: 'manifest.json',
        path: 'manifest.json',
        content: JSON.stringify(validatedManifest.manifest, null, 2),
        contentType: 'application/json',
      });

      this.tracker.markGenerated('manifest', 'manifest.json');

      this.onProgress({ current: 9, step: 9, total: 9, message: 'Manifest created' });

      // ================================================================
      // FINAL VALIDATION
      // ================================================================
      debug('GameOrchestrator', ' ========================================');
      debug('GameOrchestrator', ' VALIDATING PACKAGE COMPLETENESS');
      debug('GameOrchestrator', ' ========================================');

      const stats = this.tracker.getStats();
      const missing = this.tracker.getMissingRequirements();

      debug('GameOrchestrator', ' Stats:', stats);
      debug('GameOrchestrator', ' Assets generated:', results.assets.length);
      debug('GameOrchestrator', ' Errors:', results.errors.length);
      debug('GameOrchestrator', ' Missing requirements:', missing);

      results.validation = {
        isComplete: this.tracker.isComplete(),
        stats,
        missing,
        generated: this.tracker.generated,
      };

      if (!this.tracker.isComplete()) {
        // Package is INCOMPLETE
        console.error('[GameOrchestrator] PACKAGE IS INCOMPLETE! Missing:', missing);

        results.success = false;
        results.errors.push({
          phase: 'validation',
          message: `Package incomplete! Missing: ${missing.join(', ')}`,
          missing,
          retryable: true,
        });

        this.onStatusChange({
          phase: 'incomplete',
          message: `Package incomplete! Missing ${missing.length} required assets.`,
          missing,
        });
      } else {
        // Package is complete!
        debug('GameOrchestrator', ' ✓ PACKAGE IS COMPLETE!');
        results.success = true;

        this.onStatusChange({
          phase: 'complete',
          message: `Game package "${concept.title}" generated successfully!`,
          stats,
        });
      }
    } catch (error) {
      console.error('[GameOrchestrator] CRITICAL ERROR:', error);
      results.success = false;
      results.errors.push({
        phase: 'orchestration',
        message: error.message,
        error,
      });

      this.onStatusChange({
        phase: 'error',
        message: `Generation failed: ${error.message}`,
      });
    }

    debug('GameOrchestrator', ' ========================================');
    debug('GameOrchestrator', ' GENERATION COMPLETE');
    debug('GameOrchestrator', ' Success:', results.success);
    debug('GameOrchestrator', ' Assets:', results.assets.length);
    debug('GameOrchestrator', ' Errors:', results.errors.length);
    debug('GameOrchestrator', ' ========================================');

    return results;
  }

  /**
   * Generate character assets with retry logic
   * @param {Object} character - Character.
   * @param {*} folder - Folder.
   * @param {Object} [options] - Options.
   * @param {string} [charType] - Char type.
   * @returns {Promise<{ assets: Array<any>, errors: Array<any> }>}
   */
  async generateCharacterAssetsWithRetry(character, folder, options = {}, charType = 'character') {
    let lastError = null;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        debug('GameOrchestrator', ` Attempt ${attempt}/${this.maxRetries} for ${character.name}`);

        const result = await this.generateCharacterAssets(character, folder, options);

        // Verify we got at least config + image
        const hasConfig = result.assets.some(a => a.type === 'config');
        const hasImage = result.assets.some(a => a.type === 'image');

        if (hasConfig && hasImage) {
          debug('GameOrchestrator', ` ✓ Successfully generated ${character.name}`);
          return result;
        }

        // If we got config but no image, that's a partial success - try again for image
        if (hasConfig && !hasImage && attempt < this.maxRetries) {
          debug(
            'GameOrchestrator',
            ` Partial success for ${character.name}, retrying for image...`
          );
          lastError = new Error('Image generation failed');
          continue;
        }

        return result;
      } catch (error) {
        lastError = error;
        console.error(
          `[GameOrchestrator] Attempt ${attempt} failed for ${character.name}:`,
          error.message
        );

        if (attempt < this.maxRetries) {
          // Wait before retry
          const delay = Math.min(1000 * Math.pow(2, attempt), 10000);
          debug('GameOrchestrator', ` Waiting ${delay}ms before retry...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    // All retries failed
    console.error(
      `[GameOrchestrator] All ${this.maxRetries} attempts failed for ${character.name}`
    );
    return {
      assets: [],
      errors: [
        {
          phase: charType,
          message: `Failed to generate ${character.name} after ${this.maxRetries} attempts: ${lastError?.message}`,
          retryable: true,
          character: character.name,
        },
      ],
    };
  }

  /**
   * Generate cutscene with retry logic (via the generate_cutscene tool)
   * @param {CutsceneManager} cutscene - Cutscene.
   * @param {*} concept - Concept.
   * @returns {Promise<*>}
   */
  async generateCutsceneWithRetry(cutscene, concept) {
    let lastError = null;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const { cutscene: cutsceneContent } = await this.callTool('generate_cutscene', {
          description: `${cutscene.description} for "${concept.title}"`,
          characters: (cutscene.characters || []).map(c => c.toUpperCase()),
          mood: concept.mood,
          length: cutscene.trigger === 'intro' ? 'medium' : 'short',
        });

        // Validate cutscene content
        if (cutsceneContent && cutsceneContent.length > 50) {
          return cutsceneContent;
        }

        throw new Error('Cutscene content too short or empty');
      } catch (error) {
        lastError = error;
        console.error(`[GameOrchestrator] Cutscene attempt ${attempt} failed:`, error.message);

        if (attempt < this.maxRetries) {
          await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
      }
    }

    throw lastError || new Error('Cutscene generation failed');
  }

  /**
   * Generate all assets for a character
   * @param {Object} character - Character.
   * @param {*} folder - Folder.
   * @param {{ layoutName?: string, includeStates?: any, includePortrait?: any }} [options] - Options.
   * @returns {Promise<{ assets: Array<any>, errors: Array<any> }>}
   */
  async generateCharacterAssets(character, folder, options = {}) {
    const results = { assets: [], errors: [] };
    const name = this.sanitizeName(character.name);
    const layoutName = options.layoutName || 'character4';
    const layout = SPRITESHEET_LAYOUTS[layoutName];

    if (!layout) {
      throw new Error(`Unknown layout: ${layoutName}`);
    }

    // Generate sprite config
    const frames = calculateFrameCoordinates(layout);
    const spriteConfig = {
      type: 'sprite',
      src: `${name}.png`,
      sheetSize: layout.sheetSize,
      tileSize: layout.tileSize,
      frames,
      drawOffset: {},
      hotspotOffset: [0.5, 0.5, 0],
      state: 'intro',
      enableSpeech: true,
      bindCamera: folder === 'characters',
      displayName: character.displayName || character.name,
    };

    for (const dir of layout.directions) {
      spriteConfig.drawOffset[dir] = [-0.15, -0.15, -1];
    }

    // Add states for NPCs
    if (options.includeStates && character.personality) {
      spriteConfig.states = [
        {
          name: 'intro',
          next: 'idle',
          actions: [
            {
              type: 'dialogue',
              dialogue: `Greetings, traveler.`,
              callback: `npc_${name}`,
            },
          ],
        },
        { name: 'idle', next: 'idle', actions: [] },
      ];
    }

    // Add portrait reference
    if (options.includePortrait !== false) {
      spriteConfig.portraitSrc = `${name}_portrait.png`;
    }

    // Validate config
    const validated = validateSpriteConfig(spriteConfig, layoutName);
    // P6-10: invalid output cannot commit.
    if (!validated.valid) {
      throw new Error(
        `AI-generated sprite config failed validation: ${validated.errors.join('; ')}`
      );
    }

    results.assets.push({
      type: 'config',
      name: `${name}.json`,
      path: `sprites/${folder}/${name}.json`,
      content: JSON.stringify(validated.config, null, 2),
      contentType: 'application/json',
    });

    // Generate spritesheet (REQUIRED) — via the generate_spritesheet_image tool.
    // Layout dims come from the deterministic SPRITESHEET_LAYOUTS entry;
    // frame coordinates stay deterministic (built above), only pixels are AI.
    debug('GameOrchestrator', ` Generating spritesheet for ${name}...`);
    try {
      const { image: spritesheetBase64 } = await this.callTool('generate_spritesheet_image', {
        description:
          character.description || `${character.displayName || character.name} character sprite`,
        tileSize: layout.tileSize,
        directions: layout.directions.length,
        framesPerDirection: layout.framesPerDirection,
        sheetSize: layout.sheetSize,
        style: 'pixel art',
      });

      if (!spritesheetBase64) {
        throw new Error('Spritesheet generation returned empty result');
      }

      results.assets.push({
        type: 'image',
        subtype: 'spritesheet',
        name: `${name}.png`,
        path: `sprites/${folder}/${name}.png`,
        content: base64ToBlob(spritesheetBase64, 'image/png'),
        contentType: 'image/png',
        base64: spritesheetBase64,
      });

      debug('GameOrchestrator', ` ✓ Spritesheet generated for ${name}`);
    } catch (error) {
      console.error(`[GameOrchestrator] ✗ Spritesheet failed for ${name}:`, error.message);
      results.errors.push({
        phase: 'spritesheet',
        message: error.message,
        retryable: true,
        character: character.name,
      });
    }

    // Generate portrait (optional for monsters) — via the generate_portrait tool.
    if (options.includePortrait !== false) {
      debug('GameOrchestrator', ` Generating portrait for ${name}...`);
      try {
        const { image: portraitBase64 } = await this.callTool('generate_portrait', {
          description:
            character.description || `${character.displayName || character.name} portrait`,
          style: 'pixel art',
        });

        if (portraitBase64) {
          results.assets.push({
            type: 'image',
            subtype: 'portrait',
            name: `${name}_portrait.png`,
            path: `sprites/${folder}/${name}_portrait.png`,
            content: base64ToBlob(portraitBase64, 'image/png'),
            contentType: 'image/png',
            base64: portraitBase64,
          });
          debug('GameOrchestrator', ` ✓ Portrait generated for ${name}`);
        }
      } catch (error) {
        console.error(
          `[GameOrchestrator] Portrait failed for ${name} (non-critical):`,
          error.message
        );
        results.errors.push({
          phase: 'portrait',
          message: error.message,
          retryable: true,
          character: character.name,
        });
      }
    }

    return results;
  }

  /**
   * Generate zone configuration
   * @param {*} location - Location.
   * @param {*} concept - Concept.
   * @returns {Record<string, any>}
   */
  generateZoneConfig(location, concept) {
    const playerChar = concept.characters.find(c => c.type === 'player') || concept.characters[0];
    const npcsInZone = concept.characters.filter(c => c.type === 'npc').slice(0, 2);

    const sprites = [];

    // Add player
    if (playerChar) {
      sprites.push({
        id: 'avatar',
        type: `characters/${this.sanitizeName(playerChar.name)}`,
        pos: [7, 7, 0],
        facing: 'Down',
      });
    }

    // Add NPCs
    npcsInZone.forEach((npc, i) => {
      sprites.push({
        id: this.sanitizeName(npc.name),
        type: `npc/${this.sanitizeName(npc.name)}`,
        pos: [5 + i * 3, 5, 0],
        facing: 'Down',
        state: 'intro',
      });
    });

    return {
      bounds: [0, 0, 15, 15],
      tileset: 'common',
      mode: 'explore',
      sprites,
      lights: [
        {
          id: 'ambient',
          pos: [7, 7, 10],
          color: [1, 0.95, 0.9],
          density: 0.3,
          enabled: true,
        },
      ],
      scripts: concept.cutscenes.some(c => c.trigger === 'intro')
        ? [
            {
              id: 'intro',
              trigger: `zone/${this.sanitizeName(location.id)}_load`,
            },
          ]
        : [],
    };
  }

  /**
   * Generate tileset texture using AI — via the generate_tileset tool.
   * @param {string} setting - Game setting for theme
   * @returns {Promise<string>} Base64 image data
   */
  async generateTilesetTexture(setting) {
    const description = `${setting || 'fantasy'} RPG game tileset`;

    const { image: tilesetBase64 } = await this.callTool('generate_tileset', {
      description,
      tileSize: 16,
      columns: 16,
      rows: 16,
    });

    return tilesetBase64;
  }

  /** @returns {string} Base64 image data */
  createPlaceholderTilesetTexture() {
    return createPlaceholderTilesetTexture();
  }

  /** @returns {{ tileset: Record<string, any>, geometry: Record<string, any>, tiles: Record<string, any> }} */
  generateCompleteTileset() {
    return generateCompleteTileset();
  }

  /**
   * @param {number} width - Width.
   * @param {number} height - Height.
   * @returns {Array<Array<string>>}
   */
  generateSimpleCells(width, height) {
    return generateSimpleCells(width, height);
  }

  /**
   * @param {string} name - Name.
   * @returns {string}
   */
  sanitizeName(name) {
    return sanitizeName(name);
  }
}

/**
 * Factory function to create orchestrator
 * @param {Object} [options] - Options.
 * @returns {GamePackageOrchestrator}
 */
export function createGamePackageOrchestrator(options = {}) {
  return new GamePackageOrchestrator(options);
}

export default {
  GamePackageOrchestrator,
  GameConcept,
  createGamePackageOrchestrator,
};
