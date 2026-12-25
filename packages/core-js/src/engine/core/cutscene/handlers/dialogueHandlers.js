import { debug, debugWarn } from '../../../utils/debugLogger.js';
import { dispatchEngineEvent } from '../../utils/eventTarget.js';

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} spriteId - Sprite ID.
 * @param {string} text - Text.
 * @param {number} [duration] - Duration.
 * @param {{ style?: React.CSSProperties }} [args] - Args.
 */
export function handleBubbleCommand(player, spriteId, text, duration = 2200, args = {}) {
  const world = player.engine?.getContext?.()?.world || player.engine?.spritz?.world;
  const zone = world?.currentZone;
  const spr = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId];
  const resolvedText =
    text === 'clear' || text === 'none'
      ? ''
      : (player.engine?.localization?.resolveText?.(text, player.variables) ?? text);

  if (spr) {
    if (!resolvedText) {
      spr.speechBubble = null;
      if (typeof spr.hideBubble === 'function') {
        spr.hideBubble();
      } else {
        spr.speech?.hide?.();
      }
    } else {
      const bubbleDur = Math.max(200, Number(duration) || 2200);
      spr.speechBubble = {
        text: resolvedText,
        expiresAt: Date.now() + bubbleDur,
        style: args.style || 'default',
      };
      if (typeof spr.showBubble === 'function') {
        try {
          spr.showBubble(resolvedText, {
            duration: bubbleDur,
            style: args.style || 'default',
            speaker: args.speaker || null,
          });
        } catch {
          // Optional visual hook
        }
      } else if (typeof spr.speak === 'function') {
        try {
          spr.speak(resolvedText, true, {
            bubbleOnly: true,
            duration: bubbleDur,
            style: args.style,
          });
        } catch {
          // Optional visual hook
        }
      }
    }
  }

  dispatchEngineEvent(player.engine, 'pixos:speech-bubble', {
    spriteId,
    text: resolvedText || null,
    duration,
    args,
  });
}

/**
 * Shows backdrop.
 * @param {PxcPlayer} player - Player.
 * @param {string} url - URL.
 * @param {{ fadeIn?: any }} [options] - Options.
 * @returns {Promise<void>}
 */
