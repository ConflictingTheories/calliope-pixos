/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Live Hot-Module Replacement (HMR) patch engine for Studio SceneTest playtest sessions.
 * Applies edited `.pxs`, `.pxsl`/`.glsl`, `.pxc`, `maps/<id>/map.json`, and `data/*.json`
 * files directly into the running `GLEngine` without resetting WebGL or losing gameplay state.
 */

/**
 * Classifies a saved package path into its HMR reload category.
 * @param {string|null} filePath
 * @returns {'script'|'shader'|'cutscene'|'map'|'data'|'other'}
 */
export function classifyHmrPath(filePath) {
  const clean = String(filePath || '')
    .replace(/^\/+/, '')
    .toLowerCase();
  if (!clean) return 'script';
  if (clean.endsWith('.pxs')) return 'script';
  if (clean.endsWith('.pxsl') || clean.endsWith('.glsl') || clean.endsWith('.frag')) {
    return 'shader';
  }
  if (clean.endsWith('.pxc')) return 'cutscene';
  if (/^maps\/[^/]+\/(?:map|cells)\.json$/.test(clean)) return 'map';
  if (clean.startsWith('data/') && clean.endsWith('.json')) return 'data';
  return 'other';
}

/**
 * Dispatches a global `pixos:hot-reload-file` event when Studio Playtest is active.
 * Called by SaveCoordinator after any successful save/writeDirect.
 * @param {string} path
 * @param {string|Uint8Array|Blob|null} content
 * @returns {boolean} True if dispatched to an active playtest session.
 */
export function notifyPlaytestHmr(path, content) {
  if (typeof window === 'undefined' || !window.__PIXOS_PLAYTEST_ACTIVE__) return false;
  if (!path || typeof content !== 'string') return false;
  window.dispatchEvent(
    new CustomEvent('pixos:hot-reload-file', {
      detail: { path: String(path).replace(/^\/+/, ''), content },
    })
  );
  return true;
}

/**
 * Applies a live HMR patch to a running `GLEngine` + `runtimeZip` without tearing down WebGL.
 * @param {object} engine
 * @param {object} runtimeZip
 * @param {string|null} [filePath=null]
 * @param {string|null} [content=null]
 * @returns {Promise<{ ok: boolean, kind: string, detail: string }>}
 */
export async function applyPlaytestHmrPatch(engine, runtimeZip, filePath = null, content = null) {
  if (!engine || !runtimeZip) {
    return { ok: false, kind: 'none', detail: 'Playtest engine not ready' };
  }

  const cleanPath = filePath ? String(filePath).replace(/^\/+/, '') : null;
  if (cleanPath && content !== null && typeof runtimeZip.file === 'function') {
    runtimeZip.file(cleanPath, content);
  }

  const kind = classifyHmrPath(cleanPath);
  const world = engine.spritz?.world;

  if (kind === 'script') {
    if (cleanPath && content !== null) {
      engine.spritz?.interpreter?.registerScript?.(cleanPath, content);
    } else {
      engine.spritz?.interpreter?.clearModuleCache?.();
    }
    world?.currentZone?.loadScripts?.(true);
    engine._callbackManager?.emit?.('hmr:reloaded', { kind, path: cleanPath });
    return {
      ok: true,
      kind,
      detail: cleanPath ? `Hot-reloaded script ${cleanPath}` : 'Hot-reloaded scripts',
    };
  }

  if (kind === 'shader') {
    const rm = engine.renderManager;
    const shaderName = cleanPath
      ? cleanPath
          .split('/')
          .pop()
          .replace(/\.(pxsl|glsl|frag)$/i, '')
      : null;
    if (shaderName && content && rm?.effectManager?.registerCustomShader) {
      rm.effectManager.registerCustomShader(shaderName, content);
    } else if (shaderName && content && rm?.skyboxManager?.registerCustomShader) {
      rm.skyboxManager.registerCustomShader(shaderName, content);
    }
    engine._callbackManager?.emit?.('hmr:reloaded', { kind, path: cleanPath });
    return { ok: true, kind, detail: `Hot-reloaded shader ${cleanPath || 'custom'}` };
  }

  if (kind === 'cutscene') {
    engine._callbackManager?.emit?.('hmr:reloaded', { kind, path: cleanPath });
    return { ok: true, kind, detail: `Hot-reloaded cutscene ${cleanPath}` };
  }

  if (kind === 'map' && cleanPath && content) {
    const mapId = cleanPath.split('/')[1];
    const zone = world?.currentZone;
    if (zone && (!zone.id || zone.id === mapId)) {
      try {
        const parsed = JSON.parse(content);
        if (cleanPath.endsWith('/map.json')) {
          if (parsed.atmosphere && typeof zone.applyAtmosphere === 'function') {
            zone.atmosphere = parsed.atmosphere;
            zone.applyAtmosphere(parsed.atmosphere);
          }
          if (parsed.postProcessing) {
            zone.postProcessing = parsed.postProcessing;
          }
        } else if (cleanPath.endsWith('/cells.json') && Array.isArray(parsed?.cells)) {
          zone.cells = parsed.cells;
          zone.rebuildMeshes?.();
        }
      } catch {
        return { ok: false, kind, detail: `Invalid JSON in ${cleanPath}` };
      }
    }
    engine._callbackManager?.emit?.('hmr:reloaded', { kind, path: cleanPath });
    return { ok: true, kind, detail: `Hot-reloaded map ${cleanPath}` };
  }

  if (kind === 'data') {
    if (engine.contentDatabase?.loadFromZip) {
      await engine.contentDatabase.loadFromZip(runtimeZip);
      engine.contentDatabase.hydrateEngine(engine, world);
    } else if (world?.characters?.loadFromZip) {
      await world.characters.loadFromZip(runtimeZip);
    }
    engine._callbackManager?.emit?.('hmr:reloaded', { kind, path: cleanPath });
    return { ok: true, kind, detail: `Hot-reloaded data ${cleanPath}` };
  }

  engine._callbackManager?.emit?.('hmr:reloaded', { kind, path: cleanPath });
  return { ok: true, kind, detail: `Updated ${cleanPath || 'package'}` };
}

export default { classifyHmrPath, notifyPlaytestHmr, applyPlaytestHmrPatch };
