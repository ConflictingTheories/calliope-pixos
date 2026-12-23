/**
 * Asset resolution and mock preview engine helpers for CutscenePlayer.
 */

import { generatePlaceholder, generateBackdropPlaceholder } from './cutscenePreviewHelpers.js';

/**
 * Resolves a cutscene asset reference (sprite JSON, portrait, backdrop, or audio)
 * against the editor package `assetLoader` with in-memory URL caching and optional
 * SVG placeholder fallback.
 */
export async function resolveCutsceneEditorAsset({
  path,
  isBackdrop = false,
  allowPlaceholder = true,
  assetLoader,
  cache,
}) {
  if (!path) return null;
  const cacheKey = `${allowPlaceholder ? 'p:' : 'r:'}${path}`;
  if (cache[cacheKey]) return cache[cacheKey];

  if (path.startsWith('data:') && !path.startsWith('data:image/')) {
    if (!allowPlaceholder) return null;
    const name = path.replace('data:', '');
    const placeholder = isBackdrop ? generateBackdropPlaceholder(name) : generatePlaceholder(name);
    cache[cacheKey] = placeholder;
    return placeholder;
  }

  if (/^(?:https?:|blob:|data:image\/)/i.test(path)) {
    cache[cacheKey] = path;
    return path;
  }

  const tryLoad = async p => {
    if (typeof assetLoader !== 'function') return null;
    try {
      return await assetLoader(p);
    } catch {
      return null;
    }
  };

  if (!isBackdrop && path.endsWith('.json')) {
    const jsonUrl = await tryLoad(path);
    if (jsonUrl) {
      try {
        const response = await fetch(jsonUrl);
        const spriteData = await response.json();
        const rel = spriteData?.portraitSrc || spriteData?.src;
        if (rel) {
          const resolvedPath = path.replace(/[^/]+$/, rel);
          const imgUrl = await tryLoad(resolvedPath);
          if (imgUrl) {
            cache[cacheKey] = imgUrl;
            return imgUrl;
          }
        }
      } catch {
        // Fall through
      }
    }
  } else {
    const directUrl = await tryLoad(path);
    if (directUrl) {
      cache[cacheKey] = directUrl;
      return directUrl;
    }

    if (!isBackdrop && !/\.[a-z0-9]{2,5}$/i.test(path)) {
      const isPortraitRef = path.includes('portrait');
      const candidates = isPortraitRef
        ? [`textures/${path}.gif`, `${path}.gif`, `textures/${path}.png`, `${path}.png`]
        : [`${path}.gif`, `${path}.png`, `textures/${path}.gif`, `${path}.json`];
      for (const candidate of candidates) {
        const url = await tryLoad(candidate);
        if (!url) continue;
        if (candidate.endsWith('.json')) {
          try {
            const res = await fetch(url);
            const data = await res.json();
            const rel = data?.portraitSrc || data?.src;
            if (rel) {
              const imgUrl = await tryLoad(candidate.replace(/[^/]+$/, rel));
              if (imgUrl) {
                cache[cacheKey] = imgUrl;
                return imgUrl;
              }
            }
          } catch {
            continue;
          }
        } else {
          cache[cacheKey] = url;
          return url;
        }
      }
    }
  }

  if (!allowPlaceholder) return null;
  const name = path.split('/').pop() || (isBackdrop ? 'BACKDROP' : 'SPRITE');
  const placeholder = isBackdrop ? generateBackdropPlaceholder(name) : generatePlaceholder(name);
  cache[cacheKey] = placeholder;
  return placeholder;
}

/**
 * Builds the lightweight preview engine adapter consumed by `PxcPlayer`
 * inside Studio's Cutscene Editor (flag store, HTML5 audio + export bus wiring,
 * and active zone dimensions).
 */
export function createCutscenePreviewEngine({
  previewFlagsRef,
  previewAudioRef,
  exportAudioBusRef,
  resolveAsset,
  liveMapName,
  mapWidth,
  mapHeight,
}) {
  const store = {
    get: key => previewFlagsRef.current.get(key),
    set: (key, val) => {
      previewFlagsRef.current.set(key, val);
    },
    has: key => previewFlagsRef.current.has(key),
  };

  const stopBgmAudio = () => {
    if (previewAudioRef.current.bgmAudio) {
      try {
        previewAudioRef.current.bgmAudio.pause();
        previewAudioRef.current.bgmAudio.src = '';
      } catch {
        /* ignore */
      }
      previewAudioRef.current.bgmAudio = null;
    }
    previewAudioRef.current.bgm = null;
  };

  const playAudioAsset = async (target, { loop = false } = {}) => {
    if (!target || typeof Audio === 'undefined') return null;
    let url = await resolveAsset(target, false);
    if ((!url || url.startsWith('data:image/svg+xml')) && !target.startsWith('audio/')) {
      url = await resolveAsset(`audio/${target}`, false);
    }
    if (!url || url.startsWith('data:image/svg+xml')) return null;
    try {
      const audio = new Audio(url);
      audio.crossOrigin = 'anonymous';
      audio.loop = loop;
      audio.volume = loop ? 0.5 : 0.7;
      if (exportAudioBusRef.current) {
        exportAudioBusRef.current.connectMediaElement(audio);
      }
      if (loop) {
        stopBgmAudio();
        previewAudioRef.current.bgm = target;
        previewAudioRef.current.bgmAudio = audio;
      } else {
        previewAudioRef.current.sfxAudios.add(audio);
        audio.addEventListener(
          'ended',
          () => {
            previewAudioRef.current.sfxAudios.delete(audio);
          },
          { once: true }
        );
      }
      audio.play().catch(() => {});
      return audio;
    } catch {
      return null;
    }
  };

  const audioSystem = {
    playMusic: async target => playAudioAsset(target, { loop: true }),
    stopMusic: () => stopBgmAudio(),
    play: async target => playAudioAsset(target, { loop: false }),
  };

  return {
    store,
    audioSystem,
    spritz: {
      world: {
        currentZone: {
          name: liveMapName || 'preview',
          width: mapWidth,
          height: mapHeight,
        },
      },
    },
  };
}
