/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Individual SpritzCut (.pxc) event dispatcher extracted from `PxcPlayer.js`.
 */

import { debugWarn } from '../../utils/debugLogger.js';
import { handleVfxEvent, handleDamageEvent } from './handlers/vfxDamageHandlers.js';
import {
  handleEmotionCommand,
  handlePortraitCommand,
  handleSubtitleCommand,
  handleVoiceCommand,
  handleBranchCommand,
} from './handlers/dialogueHandlers.js';

/**
 * Dispatches a single parsed SpritzCut event on `player`.
 * @param {import('./PxcPlayer.js').default} player
 * @param {Record<string, any>} event
 * @returns {Promise<void>}
 */
export async function dispatchPxcEvent(player, event) {
  if (typeof player.callbacks.onEvent === 'function') {
    await player.callbacks.onEvent(event);
  }
  switch (event.type) {
    case 'mode':
      player.sceneMode = event.mode;
      if (event.mode === 'live') {
        await player.showBackdrop('none');
      }
      break;

    case 'zone':
      await player.handleZoneCommand(event.zoneId, event.options);
      break;

    case 'backdrop':
      await player.showBackdrop(event.url, event.options);
      break;

    case 'char':
      await player.defineCharacter(event.name, event.sprite, event.portrait, event.options);
      break;

    case 'portrait':
      await handlePortraitCommand(player, event);
      break;

    case 'speaker': {
      player.currentSpeaker = event.actor || '';
      const char = player.characters[event.actor];
      if (char?.portraitImage) {
        player.portraitImage = char.portraitImage;
      }
      break;
    }

    case 'dialogue':
      await player.showDialogue(event);
      break;

    case 'action':
      await player.doAction(event.actor, event.verb, event.args);
      break;

    case 'hook':
      await player.doHook(event.action, event.args);
      break;

    case 'transition':
      await player.doTransition(event.effect, event.options);
      break;

    case 'wait':
      await player.wait(event.duration);
      break;

    case 'waitInput':
      await player.waitForInput();
      break;

    case 'end':
      player.playbackMachine.send({ type: 'STOP' });
      break;

    case 'camera':
      await player.handleCameraCommand(event.subcmd, event.params, event.args);
      break;

    case 'bubble':
      player.handleBubbleCommand(event.spriteId, event.text, event.duration, event.args);
      break;

    case 'voice':
      await handleVoiceCommand(player, event);
      break;

    case 'emotion':
      handleEmotionCommand(player, event.actor, event.expression);
      break;

    case 'subtitle':
      await handleSubtitleCommand(player, event.text, event.speaker, event.duration);
      break;

    case 'branch':
      handleBranchCommand(player, event);
      break;

    case 'effect':
      player.handleEffectCommand(event.subcmd, event.params, event.args);
      break;

    case 'atmosphere':
      player.handleAtmosphereCommand(event.preset, event.args);
      break;

    case 'fog':
      player.handleFogCommand(event.enabled, event.args);
      break;

    case 'bloom':
      player.handleBloomCommand(event.enabled, event.args);
      break;

    case 'focal':
      player.handleFocalCommand(event.enabled, event.args);
      break;

    case 'skybox':
      await player.handleSkyboxCommand(event.shader, event.args);
      break;

    case 'light':
      player.handleLightCommand(event.subcmd, event.id, event.args);
      break;

    case 'text':
      await player.showDialogue({
        actor: event.args?.actor || event.args?.speaker || '',
        speaker: event.args?.speaker || event.args?.actor || '',
        text: event.raw || '',
        meta: event.args,
      });
      break;

    case 'sprite':
      await player.handleSpriteCommand(event.targetId, event.subcmd, event.params, event.args);
      break;

    case 'audio':
      await player.handleAudioCommand(event.subcmd, event.target, event.args);
      break;

    case 'set': {
      player._vars = player._vars || player.variables || {};
      player.variables = player._vars;
      const rawVal = typeof event.value === 'string' ? event.value.trim() : event.value;
      let parsedVal = event.value;
      if (rawVal === 'true') parsedVal = true;
      else if (rawVal === 'false') parsedVal = false;
      else if (typeof rawVal === 'string' && rawVal !== '' && !Number.isNaN(Number(rawVal))) {
        parsedVal = Number(rawVal);
      }
      player._vars[event.key] = parsedVal;
      if (typeof player.engine?.stateRegistry?.setFlag === 'function') {
        player.engine.stateRegistry.setFlag(event.key, parsedVal);
      } else if (typeof player.engine?.store?.setFlag === 'function') {
        player.engine.store.setFlag(event.key, parsedVal);
      }
      break;
    }

    case 'control':
      // @if/@else/@endif/@sync structural markers
      break;

    case 'parallel':
      await player.handleParallel(event.events || []);
      break;

    case 'hitstop':
      player.handleHitstop(event.duration || 150);
      break;

    case 'timescale':
      if (player._prevTimeScale === null) {
        player._prevTimeScale = player.engine?.timeScale ?? 1.0;
      }
      player.engine?.setTimeScale?.(event.scale ?? 1.0, event.durationMs ?? 0);
      break;

    case 'vfx':
      await handleVfxEvent(player, event);
      break;

    case 'damage':
      handleDamageEvent(player, event);
      break;

    case 'stagemode':
      await player.handleStageMode(event.unitId, event.options);
      break;

    case 'live3d':
      player.handleLive3d(event.enabled);
      break;

    default:
      debugWarn('PxcPlayer', '[PxcPlayer] Unknown event type:', event.type);
  }
}
