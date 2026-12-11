import { debug } from '@Engine/utils/debug-logger.js';

/**
 * PixoScript bindings for dialogue, choices, menus, notifications, and localization.
 */
export function createDialogueBindings({ engine, envScope, toPlainVal }) {
  const show_message = (msg, meta) => {
    return new Promise(resolve => {
      try {
        const world = engine.world || engine.spritz?.world;
        if (typeof window !== 'undefined' && world) {
          window.__pixosWorld = world;
        }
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
    sprite_dialogue: (spriteId, dialogue, options = {}) => {
      return () =>
        new Promise(resolve => {
          debug('PixoScript', 'playing dialogue via lua', {
            zone: envScope.zone,
            spriteId,
            dialogue,
          });
          options.onClose = () => resolve();
          return envScope.zone.spriteDialogue(spriteId, dialogue, options).then(() => {
            debug('PixoScript', 'played dialogue via lua', {
              zone: envScope.zone,
              spriteId,
              dialogue,
            });
          });
        });
    },
    show_message,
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
      }
    },
    show_notification: msg => show_message(String(msg || '')),
    show_choice: (prompt, options) => {
      return new Promise(resolve => {
        try {
          const world = engine.world || engine.spritz?.world;
          if (typeof window !== 'undefined' && world) {
            window.__pixosWorld = world;
          }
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
    run_scene: sceneActions => {
      const raw = toPlainVal(sceneActions);
      const list = Array.isArray(raw) ? raw : Object.values(raw || {});
      for (const act of list) {
        const a = toPlainVal(act);
        if (!a) continue;
        if (a.action === 'dialogue' && Array.isArray(a.args)) {
          const lines = a.args[0];
          const text = Array.isArray(lines)
            ? lines.join('\n')
            : Object.values(lines || {}).join('\n');
          if (text) show_message(text);
        }
      }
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
