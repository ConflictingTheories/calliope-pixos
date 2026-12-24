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
import { runTool } from './aiTools.js';
import { validateManifest } from './assetValidation.js';
import { debug } from '../../../shared/debugLogger.js';
import { AssetTracker, GameConcept } from './gameConceptModel.js';
import {
  createPlaceholderTilesetTexture,
  generateCompleteTileset,
  generateSimpleCells,
  sanitizeName,
} from './gamePackageDefaults.js';
import {
  buildCharacterAssets,
  buildCharacterAssetsWithRetry,
  buildCutsceneWithRetry,
  buildTilesetAssets,
  buildZoneConfig,
} from './gamePackageAssetBuilders.js';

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
      // STEP 1: Analyze the game concept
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

      const assetPaths = {
        sprites: [],
        cutscenes: [],
        maps: [],
        tilesets: ['common'],
        modes: ['explore'],
      };

      // STEP 2: Generate PLAYER character (REQUIRED)
      debug('GameOrchestrator', ' STEP 2: Generating PLAYER character...');
      this.onStatusChange({
        phase: 'generating',
        message: 'Creating player character (REQUIRED)...',
      });

      const playerChar = concept.characters.find(c => c.type === 'player') || concept.characters[0];
      if (!playerChar) {
        throw new Error('CRITICAL: No player character in game concept!');
      }

      const playerAssets = await this.generateCharacterAssetsWithRetry(
        playerChar,
        'characters',
        { layoutName: 'character4', includePortrait: true },
        'player'
      );
      results.assets.push(...playerAssets.assets);
      results.errors.push(...playerAssets.errors);

      for (const asset of playerAssets.assets) {
        if (asset.type === 'config') this.tracker.markGenerated('player-sprite-config', asset.path);
        if (asset.type === 'image' && asset.subtype === 'spritesheet') {
          this.tracker.markGenerated('player-sprite-image', asset.path);
        }
      }
      if (playerAssets.assets.length > 0) {
        assetPaths.sprites.push(`characters/${this.sanitizeName(playerChar.name)}`);
      }

      this.onProgress({ current: 2, step: 2, total: 9, message: 'Player character created' });

      // STEP 3: Generate NPC characters (REQUIRED - at least 1)
      debug('GameOrchestrator', ' STEP 3: Generating NPC characters...');
      this.onStatusChange({ phase: 'generating', message: 'Creating NPCs (REQUIRED)...' });

      const npcs = concept.characters.filter(c => c.type === 'npc');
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
        const npcAssets = await this.generateCharacterAssetsWithRetry(
          npc,
          'npc',
          { layoutName: 'npc', includeStates: true, includePortrait: true },
          'npc'
        );
        results.assets.push(...npcAssets.assets);
        results.errors.push(...npcAssets.errors);

        for (const asset of npcAssets.assets) {
          if (asset.type === 'config') this.tracker.markGenerated('npc-sprite-config', asset.path);
          if (asset.type === 'image' && asset.subtype === 'spritesheet') {
            this.tracker.markGenerated('npc-sprite-image', asset.path);
          }
        }
        if (npcAssets.assets.length > 0) {
          assetPaths.sprites.push(`npc/${this.sanitizeName(npc.name)}`);
        }
      }

      this.onProgress({ current: 3, step: 3, total: 9, message: 'NPCs created' });

      // STEP 4: Generate enemies (optional)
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

      // STEP 5: Generate CUTSCENES (REQUIRED - at least intro)
      debug('GameOrchestrator', ' STEP 5: Generating cutscenes (REQUIRED)...');
      this.onStatusChange({ phase: 'generating', message: 'Writing cutscenes (REQUIRED)...' });

      const introCutscene =
        concept.cutscenes.find(c => c.trigger === 'intro') || concept.cutscenes[0];
      if (!introCutscene) {
        concept.cutscenes.unshift({
          id: 'intro',
          trigger: 'intro',
          description: `Introduction to ${concept.title}. The hero begins their journey.`,
          characters: [playerChar.name, npcs[0]?.name].filter(Boolean),
        });
      }

      for (const cutscene of concept.cutscenes.slice(0, 3)) {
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

      // STEP 6: Generate NPC scripts
      debug('GameOrchestrator', ' STEP 6: Generating scripts...');
      this.onStatusChange({ phase: 'generating', message: 'Writing NPC scripts...' });

      for (const npc of npcs.slice(0, 3)) {
        try {
          const { script: scriptContent } = await this.callTool('generate_script', {
            description: `${npc.displayName || npc.name}: ${npc.personality || 'friendly'} ${npc.role || 'villager'}`,
            triggerType: 'npc',
            spriteName: this.sanitizeName(npc.name),
          });

          const scriptPath = `triggers/npc_${this.sanitizeName(npc.name)}.pxs`;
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

      // STEP 7: Generate TILESET (REQUIRED - 3 files + atlas image)
      debug('GameOrchestrator', ' STEP 7: Generating tileset (REQUIRED)...');
      this.onStatusChange({ phase: 'generating', message: 'Creating tileset (REQUIRED)...' });

      try {
        const tilesetAssets = await buildTilesetAssets(this, concept.setting);
        results.assets.push(...tilesetAssets);
        this.tracker.markGenerated('tileset', 'tilesets/common/tileset.json');
      } catch (error) {
        console.error('[GameOrchestrator] Tileset generation failed:', error.message);
        results.errors.push({ phase: 'tileset', message: error.message, retryable: true });
      }

      this.onProgress({ current: 7, step: 7, total: 9, message: 'Tileset created' });

      // STEP 8: Generate MAP (REQUIRED)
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

      // STEP 9: Generate MANIFEST (REQUIRED)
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

      // FINAL VALIDATION
      const stats = this.tracker.getStats();
      const missing = this.tracker.getMissingRequirements();

      results.validation = {
        isComplete: this.tracker.isComplete(),
        stats,
        missing,
        generated: this.tracker.generated,
      };

      if (!this.tracker.isComplete()) {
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
  generateCharacterAssetsWithRetry(character, folder, options = {}, charType = 'character') {
    return buildCharacterAssetsWithRetry(this, character, folder, options, charType);
  }

  /**
   * Generate cutscene with retry logic (via the generate_cutscene tool)
   * @param {CutsceneManager} cutscene - Cutscene.
   * @param {*} concept - Concept.
   * @returns {Promise<*>}
   */
  generateCutsceneWithRetry(cutscene, concept) {
    return buildCutsceneWithRetry(this, cutscene, concept);
  }

  /**
   * Generate all assets for a character
   * @param {Object} character - Character.
   * @param {*} folder - Folder.
   * @param {{ layoutName?: string, includeStates?: any, includePortrait?: any }} [options] - Options.
   * @returns {Promise<{ assets: Array<any>, errors: Array<any> }>}
   */
  generateCharacterAssets(character, folder, options = {}) {
    return buildCharacterAssets(this, character, folder, options);
  }

  /**
   * Generate zone configuration
   * @param {*} location - Location.
   * @param {*} concept - Concept.
   * @returns {Record<string, any>}
   */
  generateZoneConfig(location, concept) {
    return buildZoneConfig(location, concept);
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
