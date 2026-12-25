/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debugWarn } from '../../../utils/debugLogger.js';
import { dispatchEngineEvent } from '../../utils/eventTarget.js';

/**
 * Handles `@emotion` directive by updating expression state and notifying listeners.
 * @param {PxcPlayer} player - Player.
 * @param {string|null} actor - Actor name or null for current speaker.
 * @param {string} [expression='neutral'] - Expression key.
 */
export function handleEmotionCommand(player, actor, expression = 'neutral') {
  const actorKey = actor || player.currentSpeaker;
  const resolved = expression || 'neutral';
  player.currentExpression = resolved;
  if (actorKey && player.characters?.[actorKey]) {
    player.characters[actorKey].expression = resolved;
  }
  dispatchEngineEvent(player.engine, 'pixos:dialogue-emotion', {
    actor: actorKey || null,
    expression: resolved,
  });
}

/**
 * Handles `@subtitle` directive for captions/movie/podcast overlays.
 * @param {PxcPlayer} player - Player.
 * @param {string} [text=''] - Subtitle text (empty clears).
 * @param {string|null} [speaker=null] - Speaker name.
 * @param {number} [duration=0] - Optional auto-wait duration in ms.
 * @returns {Promise<void>}
 */
export async function handleSubtitleCommand(player, text = '', speaker = null, duration = 0) {
  player.currentSubtitle = text || '';
  dispatchEngineEvent(player.engine, 'pixos:subtitle', {
    text: text || '',
    speaker: speaker || player.currentSpeaker || null,
    duration: duration || 0,
  });
  if (duration > 0) {
    await player.wait(duration);
  }
}

/**
 * Handles `@voice` directive (blocking or non-blocking dialogue audio).
 * @param {PxcPlayer} player - Player.
 * @param {{ target?: string, blocking?: boolean, volume?: number }} event
 * @returns {Promise<void>}
 */
export async function handleVoiceCommand(player, event = {}) {
  if (!event.target) return;
  if (event.blocking !== false) {
    await player.playVoiceBlocking(event.target);
  } else {
    await player.playSfx(event.target, { volume: event.volume ?? 1.0, channel: 'dialogue' });
  }
}

/**
 * Handles `@portrait` directive to set, update, or clear the active character portrait.
 * @param {PxcPlayer} player - Player.
 * @param {{ actor?: string|null, portrait?: string|null, expression?: string|null, position?: string|null, clear?: boolean, args?: Record<string, any> }} event
 * @returns {Promise<void>}
 */
export async function handlePortraitCommand(player, event = {}) {
  if (event.clear || !event.actor) {
    player.portraitImage = null;
    player.cutinImage = null;
    player.engine?.hud?.setCutouts?.([]);
    dispatchEngineEvent(player.engine, 'pixos:portrait', {
      actor: null,
      portraitUrl: null,
      expression: null,
      position: null,
      cleared: true,
    });
    return;
  }

  const actor = event.actor;
  player.currentSpeaker = actor;
  if (!player.characters[actor]) {
    player.characters[actor] = {};
  }
  const char = player.characters[actor];
  if (event.expression) {
    char.expression = String(event.expression).toLowerCase();
    player.currentExpression = char.expression;
  }

  let portraitUrl = char.portraitUrl || null;
  let portraitImg = char.portraitImage || null;
  if (event.portrait) {
    char.portrait = event.portrait;
    try {
      portraitUrl = await player.loadAsset(event.portrait, false);
      char.portraitUrl = portraitUrl;
      if (!player.callbacks.skipImagePreload) {
        portraitImg = await player.loadImage(portraitUrl);
        char.portraitImage = portraitImg;
      }
    } catch (err) {
      debugWarn(
        'portraitAndCuesHandlers',
        '[PxcPlayer] Failed to load @portrait:',
        event.portrait,
        err
      );
    }
  }

  player.portraitImage = portraitImg;
  dispatchEngineEvent(player.engine, 'pixos:portrait', {
    actor,
    portraitUrl,
    expression: char.expression || 'neutral',
    position: event.position || 'left',
    cleared: false,
  });
}

/**
 * Handles `@branch` directive for conditional/unconditional narrative jumps.
 * @param {PxcPlayer} player - Player.
 * @param {{ target?: string, condition?: string|null }} event
 */
export function handleBranchCommand(player, event = {}) {
  const shouldBranch = event.condition ? player.evaluateCondition(event.condition) : true;
  if (shouldBranch && event.target) {
    player._pendingBranchTarget = event.target;
  }
}
