/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Asset generation, retry, and deterministic zone/tileset builders used by
 * `GamePackageOrchestrator`.
 */

import { base64ToBlob } from './imageGenerator.js';
import { SPRITESHEET_LAYOUTS, calculateFrameCoordinates } from './dslSpecifications.js';
import { validateSpriteConfig } from './assetValidation.js';
import { debug } from '../../../shared/debugLogger.js';
import { sanitizeName } from './gamePackageDefaults.js';

/**
 * Generate all assets (config + spritesheet + optional portrait) for a character.
 * @param {import('./gamePackageOrchestrator.js').GamePackageOrchestrator} orchestrator
 * @param {object} character
 * @param {string} folder
 * @param {{ layoutName?: string, includeStates?: boolean, includePortrait?: boolean }} [options]
 * @returns {Promise<{ assets: Array<any>, errors: Array<any> }>}
 */
export async function buildCharacterAssets(orchestrator, character, folder, options = {}) {
  const results = { assets: [], errors: [] };
  const name = orchestrator.sanitizeName(character.name);
  const layoutName = options.layoutName || 'character4';
  const layout = SPRITESHEET_LAYOUTS[layoutName];

  if (!layout) {
    throw new Error(`Unknown layout: ${layoutName}`);
  }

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

  if (options.includePortrait !== false) {
    spriteConfig.portraitSrc = `${name}_portrait.png`;
  }

  const validated = validateSpriteConfig(spriteConfig, layoutName);
  // P6-10: invalid output cannot commit.
  if (!validated.valid) {
    throw new Error(`AI-generated sprite config failed validation: ${validated.errors.join('; ')}`);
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
    const { image: spritesheetBase64 } = await orchestrator.callTool('generate_spritesheet_image', {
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
      const { image: portraitBase64 } = await orchestrator.callTool('generate_portrait', {
        description: character.description || `${character.displayName || character.name} portrait`,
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
 * Generate character assets with exponential backoff retries.
 * @param {import('./gamePackageOrchestrator.js').GamePackageOrchestrator} orchestrator
 * @param {object} character
 * @param {string} folder
 * @param {object} [options]
 * @param {string} [charType]
 * @returns {Promise<{ assets: Array<any>, errors: Array<any> }>}
 */
export async function buildCharacterAssetsWithRetry(
  orchestrator,
  character,
  folder,
  options = {},
  charType = 'character'
) {
  let lastError = null;

  for (let attempt = 1; attempt <= orchestrator.maxRetries; attempt++) {
    try {
      debug(
        'GameOrchestrator',
        ` Attempt ${attempt}/${orchestrator.maxRetries} for ${character.name}`
      );

      const result = await orchestrator.generateCharacterAssets(character, folder, options);
      const hasConfig = result.assets.some(a => a.type === 'config');
      const hasImage = result.assets.some(a => a.type === 'image');

      if (hasConfig && hasImage) {
        debug('GameOrchestrator', ` ✓ Successfully generated ${character.name}`);
        return result;
      }

      if (hasConfig && !hasImage && attempt < orchestrator.maxRetries) {
        debug('GameOrchestrator', ` Partial success for ${character.name}, retrying for image...`);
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

      if (attempt < orchestrator.maxRetries) {
        const delay = Math.min(1000 * Math.pow(2, attempt), 10000);
        debug('GameOrchestrator', ` Waiting ${delay}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  console.error(
    `[GameOrchestrator] All ${orchestrator.maxRetries} attempts failed for ${character.name}`
  );
  return {
    assets: [],
    errors: [
      {
        phase: charType,
        message: `Failed to generate ${character.name} after ${orchestrator.maxRetries} attempts: ${lastError?.message}`,
        retryable: true,
        character: character.name,
      },
    ],
  };
}

/**
 * Generate a cutscene script with retry logic via the `generate_cutscene` tool.
 * @param {import('./gamePackageOrchestrator.js').GamePackageOrchestrator} orchestrator
 * @param {object} cutscene
 * @param {object} concept
 * @returns {Promise<string>}
 */
export async function buildCutsceneWithRetry(orchestrator, cutscene, concept) {
  let lastError = null;

  for (let attempt = 1; attempt <= orchestrator.maxRetries; attempt++) {
    try {
      const { cutscene: cutsceneContent } = await orchestrator.callTool('generate_cutscene', {
        description: `${cutscene.description} for "${concept.title}"`,
        characters: (cutscene.characters || []).map(c => c.toUpperCase()),
        mood: concept.mood,
        length: cutscene.trigger === 'intro' ? 'medium' : 'short',
      });

      if (cutsceneContent && cutsceneContent.length > 50) {
        return cutsceneContent;
      }

      throw new Error('Cutscene content too short or empty');
    } catch (error) {
      lastError = error;
      console.error(`[GameOrchestrator] Cutscene attempt ${attempt} failed:`, error.message);

      if (attempt < orchestrator.maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  throw lastError || new Error('Cutscene generation failed');
}

/**
 * Generate the 3 JSON tileset files plus AI-generated (or placeholder) `tileset.png`.
 * @param {import('./gamePackageOrchestrator.js').GamePackageOrchestrator} orchestrator
 * @param {string} setting
 * @returns {Promise<Array<object>>}
 */
export async function buildTilesetAssets(orchestrator, setting) {
  const assets = [];
  const tilesetFiles = orchestrator.generateCompleteTileset(setting);

  assets.push(
    {
      type: 'config',
      subtype: 'tileset',
      name: 'tileset.json',
      path: 'tilesets/common/tileset.json',
      content: JSON.stringify(tilesetFiles.tileset, null, 2),
      contentType: 'application/json',
    },
    {
      type: 'config',
      subtype: 'geometry',
      name: 'geometry.json',
      path: 'tilesets/common/geometry.json',
      content: JSON.stringify(tilesetFiles.geometry, null, 2),
      contentType: 'application/json',
    },
    {
      type: 'config',
      subtype: 'tiles',
      name: 'tiles.json',
      path: 'tilesets/common/tiles.json',
      content: JSON.stringify(tilesetFiles.tiles, null, 2),
      contentType: 'application/json',
    }
  );

  debug('GameOrchestrator', ' Generating tileset texture...');
  try {
    const tilesetImageBase64 = await orchestrator.generateTilesetTexture(setting);
    if (tilesetImageBase64) {
      assets.push({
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
    const placeholderBase64 = orchestrator.createPlaceholderTilesetTexture();
    assets.push({
      type: 'image',
      subtype: 'tileset-texture',
      name: 'tileset.png',
      path: 'tilesets/common/tileset.png',
      content: base64ToBlob(placeholderBase64, 'image/png'),
      contentType: 'image/png',
      base64: placeholderBase64,
    });
  }

  return assets;
}

/**
 * Build deterministic starting zone configuration for a concept.
 * @param {object} location
 * @param {object} concept
 * @returns {Record<string, any>}
 */
export function buildZoneConfig(location, concept) {
  const playerChar = concept.characters.find(c => c.type === 'player') || concept.characters[0];
  const npcsInZone = concept.characters.filter(c => c.type === 'npc').slice(0, 2);

  const sprites = [];

  if (playerChar) {
    sprites.push({
      id: 'avatar',
      type: `characters/${sanitizeName(playerChar.name)}`,
      pos: [7, 7, 0],
      facing: 'Down',
    });
  }

  npcsInZone.forEach((npc, i) => {
    sprites.push({
      id: sanitizeName(npc.name),
      type: `npc/${sanitizeName(npc.name)}`,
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
            trigger: `zone/${sanitizeName(location.id)}_load`,
          },
        ]
      : [],
  };
}
