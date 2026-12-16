import { debug } from '@Engine/utils/debug-logger.js';
import { resolveTransition } from '@Engine/core/render/TransitionManager.js';

/**
 * PixoScript bindings for cutscenes, SpritzCut (.pxc), pixel VFX, and screen transitions.
 * @param {{ engine: GLEngine, envScope: any, pixoscript: any, toPlainVal: any, loadPackageText: string }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createCutsceneBindings({
  engine,
  envScope,
  pixoscript,
  toPlainVal,
  loadPackageText,
}) {
  return {
    register_cutscene: (name, steps) => {
      try {
        const arr = pixoscript.utils.ensureArray(steps.toObject());
        const jsSteps = arr.map(item =>
          item && typeof item.toObject === 'function' ? item.toObject() : item
        );
        engine.cutsceneManager.register(name, jsSteps);
      } catch (e) {
        console.warn('Failed to register cutscene from Lua', e);
      }
    },
    start_cutscene: name => {
      try {
        engine.cutsceneManager.start(name);
      } catch (e) {
        console.warn('Failed to start cutscene', name, e);
      }
    },
    skip_cutscene: () => {
      try {
        engine.cutsceneManager.skip();
      } catch (e) {
        console.warn('Failed to skip cutscene', e);
      }
    },
    set_backdrop: backdrop => {
      try {
        engine.cutsceneManager.setBackdrop({ backdrop });
      } catch (e) {
        console.warn('Failed to set backdrop', e);
      }
    },
    show_cutout: (sprite, cutout, position = 'left') => {
      try {
        engine.cutsceneManager.showCutout({ sprite, cutout, position });
      } catch (e) {
        console.warn('Failed to show cutout', e);
      }
    },
    play_pixel_vfx: (kind, xOrOpts, yOrOpts, opts) => {
      try {
        let o = {};
        if (xOrOpts && typeof xOrOpts === 'object') {
          o = toPlainVal(xOrOpts) || {};
        } else {
          o = toPlainVal(opts) || {};
          if (xOrOpts !== undefined) o.x = Number(xOrOpts);
          if (yOrOpts !== undefined) o.y = Number(yOrOpts);
        }
        if (typeof engine.playPixelVfx === 'function') {
          return engine.playPixelVfx(String(kind || 'fire'), o);
        }
        if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('pixos:pixel-vfx', {
              detail: { kind: String(kind || 'fire'), options: o },
            })
          );
        }
        return true;
      } catch (e) {
        console.warn('[play_pixel_vfx] failed:', e);
        return false;
      }
    },
    play_transition: async (kind = 'bayer_fade', opts) => {
      try {
        const o = toPlainVal(opts) || {};
        const duration = Number(o.duration ?? 600);
        const direction = o.direction || 'out';
        const resolved = resolveTransition(String(kind), { ...o, duration, direction });
        if (resolved.kind === 'none') return true;
        if (resolved.kind === 'pixel' && typeof engine.playPixelTransition === 'function') {
          await engine.playPixelTransition(resolved.type, {
            ...o,
            duration: resolved.durationMs,
            direction: resolved.direction,
          });
          return true;
        }
        if (engine.renderManager?.startTransition) {
          await engine.renderManager.startTransition({
            ...o,
            effect: resolved.effect || String(kind),
            direction: resolved.direction,
            duration: resolved.durationMs,
          });
          return true;
        }
        return false;
      } catch (e) {
        console.warn('[play_transition] failed:', e);
        return false;
      }
    },
    play_vfx: async vfxPathOrDef => {
      try {
        const raw = toPlainVal(vfxPathOrDef);
        if (typeof raw === 'string') {
          const text = await loadPackageText(raw);
          if (text) {
            if (raw.toLowerCase().endsWith('.vfx.json')) {
              await engine.cutsceneManager.playVfxTimeline(JSON.parse(text));
            } else {
              await engine.cutsceneManager.playPxc(text);
            }
            return true;
          }
          console.warn('[play_vfx] Failed to load VFX file:', raw);
          return false;
        }
        if (raw && typeof raw === 'object') {
          await engine.cutsceneManager.playVfxTimeline(raw);
          return true;
        }
        return false;
      } catch (e) {
        console.error('[play_vfx] Error playing VFX:', e);
        return false;
      }
    },
    play_cutscene: async cutscene => {
      try {
        if (
          typeof cutscene === 'string' &&
          (cutscene.endsWith('.pxc') || cutscene.endsWith('.vfx.json'))
        ) {
          const scriptText = await loadPackageText(cutscene);
          if (scriptText) {
            await new Promise(resolve => {
              if (cutscene.endsWith('.vfx.json')) {
                engine.cutsceneManager.playVfxTimeline(JSON.parse(scriptText)).then(resolve);
              } else {
                engine.cutsceneManager.playPxc(scriptText, { onEnd: resolve }).then(resolve);
              }
            }).catch(() => {});
          } else {
            console.warn('[play_cutscene] Failed to load cutscene file:', cutscene);
          }
        } else if (engine.cutsceneManager && engine.cutsceneManager.isRegistered?.(cutscene)) {
          engine.cutsceneManager.start(cutscene);
          await new Promise(resolve => {
            const poll = () => {
              if (!engine.cutsceneManager.isRunning()) {
                resolve();
              } else {
                setTimeout(poll, 30);
              }
            };
            poll();
          });
        } else if (envScope.zone?.playCutscene) {
          await envScope.zone.playCutscene(cutscene);
        } else {
          console.warn('[play_cutscene] Cutscene not found:', cutscene);
        }
      } catch (e) {
        console.error('[play_cutscene] Error playing cutscene:', e);
      }
    },
    run_cutscene: steps => {
      return () => {
        try {
          const arr = pixoscript.utils.ensureArray(steps.toObject());
          const jsSteps = arr.map(item =>
            item && typeof item.toObject === 'function' ? item.toObject() : item
          );
          return engine.cutsceneManager.runSteps(jsSteps);
        } catch (e) {
          console.warn('Failed to run cutscene', e);
          return Promise.resolve();
        }
      };
    },
    run_transition: (effect = 'fade', direction = 'out', duration = 500) => {
      return () => {
        if (engine.cutsceneManager?.player?.doTransition) {
          return engine.cutsceneManager.player.doTransition(effect, { direction, duration });
        }
        const rm = engine.renderManager;
        if (!rm?.startTransition) return Promise.resolve();
        return rm.startTransition({ effect, direction, duration });
      };
    },
    play_pxc_cutscene: async (filePath, options = {}) => {
      const optsObj = toPlainVal(options) || {};
      try {
        const scriptText = await loadPackageText(filePath);
        if (!scriptText) {
          if (optsObj.onEnd) optsObj.onEnd();
          return;
        }
        if (!engine?.cutsceneManager?.playPxc) {
          debug('PxcPlayer', 'CutsceneManager unavailable; skipping .pxc cutscene:', filePath);
          if (optsObj.onEnd) optsObj.onEnd();
          return;
        }
        await new Promise(resolve => {
          const callbacks = {
            onDialogueShow:
              optsObj.onDialogueShow ||
              (data => {
                debug('PxcPlayer', 'Dialogue:', data.actor, data.text);
              }),
            onBackdropChange:
              optsObj.onBackdropChange ||
              (url => {
                debug('PxcPlayer', 'Backdrop:', url);
              }),
            onEnd: () => {
              debug('PxcPlayer', 'Cutscene ended');
              if (optsObj.onEnd) optsObj.onEnd();
              resolve();
            },
          };
          engine.cutsceneManager.playPxc(scriptText, callbacks).catch(e => {
            console.error('[PixoScript] Error playing .pxc cutscene:', e);
            resolve();
          });
        });
      } catch (e) {
        console.error('[PixoScript] Error playing .pxc cutscene:', e);
      }
    },
    play_pxc_script: (scriptText, options = {}) => {
      return () =>
        new Promise(resolve => {
          try {
            if (!engine?.cutsceneManager?.playPxc) {
              debug('PxcPlayer', 'CutsceneManager unavailable; skipping inline .pxc script');
              if (options.onEnd) options.onEnd();
              resolve();
              return;
            }
            debug('PxcPlayer', 'Playing inline .pxc script');
            const callbacks = {
              onDialogueShow:
                options.onDialogueShow ||
                (data => {
                  debug('PxcPlayer', 'Dialogue:', data.actor, data.text);
                }),
              onBackdropChange:
                options.onBackdropChange ||
                (url => {
                  debug('PxcPlayer', 'Backdrop:', url);
                }),
              onEnd: () => {
                debug('PxcPlayer', 'Cutscene ended');
                if (options.onEnd) options.onEnd();
                resolve();
              },
            };
            engine.cutsceneManager.playPxc(scriptText, callbacks).catch(e => {
              console.error('[PixoScript] Error playing inline .pxc script:', e);
              resolve();
            });
          } catch (e) {
            console.error('[PixoScript] Error playing inline .pxc script:', e);
            resolve();
          }
        });
    },
  };
}
