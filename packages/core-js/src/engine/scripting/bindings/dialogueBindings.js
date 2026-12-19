import { debug } from '@Engine/utils/debugLogger.js';
import { dispatchEngineEvent } from '@Engine/core/utils/eventTarget.js';

/**
 * Resolves a sprite or 3D object in the active zone or world by ID.
 * @param {GLEngine} engine
 * @param {any} envScope
 * @param {string|object} spriteOrId
 */
function resolveEntity(engine, envScope, spriteOrId) {
  if (spriteOrId && typeof spriteOrId === 'object') return spriteOrId;
  const id = String(spriteOrId || '').trim();
  if (!id) return null;
  const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
  const zone = envScope?.zone || envScope?.map || world?.currentZone;
  if (id === 'avatar' || id === 'player') {
    return (
      zone?.getSpriteById?.('avatar') ||
      world?.avatarManager?.avatar ||
      world?.getAvatar?.() ||
      world?.spriteDict?.avatar ||
      null
    );
  }
  return (
    zone?.getSpriteById?.(id) ||
    zone?.spriteDict?.[id] ||
    zone?.objectDict?.[id] ||
    world?.spriteDict?.[id] ||
    world?.objectDict?.[id] ||
    null
  );
}

/**
 * PixoScript bindings for dialogue, floating speech bubbles, text/chat input prompts,
 * multiplayer chat, choices, menus, notifications, and localization.
 * @param {{ engine: GLEngine, envScope: any, toPlainVal: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createDialogueBindings({ engine, envScope, toPlainVal }) {
  const show_message = (msg, meta) => {
    return new Promise(resolve => {
      try {
        const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
        if (!world) {
          debug('Message', msg);
          resolve();
          return;
        }
        const rawMeta = toPlainVal(meta);
        const info = rawMeta && typeof rawMeta === 'object' ? rawMeta : {};
        if (!world._dialogUIActive) {
          if (typeof world.clearPendingMessage === 'function') world.clearPendingMessage();
          else world._pendingMessage = null;
          resolve();
          return;
        }
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const entry = {
          text: String(msg ?? ''),
          speaker: info.speaker || null,
          portrait: info.portrait || null,
          resolve: () => {
            if (typeof world.clearPendingMessage === 'function') {
              world.clearPendingMessage();
            } else {
              world._pendingMessage = null;
            }
            done();
          },
        };
        if (typeof world.setPendingMessage === 'function') {
          world.setPendingMessage(entry);
        } else {
          world._pendingMessage = entry;
        }
      } catch (e) {
        console.warn('show_message failed', e);
        resolve();
      }
    });
  };

  /**
   * Displays an in-world floating speech bubble above a sprite or 3D object,
   * distinct from the bottom HUD dialogue textbox.
   */
  const show_bubble = (spriteId, text, options = {}) => {
    const opts = toPlainVal(options) || {};
    const cleanText = String(text ?? '').trim();
    const duration =
      opts.duration === 0 || opts.duration === Infinity
        ? 0
        : Math.max(250, Number(opts.duration) || 3200);
    const style = opts.style || 'default';
    const speaker = opts.speaker ?? null;
    const entity = resolveEntity(engine, envScope, spriteId);

    if (entity) {
      if (!cleanText) {
        if (typeof entity.hideBubble === 'function') entity.hideBubble();
        else entity.speech?.hide?.();
      } else if (typeof entity.showBubble === 'function') {
        entity.showBubble(cleanText, { duration, style, speaker });
      } else if (typeof entity.speak === 'function') {
        entity.speak(cleanText, true, { bubbleOnly: true, duration, style, speaker });
      }
    }

    dispatchEngineEvent(engine, 'pixos:speech-bubble', {
      spriteId: typeof spriteId === 'string' ? spriteId : entity?.id || null,
      text: cleanText || null,
      duration,
      style,
      speaker,
    });

    if (opts.broadcast && cleanText && engine?.networkManager?.sendSpeechBubble) {
      engine.networkManager.sendSpeechBubble(
        typeof spriteId === 'string' ? spriteId : entity?.id || 'avatar',
        cleanText,
        { duration, style }
      );
    }

    if (opts.wait && duration > 0) {
      return new Promise(resolve => setTimeout(() => resolve(true), duration));
    }
    return Boolean(entity || cleanText);
  };

  /**
   * Opens a themed modal text-input prompt for passwords, riddles, greetings, or names.
   * Resolves to the entered string (trimmed unless `trim === false`), or `null` if cancelled.
   */
  const prompt_input = (promptText, options = {}) => {
    return new Promise(resolve => {
      try {
        const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
        const opts = toPlainVal(options) || {};
        if (!world || !world._dialogUIActive) {
          if (opts.defaultValue !== undefined) {
            resolve(String(opts.defaultValue));
          } else {
            resolve(null);
          }
          return;
        }
        let settled = false;
        const done = value => {
          if (settled) return;
          settled = true;
          const out =
            value == null ? null : opts.trim === false ? String(value) : String(value).trim();
          if (out && opts.showBubble) {
            show_bubble(opts.bubbleSpriteId || 'avatar', out, {
              duration: opts.bubbleDuration ?? 3600,
              style: opts.bubbleStyle || 'default',
            });
          }
          resolve(out);
        };
        const entry = {
          prompt: String(promptText ?? 'Enter response:'),
          placeholder: String(opts.placeholder ?? 'Type your answer...'),
          defaultValue: String(opts.defaultValue ?? ''),
          maxLength: Math.max(1, Math.min(500, Number(opts.maxLength) || 160)),
          password: Boolean(opts.password),
          speaker: opts.speaker || null,
          submitLabel: String(opts.submitLabel || 'Submit'),
          cancelLabel: String(opts.cancelLabel || 'Cancel'),
          resolve: value => {
            if (typeof world.clearPendingInput === 'function') {
              world.clearPendingInput(value);
            } else {
              world._pendingInput = null;
            }
            done(value);
          },
        };
        if (typeof world.setPendingInput === 'function') {
          world.setPendingInput(entry);
        } else {
          world._pendingInput = entry;
        }
      } catch (e) {
        console.warn('prompt_input failed', e);
        resolve(null);
      }
    });
  };

  return {
    close_menu: () => {
      const world = engine.spritz?.world;
      const menuEvent = world?.eventList?.find(event => event.type === 'menu' && !event.completed);
      if (menuEvent) {
        menuEvent.completed = true;
        menuEvent.unhookListener?.();
      }
      engine.hud?.clearTextboxCache?.();
      if (world) world.isPaused = false;
    },
    open_menu: menuId => {
      const zone = envScope.map || envScope.zone || engine.spritz?.world?.currentZone;
      if (zone?.openMenu) zone.openMenu(menuId);
    },
    show_bubble,
    say: show_bubble,
    hide_bubble: spriteId => {
      if (spriteId) {
        const entity = resolveEntity(engine, envScope, spriteId);
        if (entity?.hideBubble) entity.hideBubble();
        else entity?.speech?.hide?.();
        dispatchEngineEvent(engine, 'pixos:speech-bubble', {
          spriteId: typeof spriteId === 'string' ? spriteId : entity?.id || null,
          text: null,
        });
        return true;
      }
      const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
      const zone = envScope?.zone || world?.currentZone;
      for (const entity of [...(zone?.spriteList || []), ...(zone?.objectList || [])]) {
        entity?.hideBubble?.();
      }
      dispatchEngineEvent(engine, 'pixos:speech-bubble', { spriteId: null, text: null });
      return true;
    },
    set_greeting: (spriteIdOrText, maybeText, options = {}) => {
      const hasExplicitSprite = typeof maybeText === 'string';
      const targetId = hasExplicitSprite ? spriteIdOrText : 'avatar';
      const text = hasExplicitSprite ? maybeText : spriteIdOrText;
      const opts = toPlainVal(hasExplicitSprite ? options : maybeText) || {};
      const entity = resolveEntity(engine, envScope, targetId);
      if (entity && typeof entity.setGreeting === 'function') {
        entity.setGreeting(String(text ?? ''), opts);
        return true;
      }
      return show_bubble(targetId, text, { duration: opts.duration ?? 4000, ...opts });
    },
    prompt_input,
    ask_input: prompt_input,
    open_chat: (options = {}) => {
      const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
      world?.openChat?.(toPlainVal(options) || {});
      return Boolean(world);
    },
    close_chat: () => {
      const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
      world?.closeChat?.();
      return Boolean(world);
    },
    send_chat: (text, options = {}) => {
      const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
      return world?.sendChatMessage?.(String(text ?? ''), toPlainVal(options) || {}) || null;
    },
    get_chat_history: (limit = 50) => {
      const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
      return world?.getChatHistory?.(limit) || [];
    },
    sprite_dialogue: (spriteId, dialogue, options = {}) => {
      const opts = toPlainVal(options) || {};
      return () =>
        new Promise(resolve => {
          debug('PixoScript', 'playing dialogue via lua', {
            zone: envScope.zone,
            spriteId,
            dialogue,
          });
          if (opts.bubble !== false) {
            show_bubble(spriteId, dialogue, {
              duration: opts.duration ?? 3200,
              style: opts.style || 'default',
            });
          }
          if (envScope.zone?.spriteDialogue) {
            opts.onClose = () => resolve();
            return envScope.zone.spriteDialogue(spriteId, dialogue, opts).then(() => {
              debug('PixoScript', 'played dialogue via lua', {
                zone: envScope.zone,
                spriteId,
                dialogue,
              });
            });
          }
          resolve();
          return undefined;
        });
    },
    show_dialogue: (textOrSpeaker, optsOrText, maybeOpts) => {
      const opts =
        maybeOpts && typeof maybeOpts === 'object'
          ? toPlainVal(maybeOpts)
          : optsOrText && typeof optsOrText === 'object'
            ? toPlainVal(optsOrText)
            : null;
      if (typeof optsOrText === 'string') {
        return show_message(optsOrText, {
          speaker: String(textOrSpeaker || ''),
          portrait: opts?.portrait || null,
        });
      }
      if (opts && (opts.speaker || opts.portrait)) {
        return show_message(String(textOrSpeaker || ''), {
          speaker: opts.speaker || null,
          portrait: opts.portrait || null,
        });
      }
      return show_message(String(textOrSpeaker || ''));
    },
    hide_dialogue: () => {
      const world = engine.world || engine.spritz?.world;
      if (world) {
        world._pendingDialogue = null;
        if (typeof world.clearPendingMessage === 'function') {
          world.clearPendingMessage();
        } else {
          world._pendingMessage = null;
        }
        if (typeof world.clearPendingChoice === 'function') {
          world.clearPendingChoice(0);
        } else {
          world._pendingChoice = null;
        }
        if (typeof world.clearPendingInput === 'function') {
          world.clearPendingInput(null);
        } else {
          world._pendingInput = null;
        }
      }
    },
    show_choice: (prompt, options) => {
      return new Promise(resolve => {
        try {
          const world = engine.getContext?.()?.world || engine.world || engine.spritz?.world;
          if (!world) {
            debug('Choice', prompt, options);
            resolve(0);
            return;
          }
          const rawOptions = toPlainVal(options);
          const plainOptions = Array.isArray(rawOptions)
            ? rawOptions.map(o =>
                o && typeof o.toObject === 'function' ? o.toObject() : String(o ?? '')
              )
            : Object.values(rawOptions || {}).map(o =>
                o && typeof o.toObject === 'function' ? o.toObject() : String(o ?? '')
              );
          debug('Choice', prompt, plainOptions);
          if (!world._dialogUIActive) {
            if (typeof world.clearPendingChoice === 'function') world.clearPendingChoice(0);
            else world._pendingChoice = null;
            resolve(0);
            return;
          }
          let settled = false;
          const done = idx => {
            if (settled) return;
            settled = true;
            resolve(idx);
          };
          const entry = {
            prompt: String(prompt ?? ''),
            options: plainOptions,
            resolve: index => {
              if (typeof world.clearPendingChoice === 'function') {
                world.clearPendingChoice(index);
              } else {
                world._pendingChoice = null;
              }
              done(index);
            },
          };
          if (typeof world.setPendingChoice === 'function') {
            world.setPendingChoice(entry);
          } else {
            world._pendingChoice = entry;
          }
        } catch (e) {
          console.warn('show_choice failed', e);
          resolve(0);
        }
      });
    },
    t: (key, params) => {
      return engine.localization?.t?.(key, toPlainVal(params) || {}) ?? String(key ?? '');
    },
    set_locale: lang => engine.localization?.setLocale?.(lang) ?? lang,
    get_locale: () => engine.localization?.getLocale?.() ?? 'en',
    load_locale: async lang => {
      const zip = engine.spritz?.zip || engine.world?.spritz?.zip;
      if (!engine.localization || !zip) return false;
      return engine.localization.loadFromZip(zip, lang);
    },
  };
}
