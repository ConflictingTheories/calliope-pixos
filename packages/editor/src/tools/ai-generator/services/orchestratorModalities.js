/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { SPRITE_PRESETS } from './promptAnalyzer.js';
import { base64ToBlob } from './imageGenerator.js';
import { generateNPCStates } from './textGenerator.js';

/**
 * Generates a targeted specialist asset directly for a chosen modality.
 * @param {import('./assetOrchestrator.js').AssetOrchestrator} orch
 * @param {string} modality
 * @param {string} prompt
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function runModalityGeneration(orch, modality, prompt, options = {}) {
  if (!modality || modality === 'auto') {
    return orch.generateFromPrompt(prompt);
  }
  const name = orch.sanitizeName(options.name || orch.extractName(prompt) || 'generated');
  const results = { success: true, assets: [], errors: [], modality };
  orch.onStatusChange({ phase: 'generating', message: `Running ${modality} specialist...` });

  try {
    if (modality === 'story') {
      const res = await orch.callTool('generate_story_arc', { prompt });
      results.assets.push({
        type: 'config',
        subtype: 'story',
        name: `${name}_story.json`,
        path: `story/${name}_story.json`,
        content: JSON.stringify(res.story, null, 2),
        contentType: 'application/json',
      });
    } else if (modality === 'map') {
      const res = await orch.callTool('generate_map_level', { description: prompt, id: name });
      results.assets.push({
        type: 'config',
        subtype: 'map',
        name: 'map.json',
        path: res.path || `maps/${name}/map.json`,
        content: JSON.stringify(res.map, null, 2),
        contentType: 'application/json',
      });
    } else if (modality === '3d') {
      const res = await orch.callTool('generate_3d_object', {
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
      const spriteRes = await orch.generateSpritePackage(prompt, spriteConfig, {
        name,
        ...options,
      });
      results.assets.push(...spriteRes.assets);
      results.errors.push(...spriteRes.errors);
      results.success = results.errors.length === 0;
    } else if (modality === 'portrait') {
      const { image: portraitBase64 } = await orch.callTool('generate_portrait', {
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
      const audioRes = await orch.generateAudioAsset(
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
      const cutRes = await orch.generateTextAsset(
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
      const scrRes = await orch.generateTextAsset(prompt, { type: 'script' }, { name, ...options });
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
      const res = await orch.callTool('generate_overlay_sheet', {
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
      const res = await orch.callTool('generate_character_build', {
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
      const res = await orch.callTool('generate_sfx', { description: prompt });
      results.assets.push({
        type: 'audio',
        subtype: 'sfx',
        name: `${name}.wav`,
        path: `audio/sfx/${name}.wav`,
        content: new Blob([res.wav], { type: 'audio/wav' }),
        contentType: 'audio/wav',
      });
    } else if (modality === 'music') {
      const res = await orch.callTool('generate_music', { description: prompt });
      results.assets.push({
        type: 'audio',
        subtype: 'music',
        name: `${name}.wav`,
        path: `audio/bgm/${name}.wav`,
        content: new Blob([res.wav], { type: 'audio/wav' }),
        contentType: 'audio/wav',
      });
    } else if (modality === 'network') {
      const res = await orch.callTool('generate_network_config', { description: prompt });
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
      const res = await orch.callTool('generate_game_config', { kind, description: prompt });
      results.assets.push({
        type: 'config',
        subtype: kind,
        name: res.path.split('/').pop(),
        path: res.path,
        content: JSON.stringify(res.data, null, 2),
        contentType: 'application/json',
      });
    } else {
      return orch.generateFromPrompt(prompt);
    }
  } catch (err) {
    results.success = false;
    results.errors.push({ phase: modality, message: err.message });
  }

  orch.onStatusChange({
    phase: 'complete',
    message: results.success
      ? `Generated ${results.assets.length} asset(s)!`
      : 'Completed with errors',
    results,
  });
  return results;
}

/**
 * Generates a complete sprite package (with 0-token 3D bake fast path and
 * reference-locked multi-pass AI generation).
 */
export async function generateSpritePackageForOrchestrator(
  orch,
  description,
  config,
  metadata = {}
) {
  const results = {
    assets: [],
    errors: [],
  };

  const spriteName = orch.sanitizeName(
    metadata.name || orch.extractName(description) || 'new-sprite'
  );
  const folderPath = `sprites/${config.preset || 'characters'}`;

  // Token-saving fast path: if a matching 3D .glb/.gltf model is available in
  // the project repository (or supplied via metadata.modelPath), bake it
  // deterministically via `bake_3d_sprite` instead of spending LLM/image tokens.
  try {
    let modelPath = metadata.modelPath || null;
    const repo = orch.toolContext?.projectRepository;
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
      orch.onProgress({
        current: 1,
        step: 1,
        total: 2,
        message: `Baking 3D model ${modelPath} deterministically (0 tokens)...`,
      });
      const baked = await orch.callTool('bake_3d_sprite', {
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
      orch.onProgress({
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
    orch.onProgress({
      current: 1,
      step: 1,
      total: 4,
      message: 'Generating sprite configuration...',
    });

    const spriteJson = await orch.generateSpriteJson(description, config, spriteName);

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
    orch.onProgress({
      current: 2,
      step: 2,
      total: 4,
      message: 'Generating SE master spritesheet anchor...',
    });

    try {
      const { image: spritesheetBase64 } = await orch.callTool(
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
          orch.onStatusChange({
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
      orch.onProgress({
        current: 3,
        step: 3,
        total: 4,
        message: 'Generating reference-locked portrait...',
      });

      try {
        const { image: portraitBase64 } = await orch.callTool(
          'generate_portrait',
          {
            description,
            referenceImage: masterAnchorBase64,
            chromaKey: config.chromaKey || '#FF00FF',
          },
          retryInfo => {
            orch.onStatusChange({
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
      orch.onProgress({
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
