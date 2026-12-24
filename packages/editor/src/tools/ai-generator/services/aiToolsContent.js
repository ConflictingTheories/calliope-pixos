/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Secondary AI Generator tool definitions (scaffold, narrative, level,
 * 3D/overlay, character build, audio synth, network, and config tables).
 */

import { generateManifest } from './textGenerator.js';
import { synthesizeScoreToWav, synthesizeSfxToWav } from './audioGenerator.js';
import aiService from './aiService.js';
import {
  generateCharacterBuildOffline,
  generateNetworkConfig,
  generateProceduralGlb,
  generateProceduralMap,
  generateProceduralOverlaySheet,
} from './proceduralGenerators.js';
import { CHARACTER_SCHEMA_PRESETS } from 'pixospritz-specs';
import { sanitizeSpriteId } from '../../../previews/model-preview/spriteBakerEngine.js';

export function createContentAiTools({ tool, runTool }) {
  return [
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
}
