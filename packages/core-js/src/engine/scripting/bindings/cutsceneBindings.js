import { resolveTransition } from '@Engine/core/render/effects/TransitionManager.js';
import { dispatchEngineEvent } from '@Engine/core/utils/eventTarget.js';
import { debugWarn, debugError } from '../../utils/debugLogger.js';

/**
 * PixoScript bindings for cutscenes, SpritzCut (.pxc), pixel VFX, and screen transitions.
 * @param {{ engine: GLEngine, envScope: any, pixoscript: any, toPlainVal: any, loadPackageText: string }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createCutsceneBindings({ engine, envScope, toPlainVal, loadPackageText }) {
  return {
    is_cutscene_playing: () => {
      try {
        return Boolean(engine?.cutsceneManager?.isRunning?.());
      } catch {
        return false;
      }
    },
    skip_cutscene: () => {
      try {
        engine?.cutsceneManager?.skip?.();
      } catch (e) {
        debugWarn('cutsceneBindings', 'Failed to skip cutscene', e);
      }
    },
    set_backdrop: backdrop => {
      try {
        engine?.cutsceneManager?.setBackdrop?.({ backdrop });
      } catch (e) {
        debugWarn('cutsceneBindings', 'Failed to set backdrop', e);
      }
    },
    show_cutout: (sprite, cutout, position = 'left') => {
      try {
        engine?.cutsceneManager?.showCutout?.({ sprite, cutout, position });
      } catch (e) {
        debugWarn('cutsceneBindings', 'Failed to show cutout', e);
      }
    },
    play_pixel_vfx: (kind, xOrOpts, yOrOpts, opts) => {
      try {
        let o = {};
        let rawOptsObj = null;
        if (xOrOpts && typeof xOrOpts === 'object') {
          rawOptsObj = xOrOpts;
          o = toPlainVal(xOrOpts) || {};
        } else {
          rawOptsObj = opts;
          o = toPlainVal(opts) || {};
          if (xOrOpts !== undefined) o.x = Number(xOrOpts);
          if (yOrOpts !== undefined) o.y = Number(yOrOpts);
        }

        // Preserve Lua callback functions (onImpact / onComplete) before plain-object conversion strips them
        const getCallback = key => {
          if (typeof o[key] === 'function') return o[key];
          if (rawOptsObj && typeof rawOptsObj.get === 'function') {
            const fn = rawOptsObj.get(key);
            if (typeof fn === 'function') return fn;
          }
          return null;
        };
        const onImpact = getCallback('onImpact');
        const onComplete = getCallback('onComplete');

        // Resolve parameterized pack VFX defaults (`<pack>:<vfx>`)
        const kindStr = String(kind || 'fire');
        const packVfx = engine.packLibraryManager?.resolvePackVfx?.(kindStr) || null;
        if (packVfx?.params && typeof packVfx.params === 'object') {
          const mergedParams = {};
          for (const [pk, pDef] of Object.entries(packVfx.params)) {
            const defVal = pDef && typeof pDef === 'object' ? pDef.default : pDef;
            mergedParams[pk] = o.params && pk in o.params ? o.params[pk] : pk in o ? o[pk] : defVal;
          }
          o.params = { ...mergedParams, ...(o.params || {}) };
        }

        // Normalize ergonomic aliases: `target` -> `targetId`, `origin` -> `originId` + world coords
        if (o.target && !o.targetId && typeof o.target === 'string') {
          o.targetId = o.target;
        }
        if (o.origin && !o.originId && typeof o.origin === 'string') {
          o.originId = o.origin;
        }
        const zone = engine.spritz?.world?.currentZone || envScope.zone || envScope.map;
        const resolveEntityPos = id => {
          if (!id || !zone) return null;
          const spr = zone.getSpriteById?.(id) || engine.spritz?.world?.spriteDict?.[id] || null;
          if (!spr?.pos) return null;
          return Array.isArray(spr.pos) ? [...spr.pos] : [spr.pos.x, spr.pos.y, spr.pos.z ?? 0];
        };
        if (o.originId && !o.fromPos) {
          const fp = resolveEntityPos(o.originId);
          if (fp) o.fromPos = fp;
        }
        if (o.targetId && !o.toPos) {
          const tp = resolveEntityPos(o.targetId);
          if (tp) o.toPos = tp;
        }

        if (onImpact) {
          const impactDelay = Math.max(
            0,
            Number(o.impactMs ?? (Number(o.duration) ? Number(o.duration) * 0.45 : 180))
          );
          setTimeout(() => {
            try {
              onImpact();
            } catch (cbErr) {
              debugWarn('cutsceneBindings', '[play_pixel_vfx] onImpact callback failed:', cbErr);
            }
          }, impactDelay);
        }
        if (onComplete) {
          const completeDelay = Math.max(50, Number(o.duration ?? 550));
          setTimeout(() => {
            try {
              onComplete();
            } catch (cbErr) {
              debugWarn('cutsceneBindings', '[play_pixel_vfx] onComplete callback failed:', cbErr);
            }
          }, completeDelay);
        }

        if (typeof engine.playPixelVfx === 'function') {
          return engine.playPixelVfx(kindStr, o);
        }
        dispatchEngineEvent(engine, 'pixos:pixel-vfx', {
          kind: kindStr,
          options: o,
        });
        return true;
      } catch (e) {
        debugWarn('cutsceneBindings', '[play_pixel_vfx] failed:', e);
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
        debugWarn('cutsceneBindings', '[play_transition] failed:', e);
        return false;
      }
    },
    play_vfx: async vfxPathOrDef => {
      try {
        const cm = engine?.cutsceneManager;
        if (!cm) return false;
        const raw = toPlainVal(vfxPathOrDef);
        if (typeof raw === 'string') {
          const text = await loadPackageText(raw);
          if (text) {
            if (raw.toLowerCase().endsWith('.vfx.json')) {
              await cm.playVfxTimeline?.(JSON.parse(text));
            } else {
              await cm.playPxc?.(text);
            }
            return true;
          }
          debugWarn('cutsceneBindings', '[play_vfx] Failed to load VFX file:', raw);
          return false;
        }
        if (raw && typeof raw === 'object') {
          await cm.playVfxTimeline?.(raw);
          return true;
        }
        return false;
      } catch (e) {
        debugError('cutsceneBindings', '[play_vfx] Error playing VFX:', e);
        return false;
      }
    },
    play_cutscene: async (cutscene, opts) => {
      try {
        const cm = engine?.cutsceneManager;
        const plainOpts = opts && typeof opts === 'object' ? toPlainVal(opts) : null;
        const onEnd =
          typeof opts === 'function'
            ? opts
            : typeof plainOpts?.onEnd === 'function'
              ? plainOpts.onEnd
              : typeof opts?.get === 'function' && typeof opts.get('onEnd') === 'function'
                ? opts.get('onEnd')
                : null;

        if (
          typeof cutscene === 'string' &&
          (cutscene.endsWith('.pxc') || cutscene.endsWith('.vfx.json'))
        ) {
          const scriptText = await loadPackageText(cutscene);
          if (scriptText) {
            if (cutscene.endsWith('.vfx.json')) {
              await cm?.playVfxTimeline?.(JSON.parse(scriptText));
            } else {
              await cm?.playPxc?.(scriptText);
            }
          } else {
            debugWarn(
              'cutsceneBindings',
              '[play_cutscene] Failed to load cutscene file:',
              cutscene
            );
          }
        } else if (typeof cutscene === 'string' && cutscene.trimStart().startsWith('@')) {
          await cm?.playPxc?.(cutscene);
        } else if (envScope.zone?.playCutscene) {
          await envScope.zone.playCutscene(cutscene);
        } else {
          debugWarn('cutsceneBindings', '[play_cutscene] Cutscene not found:', cutscene);
        }

        if (typeof onEnd === 'function') {
          try {
            await onEnd();
          } catch (cbErr) {
            debugError('cutsceneBindings', '[play_cutscene] onEnd callback failed:', cbErr);
          }
        }
      } catch (e) {
        debugError('cutsceneBindings', '[play_cutscene] Error playing cutscene:', e);
      }
    },
  };
}
