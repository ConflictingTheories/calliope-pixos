/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * AI Generator - MCP-Style Tool Layer
 * Discrete, JSON-schema-defined tools the model acts through —
 * mirroring the MCP tool pattern used elsewhere in this ecosystem
 * (cf. zine-editor's `server.cjs` MCP implementation). Each tool
 * declares a name, description, input schema, and handler.
 * Orchestrators dispatch through `runTool` instead of bespoke
 * prompt chains, so new capabilities are added by registering a
 * tool, not by rewriting flows.
 * Tool handlers delegate to the existing generator modules; this
 * layer adds validation, uniform results, and a single place for
 * the model-facing contract.
 */

import {
  generateSpriteConfig,
  generateCutscene,
  generateScript,
  generateManifest,
} from './textGenerator.js';
import { generateSpritesheet, generateTileset, generatePortrait } from './imageGenerator.js';
import { generateSpeech, synthesizeScoreToWav, synthesizeSfxToWav } from './audioGenerator.js';
import aiService from './aiService.js';
import {
  generateCharacterBuildOffline,
  generateNetworkConfig,
  generateProceduralGlb,
  generateProceduralMap,
  generateProceduralOverlaySheet,
} from './proceduralGenerators.js';
import { CHARACTER_SCHEMA_PRESETS } from 'pixospritz-specs';
import { createGltfWebGLViewer } from '../../../previews/model-preview/gltfWebGLRenderer.js';
import { parse3DModelAsset } from '../../../previews/model-preview/gltfAssetParser.js';
import {
  bakeFromGltfViewer,
  buildBakedSpriteDefinition,
  buildBlenderCommand,
  buildSpritePixoscriptDeclaration,
  sanitizeSpriteId,
  selectCoreRpgClips,
} from '../../../previews/model-preview/spriteBakerEngine.js';

/**
 * Finds a matching 3D model (.glb / .gltf / .obj) in the project repository for a
 * sprite description or explicit modelPath, allowing the AI flow to bake
 * deterministically with zero LLM/image-gen tokens.
 * @param {ProjectRepository} repo - Repo.
 * @param {string} modelPath - Model path.
 * @param {string} [hint] - Hint.
 * @returns {Promise<null>}
 */
async function findMatchingProjectModel(repo, modelPath, hint = '') {
  if (!repo || typeof repo.list !== 'function') return null;
  if (modelPath) return modelPath;
  try {
    const all = await repo.list('');
    const models = (Array.isArray(all) ? all : []).filter(p => /\.(glb|gltf|obj)$/i.test(p));
    if (models.length === 0) return null;
    const tokens = String(hint || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(t => t.length >= 3);
    if (tokens.length === 0) return null;
    return (
      models.find(m => {
        const base = m.split('/').pop().toLowerCase();
        return tokens.some(tok => base.includes(tok));
      }) || null
    );
  } catch {
    return null;
  }
}

/**
 * Minimal JSON-schema validation for tool args: required fields
 * plus primitive type checks. This is a gate, not a full validator —
 * generation handlers do their own deep validation.
 * @param {Record<string, any>} schema - Schema.
 * @param {Array} args - Args.
 * @returns {{ valid: boolean, errors: string[] }|{ valid: boolean, errors: Array<any> }}
 */
export function validateToolArgs(schema, args) {
  const errors = [];
  if (typeof args !== 'object' || args === null) {
    return { valid: false, errors: ['args must be an object'] };
  }
  const required = schema.required ?? [];
  for (const key of required) {
    if (args[key] === undefined || args[key] === null) {
      errors.push(`missing required field: ${key}`);
    }
  }
  const props = schema.properties ?? {};
  for (const [key, def] of Object.entries(props)) {
    if (args[key] === undefined) continue;
    const t = def.type;
    if (!t) continue;
    const v = args[key];
    const ok =
      (t === 'string' && typeof v === 'string') ||
      (t === 'number' && typeof v === 'number') ||
      (t === 'integer' && Number.isInteger(v)) ||
      (t === 'boolean' && typeof v === 'boolean') ||
      (t === 'array' && Array.isArray(v)) ||
      (t === 'object' && typeof v === 'object' && v !== null);
    if (!ok) errors.push(`field ${key} must be ${t}`);
    if (def.enum && !def.enum.includes(v)) {
      errors.push(`field ${key} must be one of: ${def.enum.join(', ')}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * @param {string} name - Name.
 * @param {*} description - Description.
 * @param {*} inputSchema - Input schema.
 * @param {Function} handler - Handler.
 * @returns {{ name: any, description: any, inputSchema: any, handler: any }}
 */
const tool = (name, description, inputSchema, handler) => ({
  name,
  description,
  inputSchema,
  handler,
});

export const AI_TOOLS = [
  tool(
    'bake_3d_sprite',
    'Deterministically bake a 3D .glb/.gltf/.obj model into a PixoSpritz 2.5HD sprite config, PixoScript action declaration, and (in browser WebGL2) PNG spritesheet with ZERO LLM or image-gen tokens. Prefer this over generate_sprite whenever a 3D model exists.',
    {
      type: 'object',
      required: ['modelPath'],
      properties: {
        modelPath: { type: 'string' },
        spriteId: { type: 'string' },
        cellWidth: { type: 'integer' },
        cellHeight: { type: 'integer' },
        directions: { type: 'integer' },
        framesPerClip: { type: 'integer' },
        fps: { type: 'integer' },
        clips: { type: 'array' },
        preset: { type: 'string', enum: ['character', 'npc', 'monster', 'item'] },
      },
    },
    async (args, ctx) => {
      const repo = ctx?.projectRepository;
      let rawBytes = args.modelBytes || null;
      let mtlText = '';
      if (!rawBytes) {
        if (!repo || typeof repo.read !== 'function') {
          throw new Error('No project repository or modelBytes provided for bake_3d_sprite');
        }
        const isObj = /\.obj$/i.test(args.modelPath);
        rawBytes = await repo.read(args.modelPath, { as: isObj ? 'text' : 'bytes' });
        if (isObj) {
          const mtlPath = args.modelPath.replace(/\.obj$/i, '.mtl');
          try {
            mtlText = await repo.read(mtlPath, { as: 'text' });
          } catch {
            mtlText = '';
          }
        }
      }
      const asset = parse3DModelAsset(rawBytes, { fileName: args.modelPath, mtlText });
      const id = sanitizeSpriteId(args.spriteId || args.modelPath.split('/').pop());
      const cellWidth = args.cellWidth ?? 96;
      const cellHeight = args.cellHeight ?? 128;
      const dirCount = args.directions ?? 8;
      const framesPerClip = args.framesPerClip ?? 4;
      const fps = args.fps ?? 8;

      const discovered = asset.animations.map(a => a.name);
      const chosenClipNames =
        Array.isArray(args.clips) && args.clips.length > 0
          ? args.clips
          : selectCoreRpgClips(discovered, 6);
      const clipSpecs =
        chosenClipNames.length > 0
          ? chosenClipNames.map(name => ({ name, frameCount: framesPerClip, fps }))
          : [{ name: 'idle', frameCount: framesPerClip, fps, loop: true }];

      const config = buildBakedSpriteDefinition({
        spriteId: id,
        cellWidth,
        cellHeight,
        dirCount,
        clips: clipSpecs,
        type: args.preset || 'npc',
        sourceModel: args.modelPath,
      });
      const pixoscriptDeclaration = buildSpritePixoscriptDeclaration(id, config);

      // If running in a browser with WebGL2 canvas support, also render the PNG sheet directly
      let image = null;
      if (typeof document !== 'undefined') {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = cellWidth * 2;
          canvas.height = cellHeight * 2;
          const viewer = createGltfWebGLViewer(canvas, asset, { interactive: false });
          try {
            const sheetCanvas = await bakeFromGltfViewer(viewer, {
              cellWidth,
              cellHeight,
              dirCount,
              clips: clipSpecs,
              filterOpts: {
                pixelate: true,
                outline: true,
                groundShadow: true,
                posterizeLevels: 12,
              },
            });
            image = sheetCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
          } finally {
            viewer.dispose();
          }
        } catch {
          // Headless/non-WebGL environment: still return deterministic config + PixoScript + Blender CLI
        }
      }

      return {
        spriteId: id,
        config,
        image,
        pixoscriptDeclaration,
        discoveredClips: discovered,
        selectedClips: chosenClipNames,
        externalTextures: asset.externalTextures,
        blenderCommand: buildBlenderCommand({
          blendFile: args.modelPath,
          spriteId: id,
          cellWidth,
          cellHeight,
          dirCount,
          framesPerClip,
          actions: chosenClipNames,
          fps,
        }),
        tokensSaved: true,
        source: '3d-sprite-baker',
      };
    }
  ),

  tool(
    'generate_sprite',
    'Generate a sprite config (JSON) and its spritesheet image for a character, NPC, monster, or item. Automatically delegates to bake_3d_sprite (0 tokens) when a matching 3D .glb/.gltf model is available in the project.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        modelPath: { type: 'string' },
        preset: { type: 'string', enum: ['character', 'npc', 'monster', 'item'] },
        tileSize: { type: 'integer' },
        directions: { type: 'integer' },
        framesPerDirection: { type: 'integer' },
      },
    },
    async (args, ctx) => {
      // Token-saving fast path: if a 3D model is explicitly provided or matched in projectRepository,
      // bake deterministically via 3D Sprite Baker instead of burning LLM + image-gen tokens.
      const matchedModel = await findMatchingProjectModel(
        ctx?.projectRepository,
        args.modelPath,
        args.description
      );
      if (matchedModel) {
        const baked = await runTool(
          'bake_3d_sprite',
          {
            modelPath: matchedModel,
            cellWidth: args.tileSize ?? 96,
            cellHeight: args.tileSize ? Math.round(args.tileSize * 1.333) : 128,
            directions: args.directions ?? 8,
            framesPerClip: args.framesPerDirection ?? 4,
            preset: args.preset ?? 'character',
          },
          ctx
        );
        if (baked.ok) {
          return {
            ...baked.result,
            spriteConfig: {
              tileSize: baked.result.config.tileSize,
              directions: args.directions ?? 8,
              framesPerDirection: args.framesPerDirection ?? 4,
              preset: args.preset ?? 'character',
            },
          };
        }
      }

      const spriteConfig = {
        tileSize: args.tileSize ?? 32,
        directions: args.directions ?? 4,
        framesPerDirection: args.framesPerDirection ?? 4,
        preset: args.preset ?? 'character',
      };
      const config = await generateSpriteConfig(args.description, spriteConfig);
      const image = await generateSpritesheet(args.description, spriteConfig);
      return { config, image, spriteConfig };
    }
  ),

  tool(
    'generate_sprite_config',
    'Generate only the sprite config JSON (frame layout, directions) without any image.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        preset: { type: 'string', enum: ['character', 'npc', 'monster', 'item'] },
        tileSize: { type: 'integer' },
        directions: { type: 'integer' },
        framesPerDirection: { type: 'integer' },
      },
    },
    async (args, ctx) => {
      const spriteConfig = {
        tileSize: args.tileSize ?? 32,
        directions: args.directions ?? 4,
        framesPerDirection: args.framesPerDirection ?? 4,
        preset: args.preset ?? 'character',
      };
      const config = await generateSpriteConfig(args.description, spriteConfig);
      return { config, spriteConfig };
    }
  ),

  tool(
    'generate_spritesheet_image',
    'Generate only the spritesheet image (base64 PNG) for given sprite parameters.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        // tileSize accepts an integer (square) or [width, height]; directions
        // accepts a count or an array of direction codes (length is used).
        tileSize: {},
        directions: {},
        framesPerDirection: { type: 'integer' },
        style: { type: 'string' },
        sheetSize: { type: 'array' },
      },
    },
    async (args, ctx) => {
      const t = args.tileSize ?? 32;
      const tileSize = Array.isArray(t) ? t : [t, t];
      const d = args.directions ?? 4;
      const directions = Array.isArray(d) ? d.length : d;
      const image = await generateSpritesheet(args.description, {
        tileSize,
        directions,
        framesPerDirection: args.framesPerDirection ?? 4,
        sheetSize: args.sheetSize,
        style: args.style,
        onRetry: ctx?.onRetry,
      });
      return { image };
    }
  ),

  tool(
    'generate_tileset',
    'Generate a tileset texture image plus tile metadata for a map theme.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        tileSize: { type: 'integer' },
        columns: { type: 'integer' },
        rows: { type: 'integer' },
      },
    },
    async (args, ctx) => {
      const config = {
        tileSize: args.tileSize ?? 32,
        columns: args.columns ?? 8,
        rows: args.rows ?? 8,
      };
      // generateTileset reads `cols`, not `columns` — map explicitly.
      const image = await generateTileset(args.description, {
        tileSize: config.tileSize,
        cols: config.columns,
        rows: config.rows,
        onRetry: ctx?.onRetry,
      });
      return { image, config };
    }
  ),

  tool(
    'generate_audio',
    'Generate speech audio for dialogue or narration. Uses the configured local TTS endpoint when available.',
    {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string' },
        voice: { type: 'string' },
        format: { type: 'string', enum: ['mp3', 'wav', 'ogg'] },
      },
    },
    async (args, ctx) => {
      const audio = await generateSpeech(args.text, {
        voice: args.voice,
        format: args.format,
        onRetry: ctx?.onRetry,
      });
      return { audio, format: args.format ?? 'mp3' };
    }
  ),

  tool(
    'generate_script',
    'Generate a PixoScript behavior script for a trigger type (callback, interaction, zone enter, etc.).',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        triggerType: { type: 'string' },
        spriteName: { type: 'string' },
      },
    },
    async (args, ctx) => {
      const contextSummary = ctx?.assembledContext?.summary ?? '';
      const script = await generateScript(args.description, args.triggerType ?? 'callback', {
        context: contextSummary,
        spriteName: args.spriteName,
      });
      return { script };
    }
  ),

  tool(
    'generate_cutscene',
    'Generate a cutscene definition (dialogue, camera, events) from a description.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        characters: { type: 'array' },
        mood: { type: 'string' },
        length: { type: 'string', enum: ['short', 'medium', 'long'] },
      },
    },
    async (args, ctx) => {
      const contextSummary = ctx?.assembledContext?.summary ?? '';
      const cutscene = await generateCutscene(args.description, {
        context: contextSummary,
        characters: args.characters,
        mood: args.mood,
        length: args.length,
      });
      return { cutscene };
    }
  ),

  tool(
    'generate_portrait',
    'Generate a character portrait image.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        size: { type: 'string' },
        style: { type: 'string' },
      },
    },
    async (args, ctx) => {
      const image = await generatePortrait(args.description, {
        size: args.size,
        style: args.style,
        onRetry: ctx?.onRetry,
      });
      return { image };
    }
  ),

  tool(
    'analyze_game_concept',
    'Analyze a high-level game description into structured concept data (title, genre, characters, locations, items, quests, cutscenes). Returns parsed conceptData for the caller to validate.',
    {
      type: 'object',
      required: ['prompt'],
      properties: {
        prompt: { type: 'string' },
        temperature: { type: 'number' },
      },
    },
    async (args, ctx) => {
      const systemPrompt = `You are an expert game designer. Analyze the game concept and extract structured information.

Return ONLY valid JSON with this structure:
{
  "title": "Game Title",
  "genre": "rpg|action|puzzle|adventure",
  "setting": "fantasy|sci-fi|modern|medieval|post-apocalyptic",
  "synopsis": "Brief 2-3 sentence game synopsis",
  "mood": "adventurous|dark|whimsical|serious|comedic",
  "characters": [
    {
      "name": "character_id",
      "displayName": "Character Name",
      "type": "player|npc|enemy",
      "description": "Visual description for sprite generation - be specific about clothing, colors, features",
      "role": "hero|merchant|guard|villain|etc",
      "personality": "friendly|grumpy|mysterious|etc"
    }
  ],
  "locations": [
    {
      "id": "location_id",
      "name": "Location Name",
      "type": "town|dungeon|forest|castle|etc",
      "description": "Visual description for backdrop/tileset"
    }
  ],
  "items": [
    {
      "id": "item_id",
      "name": "Item Name",
      "type": "weapon|armor|consumable|key",
      "description": "Visual description"
    }
  ],
  "quests": [
    {
      "id": "quest_id",
      "title": "Quest Title",
      "giver": "character_id",
      "description": "Quest objective",
      "reward": "What player gets"
    }
  ],
  "cutscenes": [
    {
      "id": "cutscene_id",
      "trigger": "intro|quest_start|quest_complete|boss_defeat",
      "description": "What happens in this cutscene - be detailed",
      "characters": ["char1", "char2"]
    }
  ]
}

CRITICAL REQUIREMENTS:
- You MUST include at least 1 character with type "player"
- You MUST include at least 1 character with type "npc"
- You MUST include at least 1 location
- You MUST include at least 1 cutscene with trigger "intro"
- Character descriptions should be VISUAL - describe appearance for sprite generation
- Make it a coherent, playable game`;

      const analysisPrompt = `Analyze and design a game based on this concept:

${args.prompt}

Extract all characters, locations, items, quests, and plan cutscenes.
Make it a coherent, playable game with clear progression.
ENSURE you have at least: 1 player, 1 NPC, 1 location, 1 intro cutscene.
RESPOND WITH ONLY VALID JSON, NO MARKDOWN, NO EXPLANATION.`;

      const response = await aiService.chatCompletion(analysisPrompt, systemPrompt, null, {
        temperature: args.temperature ?? 0.7,
      });

      let conceptData;
      if (typeof response === 'string') {
        const jsonMatch = response.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
          throw new Error('AI did not return JSON for game concept');
        }
        try {
          conceptData = JSON.parse(jsonMatch[0]);
        } catch (parseError) {
          throw new Error('AI returned invalid JSON for game concept');
        }
      } else if (typeof response === 'object' && response !== null) {
        conceptData = response;
      } else {
        throw new Error('AI returned empty or invalid response');
      }
      return { conceptData };
    }
  ),

  tool(
    'create_spritz_scaffold',
    'Create a PixoSpritz cartridge scaffold: manifest.json plus folder structure for a new interactive spritz/game.',
    {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        author: { type: 'string' },
      },
    },
    async (args, ctx) => {
      const assets = ctx?.assetInventory ?? {};
      const manifest = {
        title: args.title,
        description: args.description ?? '',
        author: args.author ?? '',
        ...generateManifest(assets),
      };
      return {
        manifest,
        folders: ['sprites/', 'tilesets/', 'audio/', 'scripts/', 'cutscenes/', 'maps/'],
      };
    }
  ),

  tool(
    'list_project_assets',
    'List the assets currently in the project (from the ProjectRepository). A context tool for the model.',
    {
      type: 'object',
      properties: {
        kind: { type: 'string' },
      },
    },
    async (args, ctx) => {
      const repo = ctx?.projectRepository;
      if (!repo || typeof repo.list !== 'function')
        throw new Error('No project repository in context');
      const assets = await repo.list(args.kind);
      return { assets };
    }
  ),

  tool(
    'generate_story_arc',
    'Generate structured story/narrative/plot/quest arcs using the specialist story model (<=16GB) with offline template fallback.',
    {
      type: 'object',
      required: ['prompt'],
      properties: {
        prompt: { type: 'string' },
        chapters: { type: 'integer' },
        tone: { type: 'string' },
      },
    },
    async args => {
      const chapters = Math.max(1, Math.min(12, args.chapters ?? 3));
      const systemPrompt =
        'You are a game narrative designer. Return ONLY valid JSON with { title, premise, tone, chapters: [{ id, title, summary, quests: [{ id, title, objective }] }], loreHooks: [] }.';
      try {
        const res = await aiService.chatCompletion(
          `Create a ${chapters}-chapter game story arc (${args.tone || 'adventurous'}): ${args.prompt}`,
          systemPrompt,
          { type: 'object' },
          { task: 'story', temperature: 0.75 }
        );
        if (res && typeof res === 'object' && res.chapters) {
          return { story: res, source: 'local-llm' };
        }
      } catch {
        // Offline deterministic fallback
      }
      return {
        source: 'offline-template',
        story: {
          title: args.prompt.slice(0, 48) || 'Chronicle of the Sanctum',
          premise: args.prompt,
          tone: args.tone || 'adventurous',
          chapters: Array.from({ length: chapters }, (_, i) => ({
            id: `chapter_${i + 1}`,
            title: `Chapter ${i + 1}`,
            summary: `Act ${i + 1} progression for: ${args.prompt}`,
            quests: [
              {
                id: `quest_${i + 1}_main`,
                title: `Stage ${i + 1} Objective`,
                objective: `Explore and overcome the trial of Chapter ${i + 1}`,
              },
            ],
          })),
          loreHooks: ['Ancient relic awakening', 'Rival faction intrigue'],
        },
      };
    }
  ),

  tool(
    'generate_dialogue',
    'Generate branching character dialogue lines for NPCs and cutscenes using the specialist dialogue model with offline fallback.',
    {
      type: 'object',
      required: ['prompt'],
      properties: {
        prompt: { type: 'string' },
        speakers: { type: 'array' },
        linesCount: { type: 'integer' },
      },
    },
    async args => {
      const speakers =
        Array.isArray(args.speakers) && args.speakers.length > 0
          ? args.speakers
          : ['Hero', 'Guide'];
      const linesCount = Math.max(2, Math.min(24, args.linesCount ?? 6));
      try {
        const res = await aiService.chatCompletion(
          `Write ${linesCount} RPG dialogue lines between ${speakers.join(', ')} about: ${args.prompt}`,
          'Return ONLY valid JSON: { lines: [{ speaker, emotion, text, choiceNext }] }.',
          { type: 'object' },
          { task: 'dialogue', temperature: 0.8 }
        );
        if (res && Array.isArray(res.lines)) {
          return { dialogue: res, source: 'local-llm' };
        }
      } catch {
        // Offline deterministic fallback
      }
      return {
        source: 'offline-template',
        dialogue: {
          topic: args.prompt,
          lines: Array.from({ length: linesCount }, (_, i) => ({
            speaker: speakers[i % speakers.length],
            emotion: i % 2 === 0 ? 'determined' : 'curious',
            text: `[${speakers[i % speakers.length]}] ${args.prompt} (beat ${i + 1})`,
          })),
        },
      };
    }
  ),

  tool(
    'generate_map_level',
    'Generate a playable PixoSpritz map.json with heightmap, spawn, portals, and lighting using the level_design specialist + procedural layout.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        id: { type: 'string' },
        width: { type: 'integer' },
        height: { type: 'integer' },
        theme: { type: 'string' },
      },
    },
    async args => {
      const id = sanitizeSpriteId(args.id || args.description.split(/\s+/).slice(0, 2).join('_'));
      const width = args.width ?? 16;
      const height = args.height ?? 16;
      const theme = args.theme || args.description;
      const baseMap = generateProceduralMap({
        id,
        name: args.description.slice(0, 40) || id,
        width,
        height,
        theme,
      });

      try {
        const llmPatch = await aiService.chatCompletion(
          `Design RPG encounter & portal metadata for a ${width}x${height} ${theme} map: ${args.description}`,
          'Return ONLY valid JSON with { name, theme, ambientNote, encounterHints: [] }.',
          { type: 'object' },
          { task: 'level_design', temperature: 0.6 }
        );
        if (llmPatch && typeof llmPatch === 'object') {
          return {
            map: { ...baseMap, ...(llmPatch.name ? { name: llmPatch.name } : {}) },
            path: `maps/${id}/map.json`,
            source: 'local-llm+procedural',
          };
        }
      } catch {
        // Offline procedural fallback
      }
      return {
        map: baseMap,
        path: `maps/${id}/map.json`,
        source: 'procedural-level',
      };
    }
  ),

  tool(
    'generate_3d_object',
    'Generate a 3D .glb mesh (via local 3D model server or 0-RAM procedural GLB synthesizer) and optionally bake it directly into an 2.5HD sprite sheet.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        kind: { type: 'string' },
        name: { type: 'string' },
        color: { type: 'string' },
        autoBakeSprite: { type: 'boolean' },
        layerSlot: { type: 'string' },
      },
    },
    async (args, ctx) => {
      const kind = args.kind || args.description;
      const name = sanitizeSpriteId(args.name || kind.split(/\s+/)[0] || 'prop_3d');
      let glbBytes = null;
      let source = 'procedural-glb';

      try {
        glbBytes = await aiService.generate3DObject(args.description);
        source = 'local-3d-server';
      } catch {
        const proc = generateProceduralGlb({
          kind,
          name,
          color: args.color || '#cbd5e1',
        });
        glbBytes = proc.glbBytes;
      }

      const modelPath = `models/${name}.glb`;
      let baked = null;
      if (args.autoBakeSprite) {
        const res = await runTool(
          'bake_3d_sprite',
          {
            modelPath,
            modelBytes: glbBytes.buffer.slice(
              glbBytes.byteOffset,
              glbBytes.byteOffset + glbBytes.byteLength
            ),
            spriteId: name,
            preset: args.layerSlot ? 'item' : 'npc',
          },
          ctx
        );
        if (res.ok) baked = res.result;
      }

      return {
        name,
        modelPath,
        glbBytes,
        source,
        ...(baked ? { baked } : {}),
      };
    }
  ),

  tool(
    'generate_overlay_sheet',
    'Generate a rig-compatible interchangeable sprite overlay sheet (hair, outfit, armor, weapon, hat, back, accessory).',
    {
      type: 'object',
      required: ['slot'],
      properties: {
        slot: { type: 'string' },
        id: { type: 'string' },
        description: { type: 'string' },
        primaryColor: { type: 'string' },
        secondaryColor: { type: 'string' },
        rigProfileId: { type: 'string' },
      },
    },
    async args => {
      const id = sanitizeSpriteId(args.id || `${args.slot}_custom`);
      const out = generateProceduralOverlaySheet({
        id,
        slot: args.slot,
        primaryColor: args.primaryColor || '#3b82f6',
        secondaryColor: args.secondaryColor || '#fbbf24',
        rigProfileId: args.rigProfileId || 'hd2d_96x128_8dir',
      });
      return {
        ...out,
        source: 'procedural-overlay',
      };
    }
  ),

  tool(
    'generate_character_build',
    'Generate a complete characters/<id>.json build (appearance, stats, equipment, inventory, statuses) matching a project schema preset.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        id: { type: 'string' },
        name: { type: 'string' },
        preset: { type: 'string' },
      },
    },
    async args => {
      const id = sanitizeSpriteId(args.id || args.name || 'hero_ai');
      const base = generateCharacterBuildOffline({
        id,
        name: args.name || 'Custom Hero',
        role: args.description.split(/\s+/)[0] || 'adventurer',
        preset: args.preset || 'classic-rpg',
      });
      try {
        const res = await aiService.chatCompletion(
          `Generate RPG character sheet details for: ${args.description}`,
          'Return ONLY valid JSON with { name, title, classId, stats: {}, tags: [] }.',
          { type: 'object' },
          { task: 'config', temperature: 0.7 }
        );
        if (res && typeof res === 'object') {
          return {
            character: {
              ...base,
              ...(res.name ? { name: res.name } : {}),
              ...(res.title ? { title: res.title } : {}),
              ...(res.classId ? { classId: res.classId } : {}),
              ...(res.stats ? { stats: { ...base.stats, ...res.stats } } : {}),
            },
            path: `characters/${id}.json`,
            source: 'local-llm+schema',
          };
        }
      } catch {
        // Offline fallback
      }
      return {
        character: base,
        path: `characters/${id}.json`,
        source: 'offline-schema',
      };
    }
  ),

  tool(
    'generate_sfx',
    'Generate a crisp WAV sound effect using the local AudioGen sidecar or built-in 0-RAM procedural SFX synthesizer.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        preset: { type: 'string' },
      },
    },
    async args => {
      const preset = args.preset || args.description;
      try {
        const wav = await aiService.generateSfx(args.description);
        return { wav, format: 'wav', source: 'local-sfx-server' };
      } catch {
        const synth = synthesizeSfxToWav(preset);
        return { wav: synth.wav, format: 'wav', source: 'procedural-synth' };
      }
    }
  ),

  tool(
    'generate_music',
    'Generate seamless looping BGM WAV music using the local MusicGen sidecar or built-in 0-RAM score synthesizer.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        bpm: { type: 'integer' },
        bars: { type: 'integer' },
      },
    },
    async args => {
      try {
        const wav = await aiService.generateMusic(args.description);
        return { wav, format: 'wav', source: 'local-music-server' };
      } catch {
        const score = synthesizeScoreToWav({
          mood: args.description,
          bpm: args.bpm ?? 128,
          bars: args.bars ?? 4,
        });
        return {
          wav: score.wav,
          format: 'wav',
          loopStart: score.loopStart,
          loopEnd: score.loopEnd,
          source: 'procedural-synth',
        };
      }
    }
  ),

  tool(
    'generate_network_config',
    'Generate multiplayer network.json and PixoScript sync hooks matching packages/server.',
    {
      type: 'object',
      required: ['description'],
      properties: {
        description: { type: 'string' },
        mode: { type: 'string' },
        maxPlayers: { type: 'integer' },
      },
    },
    async args => {
      const offline = generateNetworkConfig({
        mode: args.mode || (/pvp|arena/i.test(args.description) ? 'arena-pvp' : 'coop-zones'),
        maxPlayers: args.maxPlayers ?? 16,
      });
      return { ...offline, source: 'network-template' };
    }
  ),

  tool(
    'generate_game_config',
    'Generate project configuration tables (character-schema, statuses, items, classes, or manifest).',
    {
      type: 'object',
      required: ['kind'],
      properties: {
        kind: {
          type: 'string',
          enum: ['character-schema', 'statuses', 'items', 'classes', 'manifest'],
        },
        preset: { type: 'string' },
        description: { type: 'string' },
      },
    },
    async args => {
      const preset =
        CHARACTER_SCHEMA_PRESETS[args.preset] || CHARACTER_SCHEMA_PRESETS['classic-rpg'];
      if (args.kind === 'character-schema') {
        return { path: 'data/character-schema.json', data: preset, source: 'schema-preset' };
      }
      if (args.kind === 'statuses') {
        return { path: 'data/statuses.json', data: preset.statuses, source: 'schema-preset' };
      }
      if (args.kind === 'items') {
        return {
          path: 'data/items.json',
          data: [
            {
              id: 'iron_blade',
              name: 'Iron Blade',
              category: 'weapon',
              equipSlot: 'weapon',
              stats: { atk: 12 },
              overlayLayer: {
                slot: 'weapon',
                src: 'sprites/overlays/weapon/iron_blade.png',
                tint: '#ffffff',
              },
            },
            {
              id: 'traveler_cloak',
              name: "Traveler's Cloak",
              category: 'cape',
              equipSlot: 'back',
              stats: { def: 6, spd: 2 },
              overlayLayer: {
                slot: 'back',
                src: 'sprites/overlays/back/traveler_cloak.png',
                tint: '#2b6cb0',
              },
            },
          ],
          source: 'schema-preset',
        };
      }
      return {
        path: `data/${args.kind}.json`,
        data: [],
        source: 'schema-preset',
      };
    }
  ),
];

/**
 * Gets tool.
 * @param {string} name - Name.
 * @returns {*|null}
 */
export function getTool(name) {
  return AI_TOOLS.find(t => t.name === name) ?? null;
}

/**
 * Lists tools.
 * @returns {Array}
 */
export function listTools() {
  return AI_TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

/**
 * Validate args against the tool schema, then run the handler.
 * Returns a uniform result envelope.
 * @param {string} name - Name.
 * @param {Array} args - Args.
 * @param {CanvasRenderingContext2D} [ctx] - Ctx.
 * @returns {Promise<{ ok: boolean, tool: any, error: string }|{ ok: boolean, tool: any, result: any }>}
 */
export async function runTool(name, args, ctx = {}) {
  const t = getTool(name);
  if (!t) {
    return { ok: false, tool: name, error: `unknown tool: ${name}` };
  }
  const check = validateToolArgs(t.inputSchema, args);
  if (!check.valid) {
    return { ok: false, tool: name, error: `invalid args: ${check.errors.join('; ')}` };
  }
  try {
    const result = await t.handler(args, ctx);
    return { ok: true, tool: name, result };
  } catch (err) {
    return { ok: false, tool: name, error: err?.message ?? String(err) };
  }
}