export async function showBackdrop(player, url, options = {}) {
  const normalized = String(url || '')
    .trim()
    .toLowerCase();
  if (!normalized || normalized === 'none' || normalized === 'clear' || normalized === 'live') {
    player.currentBackdrop = null;
    player.backdropImage = null;
    player.sceneMode = 'live';
    if (player.engine?.hud) {
      player.engine.hud.setBackdrop(null);
    }
    if (player.callbacks.onBackdropChange) {
      player.callbacks.onBackdropChange(null, options, null);
    }
    return;
  }
  player.currentBackdrop = url;
  player.sceneMode = 'backdrop';
  debug('PxcPlayer', 'Backdrop:', url, options);

  let imageUrl = null;
  try {
    imageUrl = await player.loadAsset(url, true);
    if (!player.callbacks.skipImagePreload) {
      player.backdropImage = await player.loadImage(imageUrl);
      if (player.engine?.hud) {
        player.engine.hud.setBackdrop(player.backdropImage);
      }
    }
  } catch (err) {
    debugWarn('dialogueHandlers', '[PxcPlayer] Failed to load backdrop:', url, err);
  }

  if (player.callbacks.onBackdropChange) {
    player.callbacks.onBackdropChange(url, options, imageUrl);
  }

  if (options.fadeIn) {
    await player.wait(parseInt(options.fadeIn));
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {*} portrait - Portrait.
 * @param {string} sprite - Sprite.
 * @returns {Promise<null>}
 */
export async function resolveCharacterImagePath(player, portrait, sprite) {
  if (portrait) return portrait;
  if (!sprite) return null;
  if (!sprite.endsWith('.json')) return sprite;
  const zip = player.engine?.spritz?.zip || player.engine?.spritz?.world?.zip;
  if (zip && typeof zip.file === 'function') {
    try {
      const entry = zip.file(sprite) || zip.file(sprite.replace(/^\/+/, ''));
      if (entry && typeof entry.async === 'function') {
        const parsed = JSON.parse(await entry.async('string'));
        return parsed?.portraitSrc || parsed?.src || null;
      }
    } catch {
      // Ignore parse failure
    }
  }
  return null;
}

/**
 * Shows choice.
 * @param {PxcPlayer} player - Player.
 * @param {Array} [options] - Options.
 * @returns {Promise<number|Promise>}
 */
export async function showChoice(player, options = []) {
  if (!Array.isArray(options) || options.length === 0) return 0;
  if (player.skipRequested) return 0;
  if (typeof player.callbacks?.onChoiceShow === 'function') {
    return Number(await player.callbacks.onChoiceShow(options)) || 0;
  }
  const world =
    player.engine?.getContext?.()?.world ||
    player.engine?.spritz?.world ||
    player.engine?.world ||
    null;
  const hasChoiceUI = Boolean(
    world && (world._dialogUIActive || player.engine?.hud?.supportsChoices)
  );
  if (hasChoiceUI) {
    return new Promise(resolve => {
      let settled = false;
      const done = idx => {
        if (settled) return;
        settled = true;
        player._pendingWaiters.delete(cancel);
        resolve(Number(idx) || 0);
      };
      const cancel = () => {
        if (typeof world.clearPendingChoice === 'function') {
          world.clearPendingChoice(0);
        } else {
          world._pendingChoice = null;
        }
        done(0);
      };
      player._pendingWaiters.add(cancel);
      const entry = {
        prompt: '',
        options: options.map(o => (typeof o === 'string' ? o : o.text)),
        resolve: idx => {
          if (typeof world.clearPendingChoice === 'function') {
            world.clearPendingChoice(idx);
          } else {
            world._pendingChoice = null;
          }
          done(idx);
        },
      };
      if (typeof world.setPendingChoice === 'function') {
        world.setPendingChoice(entry);
      } else {
        world._pendingChoice = entry;
      }
    });
  }
  debugWarn(
    'dialogueHandlers',
    '[PxcPlayer] No choice UI mounted; falling back to option 0 for choices:',
    options.map(o => (typeof o === 'string' ? o : o.text))
  );
  return 0;
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} name - Name.
 * @param {Sprite} sprite - Sprite.
 * @param {*} portrait - Portrait.
 * @param {Object} [options] - Options.
 * @returns {Promise<void>}
 */
export async function defineCharacter(player, name, sprite, portrait, options = {}) {
  const resolvedPortrait = await player.resolveCharacterImagePath(portrait, sprite);
  player.characters[name] = { sprite, portrait: resolvedPortrait || portrait, options };
  debug('PxcPlayer', 'Defined character:', name, sprite, portrait);

  const portraitPath = resolvedPortrait || portrait;
  if (portraitPath) {
    try {
      const portraitUrl = await player.loadAsset(portraitPath, false);
      if (player.characters?.[name]) {
        player.characters[name].portraitUrl = portraitUrl;
        if (!player.callbacks.skipImagePreload) {
          const img = await player.loadImage(portraitUrl);
          if (player.characters?.[name]) {
            player.characters[name].portraitImage = img;
          }
        }
      }
    } catch (err) {
      debugWarn('dialogueHandlers', '[PxcPlayer] Failed to load portrait for', name, err);
    }
  }
}

/**
 * Shows dialogue.
 * @param {PxcPlayer} player - Player.
 * @param {Event} event - Event.
 * @returns {Promise<void>}
 */
export async function showDialogue(player, event) {
  const char = player.characters[event.actor];
  const sprite = char?.sprite || event.meta?.sprite;
  const portrait = char?.portrait || event.meta?.portrait;

  const resolvedText =
    player.engine?.localization?.resolveText?.(event.text, player.variables) ?? event.text;
  event = { ...event, text: resolvedText };
  player.currentSpeaker = event.actor;
  player.currentText = resolvedText;
  player.displayedText = '';
  player.isTyping = true;

  debug('PxcPlayer', 'Dialogue:', event.actor, event.text);

  const expression = String(event.meta?.expression || char?.expression || 'neutral').toLowerCase();

  let portraitImg = char?.portraitImage || null;
  let portraitUrl = char?.portraitUrl || null;
  if (!portraitImg && !portraitUrl && (portrait || sprite)) {
    try {
      portraitUrl = await player.loadAsset(portrait || sprite, false);
      if (!player.callbacks.skipImagePreload) {
        portraitImg = await player.loadImage(portraitUrl);
      }
    } catch (err) {
      debugWarn(
        'dialogueHandlers',
        '[PxcPlayer] Failed to load portrait:',
        portrait || sprite,
        err
      );
    }
  }

  // Resolve expression-specific portrait cutout or convention file (<name>_<expr>.png)
  if (expression && expression !== 'neutral' && char) {
    char._expressionCache = char._expressionCache || {};
    const cached = char._expressionCache[expression];
    if (cached) {
      portraitUrl = cached.url ?? portraitUrl;
      portraitImg = cached.img ?? portraitImg;
    } else {
      const explicitCutout = char.options?.cutouts?.[expression];
      const candidates = [];
      if (explicitCutout) candidates.push(explicitCutout);
      if (portrait && typeof portrait === 'string') {
        const alreadyExpr = new RegExp(`_${expression}(\\.[^./]+)$`, 'i').test(portrait);
        if (!alreadyExpr) {
          if (/_neutral(\.[^./]+)$/i.test(portrait)) {
            candidates.push(portrait.replace(/_neutral(\.[^./]+)$/i, `_${expression}$1`));
          } else if (/(\.[^./]+)$/.test(portrait)) {
            candidates.push(portrait.replace(/(\.[^./]+)$/, `_${expression}$1`));
          }
        }
      }
      for (const exprPath of candidates) {
        try {
          const exprUrl = await player.loadAsset(exprPath, false);
          if (!exprUrl || String(exprUrl).startsWith('data:image/svg+xml')) continue;
          const exprImg = player.callbacks.skipImagePreload
            ? null
            : await player.loadImage(exprUrl);
          if (exprImg || player.callbacks.skipImagePreload) {
            portraitUrl = exprUrl;
            if (exprImg) portraitImg = exprImg;
            char._expressionCache[expression] = { url: exprUrl, img: exprImg };
            break;
          }
        } catch {
          // Missing expression variant falls back silently to base portrait
        }
      }
      if (!char._expressionCache[expression]) {
        char._expressionCache[expression] = { url: portraitUrl, img: portraitImg };
      }
    }
  }

  player.engine?.hud?.clearTextboxCache?.();

  if (event.isCutin) {
    player.cutinImage = portraitImg;
    player.portraitImage = null;
    player.engine?.hud?.setCutouts?.([
      { image: portraitImg, position: event.meta?.position === 'left' ? 'left' : 'right' },
    ]);
  } else {
    player.portraitImage = portraitImg;
    player.cutinImage = null;
    player.engine?.hud?.setCutouts?.([]);
  }

  const dialoguePayload = {
    actor: event.actor,
    text: event.text,
    sprite,
    portrait: portraitImg,
    portraitUrl,
    expression,
    position: event.meta?.position || 'center',
    isCutin: event.isCutin,
    meta: event.meta,
  };

  if (player.callbacks.onDialogueStart) {
    player.callbacks.onDialogueStart(dialoguePayload);
  }

  let voicePromise = null;
  if (event.meta?.voice) {
    voicePromise = player.playVoiceBlocking(event.meta.voice);
  }

  await player.typeText(event.text);

  if (voicePromise) {
    await voicePromise;
  }

  if (player.callbacks.onDialogueShow) {
    player.callbacks.onDialogueShow(dialoguePayload);
  }

  if (player.autoAdvance) {
    await player.wait(player.autoAdvanceDelay);
  } else {
    await player.waitForInput();
  }

  player.isTyping = false;
  player.cutinImage = null;
  player.currentText = '';
  player.displayedText = '';
  player.engine?.hud?.setCutouts?.([]);
  player.engine?.hud?.clearTextboxCache?.();

  if (player.callbacks.onDialogueHide) {
    player.callbacks.onDialogueHide();
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} text - Text.
 * @returns {Promise<void>}
 */
export async function typeText(player, text) {
  const gen = player._playGen;
  const chars = text.split('');
  player.displayedText = '';
  let skipLine = false;

  const onInterrupt = e => {
    const uiFocus = player.engine?.uiFocus;
    const topLock = uiFocus?.top?.();
    const blockedByHigherOverlay = Boolean(
      topLock && player._focusId && topLock.id !== player._focusId
    );
    const world = player.engine?.spritz?.world || player.engine?.world;
    const pausedOrMenu = Boolean(
      world?.isPaused ||
      player.engine?.menuManager?.getActive?.() ||
      player.engine?.uiManager?.hasOpenMenu?.()
    );
    if (blockedByHigherOverlay || pausedOrMenu) {
      return;
    }
    if (e.type === 'keydown') {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape') return;
      e.preventDefault?.();
    }
    e.stopPropagation?.();
    skipLine = true;
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', onInterrupt, true);
    document.addEventListener('click', onInterrupt, true);
    document.addEventListener('touchend', onInterrupt, true);
  }

  const scheduleHudRender = () => {
    if (player.hudElementId && player.engine) {
      // Engine render loop draws PxcPlayer once per frame via hud.renderActiveElements()
      player.engine._hudDirty = true;
    } else {
      player.renderDialogue();
    }
  };

  try {
    for (let i = 0; i < chars.length; i++) {
      if (
        gen !== player._playGen ||
        !player.playbackMachine.matches('playing') ||
        player.skipRequested ||
        skipLine
      ) {
        player.displayedText = text;
        break;
      }

      while (player.playbackMachine.matches('paused')) {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (
          gen !== player._playGen ||
          player.skipRequested ||
          skipLine ||
          !player.playbackMachine.matches('playing')
        )
          break;
      }
      if (
        gen !== player._playGen ||
        player.skipRequested ||
        skipLine ||
        !player.playbackMachine.matches('playing')
      ) {
        player.displayedText = text;
        break;
      }

      player.displayedText += chars[i];

      if (player.callbacks.onDialogueProgress) {
        player.callbacks.onDialogueProgress({
          actor: player.currentSpeaker,
          displayedText: player.displayedText,
          fullText: text,
        });
      }
      scheduleHudRender();

      let delay = player.typewriterSpeed;
      if (/[.,!?;:]/.test(chars[i])) {
        delay += player.typewriterSpeed * 1.5;
      }

      await player.wait(delay);
    }
  } finally {
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', onInterrupt, true);
      document.removeEventListener('click', onInterrupt, true);
      document.removeEventListener('touchend', onInterrupt, true);
    }
  }

  if (gen !== player._playGen) return;
  player.displayedText = text;
  if (player.callbacks.onDialogueProgress) {
    player.callbacks.onDialogueProgress({
      actor: player.currentSpeaker,
      displayedText: player.displayedText,
      fullText: text,
    });
  }
  scheduleHudRender();
}

/**
 * Renders dialogue.
 * @param {PxcPlayer} player - Player.
 */
export function renderDialogue(player) {
  if (!player.engine?.hud?.ctx) return;

  const style = player.dialogueStyle;

  if (player.engine.hud.scrollText) {
    const options = {
      portrait: player.portraitImage ? { image: player.portraitImage } : null,
      speaker: player.currentSpeaker,
      speakerColor: style.speakerColor,
      fontStyle: style.textColor,
      background: style.boxColor,
      typewriterEnabled: false,
      border: {
        lineWidth: 2,
        style: style.borderColor,
        corner: 'round',
      },
    };

    if (player.engine.hud.drawCutsceneElements) {
      player.engine.hud.drawCutsceneElements();
    }

    player.engine.hud.scrollText(player.displayedText, false, options);
  }
}

export {
  handleEmotionCommand,
  handleSubtitleCommand,
  handleVoiceCommand,
  handlePortraitCommand,
  handleBranchCommand,
} from './portraitAndCuesHandlers.js';
