import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import PropTypes from 'prop-types';
import { Clapperboard, Image as ImageIcon, User } from 'lucide-react';
import { debug } from '../../shared/debugLogger.js';
import { Button } from '@pixospritz/ui';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  projectMapCoordsToStage,
  reduceCameraCommand,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';
import { createPixelVfx, hasPixelVfx } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';

// Dynamically import html2canvas for DOM-to-canvas capture
let html2canvasModule = null;
/**
 * Gets html2 canvas.
 * @returns {Promise<null>}
 */
async function getHtml2Canvas() {
  if (!html2canvasModule) {
    try {
      html2canvasModule = (await import('html2canvas')).default;
    } catch (err) {
      console.warn('html2canvas not available:', err);
      return null;
    }
  }
  return html2canvasModule;
}

const VFX_PRESET_PALETTES = {
  fire: ['#fbbf24', '#f97316', '#ef4444', '#fef08a'],
  ember: ['#fb923c', '#f97316', '#dc2626', '#fde047'],
  embers: ['#fb923c', '#f97316', '#dc2626', '#fde047'],
  ice: ['#e0f2fe', '#7dd3fc', '#38bdf8', '#0284c7'],
  frost: ['#e0f2fe', '#bae6fd', '#38bdf8', '#818cf8'],
  lightning: ['#fef08a', '#facc15', '#38bdf8', '#ffffff'],
  thunder: ['#fef08a', '#facc15', '#60a5fa', '#ffffff'],
  heal: ['#bbf7d0', '#4ade80', '#22c55e', '#fef08a'],
  poison: ['#d8b4fe', '#a855f7', '#4ade80', '#6b21a8'],
  dark: ['#c084fc', '#7e22ce', '#3b0764', '#f472b6'],
  light: ['#fef9c3', '#fde047', '#ffffff', '#7dd3fc'],
  water: ['#bae6fd', '#38bdf8', '#0284c7', '#e0f2fe'],
  slash: ['#ffffff', '#e2e8f0', '#38bdf8', '#facc15'],
  hit: ['#ffffff', '#fbbf24', '#f87171', '#f97316'],
  sparkle: ['#fef08a', '#38bdf8', '#f472b6', '#ffffff'],
  spark: ['#fde047', '#fb923c', '#ffffff', '#38bdf8'],
  petals: ['#fbcfe8', '#f472b6', '#fda4af', '#fff1f2'],
};

/**
 * Gets VFX palette.
 * @param {*} preset - Preset.
 * @returns {*}
 */
function getVfxPalette(preset) {
  const key = String(preset || 'spark')
    .toLowerCase()
    .replace(/^vfx\/|\.vfx\.json$/g, '');
  for (const [name, colors] of Object.entries(VFX_PRESET_PALETTES)) {
    if (key.includes(name)) return colors;
  }
  return VFX_PRESET_PALETTES.sparkle;
}

/**
 * Executes generate placeholder.
 * @param {string} name - Name.
 * @param {string} [color] - Color.
 * @returns {string}
 */
function generatePlaceholder(name, color = '#112430') {
  const displayName = String(name || 'SPRITE').toUpperCase();
  const textColor = '#f1f5f9';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" font-size="72" fill="${textColor}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/**
 * Executes generate backdrop placeholder.
 * @param {string} name - Name.
 * @returns {string}
 */
function generateBackdropPlaceholder(name) {
  const displayName = String(name || 'BACKDROP').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#08202a"/><text x="50%" y="80%" font-size="64" fill="#aee6ff" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/**
 * React CutscenePlayer component backed by the canonical core-js `PxcPlayer`
 * and pure `PxcEvaluator`. Renders an overflow-clipped camera-transformed scene
 * viewport separate from the static HUD/controls overlay, supports deterministic
 * scrubbing across all directives, concurrent canvas particle VFX, and WebM export.
 */
const CutscenePlayer = forwardRef(
  (
    {
      scriptText,
      documentPath = null,
      speed = 60,
      autoAdvance = false,
      onPlayStart,
      onPlayStop,
      assetLoader,
      onExportProgress,
      liveMapData = null,
      liveMapName = null,
      // Optional host-declared viewport (in map cells) used to project actor
      // coordinates; falls back to the in-script sprite extents.
      stageDimensions = null,
      // Bump this when project assets are edited/replaced so cached resolved
      // URLs (and placeholder fallbacks) are dropped.
      documentAssetRevision = 0,
    },
    ref
  ) => {
    const [events, setEvents] = useState([]);
    const [portraitSrc, setPortraitSrc] = useState(null);
    const [cutinSrc, setCutinSrc] = useState(null);
    const [backdropSrc, setBackdropSrc] = useState(null);
    const [speaker, setSpeaker] = useState('—');
    const [dialogueText, setDialogueText] = useState('(press Play)');
    const [playing, setPlaying] = useState(false);
    const [cutinVisible, setCutinVisible] = useState(false);
    const [portraitVisible, setPortraitVisible] = useState(false);
    const [currentExpression, setCurrentExpression] = useState(null);
    const [sceneMode, setSceneMode] = useState('backdrop');
    const [liveActors, setLiveActors] = useState({});
    const [liveBubbles, setLiveBubbles] = useState({});
    const [scrubIndex, setScrubIndex] = useState(-1);
    const [pendingChoice, setPendingChoice] = useState(null);
    const [zoneBanner, setZoneBanner] = useState(null);
    const [isExporting, setIsExporting] = useState(false);
    const [baseCamera, setBaseCamera] = useState({ x: 0, y: 0, scale: 1, rotate: 0 });
    const [shakeOffset, setShakeOffset] = useState({ x: 0, y: 0, rotate: 0 });
    const [activeVfxList, setActiveVfxList] = useState([]);
    const [damagePopups, setDamagePopups] = useState([]);

    const playerRef = useRef(null);
    const stopFlag = useRef(false);
    const resourceCache = useRef({});
    const stageRef = useRef(null);
    const vfxCanvasRef = useRef(null);
    const exportContextRef = useRef(null);
    const waitInputCleanupRef = useRef(null);
    const pendingTimersRef = useRef(new Set());
    const shakeIntervalRef = useRef(null);
    const nextIdRef = useRef(1);
    const previewFlagsRef = useRef(new Map());
    const previewAudioRef = useRef({ bgm: null, bgmAudio: null, sfxAudios: new Set() });

    const mapWidth = liveMapData?.cells?.[0]?.length || 20;
    const mapHeight = liveMapData?.cells?.length || 16;

    const clearResourceCache = () => {
      Object.values(resourceCache.current).forEach(url => {
        if (typeof url === 'string' && url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            /* ignore */
          }
        }
      });
      resourceCache.current = {};
    };

    const scheduleTimer = (fn, ms) => {
      const id = setTimeout(() => {
        pendingTimersRef.current.delete(id);
        fn();
      }, ms);
      pendingTimersRef.current.add(id);
      return id;
    };

    const waitMs = ms =>
      new Promise(resolve => {
        if (stopFlag.current || !ms || ms <= 0) {
          resolve();
          return;
        }
        scheduleTimer(resolve, ms);
      });

    const clearPendingInteractions = () => {
      if (waitInputCleanupRef.current) {
        try {
          waitInputCleanupRef.current();
        } catch {
          /* ignore */
        }
        waitInputCleanupRef.current = null;
      }
      if (shakeIntervalRef.current) {
        clearInterval(shakeIntervalRef.current);
        shakeIntervalRef.current = null;
      }
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      for (const timerId of pendingTimersRef.current) {
        clearTimeout(timerId);
      }
      pendingTimersRef.current.clear();
      if (previewAudioRef.current.bgmAudio) {
        try {
          previewAudioRef.current.bgmAudio.pause();
          previewAudioRef.current.bgmAudio.src = '';
        } catch {
          /* ignore */
        }
        previewAudioRef.current.bgmAudio = null;
        previewAudioRef.current.bgm = null;
      }
      if (previewAudioRef.current.sfxAudios?.size) {
        for (const el of previewAudioRef.current.sfxAudios) {
          try {
            el.pause();
            el.src = '';
          } catch {
            /* ignore */
          }
        }
        previewAudioRef.current.sfxAudios.clear();
      }
    };

    // Invalidate resource cache whenever documentPath, assetLoader, the asset
    // revision, or the stage viewport changes.
    useEffect(() => {
      clearResourceCache();
    }, [documentPath, assetLoader, documentAssetRevision, stageDimensions]);

    useEffect(() => {
      return () => {
        stopFlag.current = true;
        playerRef.current?.stop();
        playerRef.current = null;
        clearPendingInteractions();
        clearResourceCache();
        if (exportContextRef.current?.stopRecording) {
          exportContextRef.current.stopRecording();
        }
        if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
          exportContextRef.current = null;
        }
      };
    }, []);

    // Canvas particle renderer for concurrent preview VFX instances.
    // Backed by the shared `PixelVfxLibrary`, so what a cutscene previews is
    // exactly what the runtime renders — including custom `.vfx.json` presets
    // registered through the same library, real (x, y) coordinates, and
    // overlapping effects.
    useEffect(() => {
      const canvas = vfxCanvasRef.current;
      if (!canvas) return undefined;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;

      if (activeVfxList.length === 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return undefined;
      }

      let rafId = null;
      // Each instance owns a live library effect and an offscreen canvas so concurrent
      // effects composite cleanly instead of overwriting via putImageData.
      const instances = activeVfxList.map(fx => ({
        ...fx,
        effect: null,
        frame: null,
        offscreen: null,
        offCtx: null,
      }));

      const renderFrame = ts => {
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width || 640));
        const h = Math.max(1, Math.round(rect.height || 360));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.clearRect(0, 0, w, h);
        const now = ts || performance.now();

        for (const fx of instances) {
          const elapsed = Math.max(0, now - fx.startedAt);
          const cx = (fx.x / 100) * w;
          const cy = (fx.y / 100) * h;
          const progress = Math.min(1, elapsed / Math.max(200, fx.duration || 800));
          const palette = getVfxPalette(fx.preset);

          // Real engine effect when the preset exists in PixelVfxLibrary.
          if (hasPixelVfx(fx.preset)) {
            if (!fx.effect || fx.frame?.w !== w || fx.frame?.h !== h) {
              fx.effect = createPixelVfx(fx.preset, {
                x: cx,
                y: cy,
                count: fx.count,
                seed: fx.seed,
                duration: (fx.duration || 800) / 1000,
                ...(fx.args || {}),
              });
              fx.frame = { w, h, data: new Uint32Array(w * h) };
              if (typeof document !== 'undefined') {
                fx.offscreen = document.createElement('canvas');
                fx.offscreen.width = w;
                fx.offscreen.height = h;
                fx.offCtx = fx.offscreen.getContext('2d');
              }
            }
            fx.frame.data.fill(0);
            fx.effect.seek(elapsed / 1000);
            fx.effect.draw(fx.frame, 'back');
            fx.effect.draw(fx.frame, 'front');
            if (fx.offCtx && fx.offscreen) {
              const img = fx.offCtx.createImageData(w, h);
              new Uint32Array(img.data.buffer).set(fx.frame.data);
              fx.offCtx.putImageData(img, 0, 0);
              ctx.drawImage(fx.offscreen, 0, 0);
            }
            continue;
          }

          // Fallback for presets the library does not know: particle burst.
          const count = fx.count || 20;
          ctx.save();
          ctx.globalAlpha = Math.max(0, (1 - progress) * 0.75);
          ctx.strokeStyle = palette[0];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, 8 + progress * 48, 0, Math.PI * 2);
          ctx.stroke();

          for (let p = 0; p < count; p++) {
            const angle = (p / count) * Math.PI * 2 + (fx.seed || 0) * 0.7;
            const speedFactor = 0.5 + ((p * 37) % 10) / 10;
            const dist = progress * 56 * speedFactor;
            const px = cx + Math.cos(angle) * dist;
            const py = cy + Math.sin(angle) * dist - progress * 14;
            const size = Math.max(2, Math.round((1 - progress * 0.65) * 6));
            ctx.fillStyle = palette[p % palette.length];
            ctx.globalAlpha = Math.max(0, 1 - progress);
            ctx.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
          }

          ctx.globalAlpha = Math.max(0, 1 - progress * 0.85);
          ctx.font = 'bold 10px system-ui, sans-serif';
          ctx.fillStyle = palette[0];
          ctx.textAlign = 'center';
          ctx.fillText(String(fx.preset || 'vfx'), cx, cy - 20 - progress * 10);
          ctx.restore();
        }

        rafId = requestAnimationFrame(renderFrame);
      };

      rafId = requestAnimationFrame(renderFrame);
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }, [activeVfxList]);

    useEffect(() => {
      if (scriptText !== undefined && scriptText !== null) {
        const parsed = parsePxcScript(scriptText || '');
        setEvents(parsed);
        if (scrubIndex >= 0 && parsed.length > 0) {
          const clamped = Math.min(scrubIndex, parsed.length - 1);
          const evaluated = evaluateCutsceneStateAt(parsed, clamped, { mapWidth, mapHeight });
          setSceneMode(evaluated.mode);
          setLiveActors(evaluated.actors);
          setLiveBubbles(evaluated.bubbles);
          setBaseCamera(evaluated.camera);
          setSpeaker(evaluated.speaker);
          setDialogueText(evaluated.dialogueText);
        } else {
          const initialMode = parsed.find(e => e.type === 'mode')?.mode || 'backdrop';
          resetDisplay(initialMode);
        }
      }
    }, [scriptText]);

    useImperativeHandle(ref, () => ({
      play() {
        return internalPlay();
      },
      stop() {
        internalStop();
      },
      skip() {
        internalSkip();
      },
      scrubToEvent(idx) {
        scrubToEvent(idx);
      },
      async exportVideo() {
        return internalExport();
      },
      isExporting() {
        return isExporting;
      },
    }));

    /**
     * Resets display.
     * @param {string} [initialMode] - Initial mode.
     */
    function resetDisplay(initialMode = 'backdrop') {
      setBackdropSrc(null);
      setPortraitSrc(null);
      setCutinSrc(null);
      setSpeaker('—');
      setDialogueText('(press Play)');
      setCutinVisible(false);
      setPortraitVisible(false);
      setCurrentExpression(null);
      setSceneMode(initialMode);
      setLiveActors({});
      setLiveBubbles({});
      setScrubIndex(-1);
      setPendingChoice(null);
      setZoneBanner(null);
      setBaseCamera({ x: 0, y: 0, scale: 1, rotate: 0 });
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      setActiveVfxList([]);
      setDamagePopups([]);
    }

    /**
     * Handles spawn preview VFX.
     * @param {{ preset: any, x: number, y: number, z: number, [key: string]: any }} options - Options object.
     */
    function spawnPreviewVfx({ preset, x, y, z, duration = 750, count = 20, args = {} }) {
      const id = nextIdRef.current++;
      const projected =
        x !== undefined && y !== undefined
          ? projectMapCoordsToStage(x, y, mapWidth, mapHeight)
          : { x: 50, y: 45 };
      const instance = {
        id,
        preset: preset || 'spark',
        x: projected.x,
        y: projected.y,
        z: Number(z ?? 1),
        count,
        args,
        seed: id,
        startedAt: performance.now(),
        duration,
      };
      setActiveVfxList(prev => [...prev, instance]);
      scheduleTimer(() => {
        setActiveVfxList(prev => prev.filter(item => item.id !== id));
      }, duration);
    }

    /**
     * Scrub deterministically to any event index across all PxcPlayer directives
     * @param {*} targetIdx - Target idx.
     */
    function scrubToEvent(targetIdx) {
      if (!events.length) return;
      internalStop();
      const clamped = Math.max(0, Math.min(events.length - 1, targetIdx));
      setScrubIndex(clamped);

      const evaluated = evaluateCutsceneStateAt(events, clamped, { mapWidth, mapHeight });
      setSceneMode(evaluated.mode);
      setLiveActors(evaluated.actors);
      setLiveBubbles(evaluated.bubbles);
      setBaseCamera(evaluated.camera);
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      setCurrentExpression(evaluated.expression);
      setSpeaker(evaluated.speaker);
      setDialogueText(evaluated.dialogueText);
      setZoneBanner(evaluated.banner);

      if (evaluated.choice?.options?.length) {
        setPendingChoice({
          options: evaluated.choice.options,
          onSelect: () => setPendingChoice(null),
        });
      } else {
        setPendingChoice(null);
      }

      if (evaluated.vfx.length > 0) {
        const now = performance.now();
        setActiveVfxList(
          evaluated.vfx.map((fx, idx) => ({
            id: nextIdRef.current++,
            preset: fx.preset,
            x: fx.x,
            y: fx.y,
            z: fx.z,
            count: 20,
            seed: idx + 1,
            startedAt: now,
            duration: 1200,
          }))
        );
      } else {
        setActiveVfxList([]);
      }

      if (evaluated.backdropUrl) {
        resolveEditorAsset(evaluated.backdropUrl, true).then(url => {
          setBackdropSrc(url);
        });
      } else {
        setBackdropSrc(null);
      }

      if (evaluated.cutinVisible && evaluated.cutinUrl) {
        setPortraitVisible(false);
        setCutinVisible(true);
        resolveEditorAsset(evaluated.cutinUrl, false).then(url => {
          setCutinSrc(url);
        });
      } else if (evaluated.portraitVisible && evaluated.portraitUrl) {
        setCutinVisible(false);
        setPortraitVisible(true);
        resolveEditorAsset(evaluated.portraitUrl, false).then(url => {
          setPortraitSrc(url);
        });
      } else {
        setPortraitVisible(false);
        setCutinVisible(false);
      }
    }

    /**
     * Resolve an asset URL through the editor ZIP assetLoader with sprite JSON & placeholder fallback.
     * @param {string} path - Path.
     * @param {boolean} [isBackdrop] - Is backdrop.
     * @returns {Promise<null>}
     */
    async function resolveEditorAsset(path, isBackdrop = false) {
      if (!path) return null;
      if (resourceCache.current[path]) return resourceCache.current[path];

      if (path.startsWith('data:') && !path.startsWith('data:image/')) {
        const name = path.replace('data:', '');
        const placeholder = isBackdrop
          ? generateBackdropPlaceholder(name)
          : generatePlaceholder(name);
        resourceCache.current[path] = placeholder;
        return placeholder;
      }

      if (/^(?:https?:|blob:|data:image\/)/i.test(path)) {
        resourceCache.current[path] = path;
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

      // If sprite points to a JSON sprite descriptor, resolve its portraitSrc or src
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
                resourceCache.current[path] = imgUrl;
                return imgUrl;
              }
            }
          } catch {
            // Fall through to placeholder
          }
        }
      } else {
        const directUrl = await tryLoad(path);
        if (directUrl) {
          resourceCache.current[path] = directUrl;
          return directUrl;
        }

        // Probe common portrait/sprite extensions when path has no extension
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
                    resourceCache.current[path] = imgUrl;
                    return imgUrl;
                  }
                }
              } catch {
                continue;
              }
            } else {
              resourceCache.current[path] = url;
              return url;
            }
          }
        }
      }

      const name = path.split('/').pop() || (isBackdrop ? 'BACKDROP' : 'SPRITE');
      const placeholder = isBackdrop
        ? generateBackdropPlaceholder(name)
        : generatePlaceholder(name);
      resourceCache.current[path] = placeholder;
      return placeholder;
    }

    /**
     * Shows choice prompt.
     * @param {Object} options - Options.
     * @returns {Promise}
     */
    function showChoicePrompt(options) {
      if (!Array.isArray(options) || options.length === 0) return Promise.resolve(0);
      return new Promise(resolve => {
        const finish = idx => {
          setPendingChoice(null);
          if (waitInputCleanupRef.current === cancel) waitInputCleanupRef.current = null;
          resolve(idx);
        };
        const cancel = () => {
          setPendingChoice(null);
          resolve(0);
        };
        waitInputCleanupRef.current = cancel;
        setPendingChoice({ options, onSelect: finish });
      });
    }

    /**
     * Executes wait stage input.
     * @returns {Promise}
     */
    function waitStageInput() {
      return new Promise(resolve => {
        if (stopFlag.current) {
          resolve();
          return;
        }
        const cleanup = () => {
          window.removeEventListener('pointerdown', onPointerDown);
          window.removeEventListener('keydown', onKeyDown);
          if (waitInputCleanupRef.current === cleanup) waitInputCleanupRef.current = null;
        };
        const finish = () => {
          cleanup();
          resolve();
        };
        const onPointerDown = e => {
          if (stageRef.current && !stageRef.current.contains(e.target)) return;
          // Never advance dialogue when clicking player controls (Stop, Skip, Scrubber, Choices)
          if (e.target && typeof e.target.closest === 'function') {
            if (e.target.closest('[data-player-control]')) return;
          }
          finish();
        };
        const onKeyDown = e => {
          const t = e.target;
          if (
            t &&
            (t.tagName === 'INPUT' ||
              t.tagName === 'TEXTAREA' ||
              t.tagName === 'SELECT' ||
              t.isContentEditable)
          ) {
            return;
          }
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
            finish();
          }
        };
        waitInputCleanupRef.current = cleanup;
        window.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('keydown', onKeyDown);
      });
    }

    /**
     * Build a lightweight preview engine adapter so `PxcPlayer` has working
     * flag storage, audio preview hooks, and zone/map context instead of `null`.
     * @returns {Record<string, any>}
     */
    function createPreviewEngine() {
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
        let url = await resolveEditorAsset(target, false);
        if ((!url || url.startsWith('data:image/svg+xml')) && !target.startsWith('audio/')) {
          url = await resolveEditorAsset(`audio/${target}`, false);
        }
        if (!url || url.startsWith('data:image/svg+xml')) return null;
        try {
          const audio = new Audio(url);
          audio.loop = loop;
          audio.volume = loop ? 0.5 : 0.7;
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

    /**
     * Apply camera commands to the inner scene viewport.
     * Shake composes as an additive offset so pan/zoom state is preserved.
     * @param {string} subcmd - Subcmd.
     * @param {Array} [params] - Params.
     * @param {{ duration?: number, intensity?: any }} [args] - Args.
     */
    function applyStageCamera(subcmd, params = [], args = {}) {
      const cmd = String(subcmd || '').toLowerCase();
      const durationMs = Number(args.duration ?? params[1] ?? 300);
      if (cmd === 'shake') {
        const intensity = Number(params[0] ?? args.intensity ?? 8);
        if (shakeIntervalRef.current) clearInterval(shakeIntervalRef.current);
        shakeIntervalRef.current = setInterval(() => {
          if (stopFlag.current) {
            clearInterval(shakeIntervalRef.current);
            shakeIntervalRef.current = null;
            setShakeOffset({ x: 0, y: 0, rotate: 0 });
            return;
          }
          const dx = (Math.random() - 0.5) * intensity * 2;
          const dy = (Math.random() - 0.5) * intensity * 2;
          const dr = (Math.random() - 0.5) * Math.min(3, intensity * 0.2);
          setShakeOffset({ x: dx, y: dy, rotate: dr });
        }, 25);
        scheduleTimer(() => {
          if (shakeIntervalRef.current) {
            clearInterval(shakeIntervalRef.current);
            shakeIntervalRef.current = null;
          }
          setShakeOffset({ x: 0, y: 0, rotate: 0 });
        }, durationMs);
        return;
      }
      if (cmd === 'focus') {
        setZoneBanner('Camera focus');
        scheduleTimer(() => setZoneBanner(null), durationMs);
        return;
      }
      if (cmd === 'bind' || cmd === 'follow') {
        setSceneMode('live');
        return;
      }
      setBaseCamera(prev => reduceCameraCommand(prev, cmd, params, args));
    }

    /**
     * Builds the React 2D stage adapter callbacks for the canonical `PxcPlayer`.
     * @param {{ forExport?: boolean, onStepProgress?: Function }} [options] - Options object.
     * @returns {Record<string, any>}
     */
    function buildStageCallbacks({ forExport = false, onStepProgress = null } = {}) {
      let processedEvents = 0;
      const totalEvents = Math.max(1, events.length);

      return {
        skipImagePreload: true,
        assetLoader: resolveEditorAsset,
        onBackdropChange: (url, _options, resolvedUrl) => {
          if (!url) {
            setBackdropSrc(null);
            setSceneMode('live');
          } else {
            setSceneMode('backdrop');
            setBackdropSrc(resolvedUrl || url);
          }
        },
        onDialogueStart: ({ actor, portraitUrl, expression, isCutin }) => {
          if (isCutin) {
            setCutinSrc(portraitUrl || null);
            setCutinVisible(Boolean(portraitUrl));
            setPortraitVisible(false);
          } else {
            setPortraitSrc(portraitUrl || null);
            setPortraitVisible(Boolean(portraitUrl));
            setCutinVisible(false);
          }
          setCurrentExpression(expression && expression !== 'neutral' ? expression : null);
          setSpeaker(actor || '—');
          setDialogueText('');
        },
        onDialogueProgress: ({ displayedText }) => {
          setDialogueText(displayedText);
        },
        onChoiceShow: options => (forExport ? Promise.resolve(0) : showChoicePrompt(options)),
        onWaitForInput: () => (forExport ? waitMs(400) : waitStageInput()),
        onTransition: async resolved => {
          const name = String(
            resolved.requestedEffect || resolved.effect || resolved.type || 'fade'
          ).toLowerCase();
          const duration = resolved.durationMs || 300;
          if (
            name === 'fadeoutbackdrop' ||
            name === 'fade' ||
            name === 'fade-out' ||
            name === 'fade_out'
          ) {
            setBackdropSrc(null);
            await waitMs(duration);
          } else if (name === 'wipe') {
            setCutinVisible(false);
            setPortraitVisible(false);
            await waitMs(duration);
          } else {
            setZoneBanner(`Transition: ${resolved.type || resolved.effect || name}`);
            await waitMs(duration);
            setZoneBanner(null);
          }
        },
        onEvent: async ev => {
          processedEvents += 1;
          setScrubIndex(Math.min(processedEvents - 1, totalEvents - 1));
          if (onStepProgress) {
            onStepProgress(processedEvents, totalEvents);
          }
          switch (ev.type) {
            case 'mode':
              setSceneMode(ev.mode || 'backdrop');
              if (ev.mode === 'live') setBackdropSrc(null);
              break;
            case 'live3d':
              setSceneMode(ev.enabled ? 'live' : 'backdrop');
              if (ev.enabled) setBackdropSrc(null);
              break;
            case 'stagemode':
              setSceneMode('live');
              break;
            case 'sprite': {
              setSceneMode('live');
              const id = ev.targetId || 'actor';
              const { subcmd, params = [] } = ev;
              setLiveActors(prev => {
                const cur = prev[id] || { id, x: 50, y: 55, facing: 'S', anim: 'idle' };
                const next = { ...cur };
                if (
                  (subcmd === 'walk' || subcmd === 'move' || subcmd === 'teleport') &&
                  params.length >= 2
                ) {
                  const projected = projectMapCoordsToStage(
                    params[0],
                    params[1],
                    mapWidth,
                    mapHeight
                  );
                  next.x = projected.x;
                  next.y = projected.y;
                  next.anim = subcmd === 'walk' ? 'walk' : 'idle';
                } else if (subcmd === 'face' && params[0]) {
                  next.facing = params[0];
                } else if ((subcmd === 'animate' || subcmd === 'anim') && params[0]) {
                  next.anim = params[0];
                }
                return { ...prev, [id]: next };
              });
              break;
            }
            case 'bubble': {
              setSceneMode('live');
              setLiveBubbles(prev => ({ ...prev, [ev.spriteId]: ev.text || '' }));
              const dur = Number(ev.duration) || 2200;
              scheduleTimer(() => {
                setLiveBubbles(prev => {
                  const next = { ...prev };
                  delete next[ev.spriteId];
                  return next;
                });
              }, dur);
              break;
            }
            case 'zone': {
              setZoneBanner(
                `Transition → ${ev.zoneId || 'zone'} (${ev.options?.effect || 'fade'})`
              );
              await waitMs(Number(ev.options?.duration) || 450);
              setZoneBanner(null);
              break;
            }
            case 'camera':
              applyStageCamera(ev.subcmd, ev.params, ev.args);
              break;
            case 'vfx':
              spawnPreviewVfx({
                preset: ev.preset || 'spark',
                x: ev.x,
                y: ev.y,
                z: ev.z,
                count: Number(ev.args?.count) || 20,
                duration: Number(ev.args?.duration) || 750,
                args: ev.args || {},
              });
              break;
            case 'hitstop': {
              const dur = Number(ev.duration ?? ev.args?.duration ?? 90);
              setZoneBanner(`Hitstop (${dur}ms)`);
              setShakeOffset({ x: 2, y: -2, rotate: 0.4 });
              await waitMs(dur);
              setShakeOffset({ x: 0, y: 0, rotate: 0 });
              setZoneBanner(null);
              break;
            }
            case 'damage': {
              const amount = ev.amount ?? 0;
              const kind = ev.kind || 'damage';
              const color = kind === 'crit' ? '#fbbf24' : '#ffffff';
              const popupId = nextIdRef.current++;
              const projected =
                ev.x !== undefined && ev.y !== undefined
                  ? projectMapCoordsToStage(ev.x, ev.y, mapWidth, mapHeight)
                  : { x: 50, y: 30 };
              const popup = {
                id: popupId,
                x: projected.x,
                y: projected.y,
                amount,
                kind,
                color,
              };
              setDamagePopups(prev => [...prev, popup]);
              scheduleTimer(() => {
                setDamagePopups(prev => prev.filter(p => p.id !== popupId));
              }, 1000);
              break;
            }
            case 'set':
              setZoneBanner(`${ev.key} = ${ev.value}`);
              scheduleTimer(() => setZoneBanner(null), 280);
              break;
            case 'hook':
              if (ev.action === 'runScript') {
                setZoneBanner(`runScript ${ev.args?.name || ev.args?.script || ''}`.trim());
                scheduleTimer(() => setZoneBanner(null), 400);
              }
              break;
            case 'effect':
            case 'atmosphere':
            case 'fog':
            case 'bloom':
            case 'focal':
            case 'skybox':
            case 'light': {
              const label = [ev.subcmd, ev.preset, ev.shader, ev.id].filter(Boolean).join(' ');
              setZoneBanner(`@${ev.type} ${label}`.trim());
              scheduleTimer(() => setZoneBanner(null), 280);
              break;
            }
            default:
              break;
          }
          if (forExport) {
            await waitMs(50);
          }
        },
      };
    }

    /**
     * Executes internal play.
     * @param {{ forExport?: boolean, onStepProgress?: Function }} [options] - Options object.
     * @returns {Promise<void>}
     */
    async function internalPlay({ forExport = false, onStepProgress = null } = {}) {
      if (!scriptText && !events.length) return;
      internalStop();
      if (!forExport && onPlayStart) onPlayStart();
      stopFlag.current = false;
      setPlaying(true);
      const initialMode = events.find(e => e.type === 'mode')?.mode || 'backdrop';
      resetDisplay(initialMode);

      const previewEngine = createPreviewEngine();
      const player = new PxcPlayer(
        previewEngine,
        buildStageCallbacks({ forExport, onStepProgress })
      );
      const baseSpeedCps = typeof speed === 'function' ? speed() : speed;
      const msPerChar = Math.max(1, Math.round(1000 / Math.max(1, Number(baseSpeedCps) || 60)));
      player.setSpeed(msPerChar);
      player.setAutoAdvance(forExport ? true : Boolean(autoAdvance), forExport ? 300 : 120);
      playerRef.current = player;

      try {
        await player.playCutscene(scriptText || '');
      } finally {
        if (playerRef.current === player) {
          playerRef.current = null;
        }
        setPendingChoice(null);
        setPlaying(false);
        if (!forExport && onPlayStop) onPlayStop();
      }
    }

    /**
     * Executes internal stop.
     */
    function internalStop() {
      stopFlag.current = true;
      if (playerRef.current) {
        playerRef.current.stop();
        playerRef.current = null;
      }
      setPlaying(false);
      clearPendingInteractions();
    }

    /**
     * Executes internal skip.
     */
    function internalSkip() {
      stopFlag.current = true;
      if (playerRef.current) {
        playerRef.current.skip();
        playerRef.current.stop();
        playerRef.current = null;
      }
      setPlaying(false);
      clearPendingInteractions();
      resetDisplay();
      setSpeaker('(skipped)');
      setDialogueText('');
    }

    // ==========================================================================
    // Video Export Functionality (drives canonical PxcPlayer in auto-advance mode)
    // ==========================================================================
    /**
     * Executes internal export.
     * @returns {Promise<Promise|Object|null>}
     */
    async function internalExport() {
      if (!events.length || !stageRef.current) {
        console.warn('Cannot export: no scene or stage element');
        return null;
      }

      const html2canvas = await getHtml2Canvas();
      if (!html2canvas) {
        console.warn('Video export requires html2canvas library.');
        onExportProgress?.({
          status: 'error',
          progress: 0,
          message: 'Video export requires html2canvas.',
        });
        return null;
      }

      setIsExporting(true);
      onExportProgress?.({
        status: 'initializing',
        progress: 0,
        message: 'Setting up recording...',
      });

      let savedOriginalAudio = null;
      try {
        const stageElement = stageRef.current;
        const width = stageElement.offsetWidth || 960;
        const height = stageElement.offsetHeight || 540;

        const recordCanvas = document.createElement('canvas');
        recordCanvas.width = width;
        recordCanvas.height = height;
        const recordCtx = recordCanvas.getContext('2d', { willReadFrequently: true });

        recordCtx.fillStyle = '#000';
        recordCtx.fillRect(0, 0, width, height);

        let audioContext = null;
        let audioDestination = null;
        try {
          audioContext = new (window.AudioContext || window.webkitAudioContext)();
          audioDestination = audioContext.createMediaStreamDestination();
        } catch {
          console.warn('[Export] Audio context not available, exporting without audio');
        }

        const OriginalAudio = window.Audio;
        savedOriginalAudio = OriginalAudio;
        const audioElements = [];

        if (audioContext && audioDestination) {
          window.Audio = function (src) {
            const audio = new OriginalAudio(src);
            audioElements.push(audio);
            audio.addEventListener(
              'canplaythrough',
              () => {
                try {
                  const source = audioContext.createMediaElementSource(audio);
                  source.connect(audioDestination);
                  source.connect(audioContext.destination);
                } catch {
                  // Already connected or error
                }
              },
              { once: true }
            );
            return audio;
          };
        }

        const canvasStream = recordCanvas.captureStream(30);
        const tracks = [...canvasStream.getVideoTracks()];
        if (audioDestination) {
          tracks.push(...audioDestination.stream.getAudioTracks());
        }
        const combinedStream = new MediaStream(tracks);

        let mimeType = 'video/webm';
        const mimeTypes = [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
        ];
        for (const mt of mimeTypes) {
          if (MediaRecorder.isTypeSupported(mt)) {
            mimeType = mt;
            break;
          }
        }

        debug('CutscenePlayer', '[Export] Using mime type:', mimeType);

        const mediaRecorder = new MediaRecorder(combinedStream, {
          mimeType,
          videoBitsPerSecond: 4000000,
        });

        const recordedChunks = [];
        mediaRecorder.ondataavailable = event => {
          if (event.data.size > 0) {
            recordedChunks.push(event.data);
          }
        };
        mediaRecorder.onerror = event => {
          console.error('[Export] MediaRecorder error:', event);
        };

        mediaRecorder.start(50);
        onExportProgress?.({
          status: 'recording',
          progress: 5,
          message: 'Starting playback...',
        });

        const frameCountRef = { value: 0 };
        let isRecording = true;
        let lastCaptureTime = 0;
        const targetFrameTime = 1000 / 30;

        const captureFrame = async () => {
          if (!isRecording) return;
          const now = performance.now();
          if (now - lastCaptureTime < targetFrameTime * 0.8) return;
          lastCaptureTime = now;

          try {
            const capturedCanvas = await html2canvas(stageElement, {
              backgroundColor: '#000',
              scale: 1,
              useCORS: true,
              allowTaint: true,
              logging: false,
              imageTimeout: 0,
              removeContainer: true,
            });
            recordCtx.clearRect(0, 0, width, height);
            recordCtx.drawImage(capturedCanvas, 0, 0, width, height);
            frameCountRef.value++;
          } catch (err) {
            console.warn('Frame capture error:', err);
          }
        };

        let frameLoopId = null;
        const frameLoop = async () => {
          if (!isRecording) return;
          await captureFrame();
          frameLoopId = setTimeout(frameLoop, targetFrameTime);
        };
        frameLoop();

        exportContextRef.current = {
          mediaRecorder,
          audioContext,
          audioElements,
          OriginalAudio,
          frameCountRef,
          stopRecording: () => {
            isRecording = false;
            if (frameLoopId) clearTimeout(frameLoopId);
          },
        };

        await waitMs(300);

        await internalPlay({
          forExport: true,
          onStepProgress: (processed, total) => {
            const progress = 5 + Math.round((processed / total) * 85);
            onExportProgress?.({
              status: 'recording',
              progress,
              message: `Processing event ${processed} of ${total}`,
              event: processed,
              total,
            });
          },
        });

        await waitMs(1000);
        isRecording = false;
        exportContextRef.current.stopRecording();
        await waitMs(200);

        if (mediaRecorder.state === 'recording') {
          mediaRecorder.requestData();
        }
        await waitMs(100);

        onExportProgress?.({
          status: 'processing',
          progress: 92,
          message: 'Processing video...',
        });

        return new Promise(resolve => {
          mediaRecorder.onstop = async () => {
            window.Audio = OriginalAudio;
            audioElements.forEach(audio => {
              try {
                audio.pause();
              } catch {
                /* ignore */
              }
            });
            if (audioContext) {
              try {
                audioContext.close();
              } catch {
                /* ignore */
              }
            }

            onExportProgress?.({
              status: 'finalizing',
              progress: 95,
              message: 'Creating video file...',
            });

            const blob = new Blob(recordedChunks, { type: mimeType });
            if (blob.size === 0) {
              setPlaying(false);
              setIsExporting(false);
              exportContextRef.current = null;
              onExportProgress?.({
                status: 'error',
                progress: 0,
                message: 'Export failed: No video data captured',
              });
              resolve({ success: false, error: 'No video data captured' });
              return;
            }

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cutscene-export-${Date.now()}.webm`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 60000);

            setPlaying(false);
            setIsExporting(false);
            exportContextRef.current = null;

            onExportProgress?.({
              status: 'complete',
              progress: 100,
              message: `Export complete! ${frameCountRef.value} frames, ${(blob.size / 1024 / 1024).toFixed(2)} MB`,
            });

            resolve({
              success: true,
              frames: frameCountRef.value,
              duration: recordedChunks.length * 0.05,
              size: blob.size,
            });
          };

          mediaRecorder.stop();
        });
      } catch (error) {
        console.error('Export failed:', error);
        setIsExporting(false);
        if (exportContextRef.current?.stopRecording) {
          exportContextRef.current.stopRecording();
        }
        if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
        }
        onExportProgress?.({ status: 'error', progress: 0, message: error.message });
        return { success: false, error: error.message };
      } finally {
        if (savedOriginalAudio) {
          window.Audio = savedOriginalAudio;
        } else if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
        }
      }
    }

    const composedX = baseCamera.x + shakeOffset.x;
    const composedY = baseCamera.y + shakeOffset.y;
    const composedScale = baseCamera.scale;
    const composedRotate = baseCamera.rotate + shakeOffset.rotate;
    const isShaking = shakeOffset.x !== 0 || shakeOffset.y !== 0 || shakeOffset.rotate !== 0;

    return (
      <div
        ref={stageRef}
        data-cutscene-stage="true"
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: 'radial-gradient(circle at 50% 35%, #162033 0%, #0b1120 78%)',
          color: '#f8fafc',
          border: '1px solid var(--color-border-strong)',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        {/* Inner camera-transformed scene viewport (isolated from HUD & controls) */}
        <div
          data-scene-viewport="true"
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            transform: `translate(${composedX}px, ${composedY}px) scale(${composedScale}) rotate(${composedRotate}deg)`,
            transition: isShaking ? 'none' : 'transform 0.25s ease-out',
            transformOrigin: 'center center',
          }}
        >
          <div
            id="backdrop"
            style={{
              position: 'absolute',
              inset: 0,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
              backgroundImage: backdropSrc ? `url("${backdropSrc}")` : 'none',
              transition: 'opacity 0.35s ease',
              opacity: backdropSrc ? 1 : 0,
            }}
          />
          {sceneMode === 'live' && !backdropSrc && !(liveMapData?.cells?.length > 0) && (
            <div
              className="world"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              <div
                className="platform"
                style={{
                  width: '64%',
                  height: 110,
                  background:
                    'radial-gradient(ellipse at center, rgba(56, 189, 248, 0.14) 0%, rgba(15, 23, 42, 0.55) 75%)',
                  border: '1px solid rgba(148, 163, 184, 0.22)',
                  borderRadius: 12,
                  marginBottom: 132,
                }}
              />
            </div>
          )}
          {sceneMode === 'live' && !backdropSrc && liveMapData?.cells?.length > 0 && (
            <div
              aria-label="In-context 3D map backdrop"
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'radial-gradient(circle at 50% 40%, #1d2b44 0%, #0b1120 85%)',
                pointerEvents: 'none',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  transform: 'perspective(680px) rotateX(52deg) rotateZ(-36deg) scale(1.05)',
                  display: 'grid',
                  gridTemplateColumns: `repeat(${liveMapData.cells[0]?.length || 1}, 22px)`,
                  gap: 1,
                  padding: 8,
                  background: 'rgba(15, 23, 42, 0.65)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: 6,
                  boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
                }}
              >
                {liveMapData.cells.flatMap((row, rIdx) =>
                  (row || []).map((cell, cIdx) => (
                    <div
                      key={`${rIdx}-${cIdx}`}
                      style={{
                        width: 22,
                        height: 22,
                        background:
                          !cell || cell === 'EMPTY'
                            ? 'rgba(15,23,42,0.25)'
                            : String(cell).toLowerCase().includes('water')
                              ? '#1d4ed8'
                              : String(cell).toLowerCase().includes('wall')
                                ? '#475569'
                                : '#2f4f4f',
                        border: '1px solid var(--px-bg-subtle)',
                      }}
                    />
                  ))
                )}
              </div>
              {liveMapName && (
                <div
                  style={{
                    position: 'absolute',
                    top: 12,
                    right: 14,
                    fontSize: 11,
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(15, 23, 42, 0.8)',
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    color: '#cbd5e1',
                  }}
                >
                  Map: {liveMapName}
                </div>
              )}
            </div>
          )}
          {sceneMode === 'live' && !backdropSrc && Object.keys(liveActors).length > 0 && (
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 8 }}>
              {Object.values(liveActors).map(actor => (
                <div
                  key={actor.id}
                  style={{
                    position: 'absolute',
                    left: `${actor.x}%`,
                    top: `${actor.y}%`,
                    transform: 'translate(-50%, -50%)',
                    transition: 'left 0.35s ease, top 0.35s ease',
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.86)',
                    border: '1px solid rgba(56, 189, 248, 0.7)',
                    color: '#f8fafc',
                    fontSize: 11,
                    fontWeight: 600,
                    textAlign: 'center',
                  }}
                >
                  {liveBubbles[actor.id] && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '115%',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        whiteSpace: 'nowrap',
                        padding: '4px 8px',
                        borderRadius: 8,
                        background: '#f8fafc',
                        color: '#0f172a',
                        fontSize: 11,
                        fontWeight: 600,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                      }}
                    >
                      {liveBubbles[actor.id]}
                    </div>
                  )}
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <User size={11} aria-hidden="true" /> {actor.id}
                  </div>
                  <div style={{ fontSize: 10, opacity: 0.75 }}>
                    {actor.facing} · {actor.anim}
                  </div>
                </div>
              ))}
            </div>
          )}
          {/* Concurrent particle VFX canvas overlay */}
          <canvas
            ref={vfxCanvasRef}
            aria-label="VFX preview layer"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              zIndex: 18,
            }}
          />
          {damagePopups.length > 0 && (
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 20 }}>
              {damagePopups.map(dp => (
                <div
                  key={dp.id}
                  style={{
                    position: 'absolute',
                    left: `${dp.x || 50}%`,
                    top: `${dp.y || 30}%`,
                    transform: 'translate(-50%, -50%)',
                    animation: 'damageFloat 1s ease-out forwards',
                    fontWeight: 800,
                    fontSize: 16,
                    color: dp.color || '#ffffff',
                    textShadow: '0 0 10px rgba(0,0,0,0.9)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {dp.amount}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Animations live outside the conditional overlays so they exist before first use */}
        <style>
          {`
            @keyframes damageFloat {
              0% { transform: translate(-50%, -50%) translateY(0); opacity: 1; }
              100% { transform: translate(-50%, -50%) translateY(-40px); opacity: 0; }
            }
          `}
        </style>

        {/* Static HUD & Controls Overlay (never warped by camera pan/zoom/shake) */}
        <div
          className="portrait"
          style={{
            position: 'absolute',
            left: 18,
            bottom: 110,
            width: 160,
            height: 160,
            borderRadius: 8,
            overflow: 'hidden',
            background: '#0f172a',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            boxShadow: '0 8px 24px rgba(0,0,0,.6)',
            transition: 'transform 0.25s, opacity 0.25s, z-index 0.1s',
            opacity: portraitVisible ? 1 : 0,
            transform: portraitVisible ? 'none' : 'translateY(10px)',
            zIndex: portraitVisible ? 10 : -1,
            pointerEvents: 'none',
          }}
        >
          {portraitSrc && (
            <img
              src={portraitSrc}
              alt="portrait"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
          {currentExpression && portraitVisible && (
            <div
              style={{
                position: 'absolute',
                bottom: 4,
                right: 4,
                fontSize: '32px',
                lineHeight: 1,
                background: 'rgba(0,0,0,0.6)',
                borderRadius: '50%',
                width: '40px',
                height: '40px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
              }}
            >
              {currentExpression === 'smile' && '😊'}
              {currentExpression === 'sad' && '😢'}
              {currentExpression === 'annoyed' && '😠'}
              {currentExpression === 'shocked' && '😨'}
              {currentExpression === 'neutral' && '😐'}
              {currentExpression === 'smirk' && '😏'}
              {currentExpression === 'worried' && '😰'}
              {currentExpression === 'tired' && '😴'}
            </div>
          )}
        </div>
        <div
          className="cutin"
          style={{
            position: 'absolute',
            left: '6%',
            top: '6%',
            width: '88%',
            height: '62%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            opacity: cutinVisible && cutinSrc ? 1 : 0,
            transform: cutinVisible && cutinSrc ? 'none' : 'translateY(-8px)',
            transition: 'opacity 0.3s, transform 0.35s',
            zIndex: 12,
          }}
        >
          {cutinSrc && (
            <div
              className="card"
              style={{
                width: '72%',
                height: '86%',
                borderRadius: 12,
                background: 'var(--px-bg-subtle)',
                boxShadow: '0 30px 60px rgba(0,0,0,0.5)',
                backgroundImage: `url(${cutinSrc})`,
                backgroundSize: 'contain',
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'center',
              }}
            />
          )}
        </div>
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 14,
            zIndex: 15,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              padding: '3px 8px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              background:
                sceneMode === 'live' && !backdropSrc
                  ? 'rgba(6, 78, 59, 0.84)'
                  : 'rgba(12, 42, 74, 0.84)',
              border:
                sceneMode === 'live' && !backdropSrc
                  ? '1px solid rgba(52, 211, 153, 0.75)'
                  : '1px solid rgba(56, 189, 248, 0.75)',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            {sceneMode === 'live' && !backdropSrc ? (
              <>
                <Clapperboard size={11} aria-hidden="true" /> Live In-Scene
              </>
            ) : (
              <>
                <ImageIcon size={11} aria-hidden="true" /> Background Cutscene
              </>
            )}
          </span>
          <span
            title="Editor stage runs on the canonical PxcPlayer in 2D preview mode. Run Playtest (Ctrl+T) for full 3D WebGL shaders, fog, bloom, focal shift, and particle lighting."
            style={{
              padding: '3px 8px',
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 500,
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              color: '#cbd5e1',
            }}
          >
            2D Stage Preview · Run Playtest for 3D WebGL
          </span>
          {zoneBanner && (
            <span
              style={{
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: 11,
                background: 'rgba(168, 85, 247, 0.35)',
                border: '1px solid rgba(192, 132, 252, 0.7)',
                color: '#f8fafc',
              }}
            >
              {zoneBanner}
            </span>
          )}
        </div>
        {pendingChoice && (
          <div
            data-player-control="true"
            style={{
              position: 'absolute',
              left: '50%',
              top: '44%',
              transform: 'translate(-50%, -50%)',
              zIndex: 25,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              minWidth: 260,
              padding: 12,
              borderRadius: 10,
              background: 'rgba(9, 14, 26, 0.94)',
              border: '1px solid rgba(56, 189, 248, 0.7)',
              boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
            }}
          >
            {pendingChoice.options.map((opt, oIdx) => (
              <button
                key={oIdx}
                type="button"
                data-player-control="true"
                onClick={() => pendingChoice.onSelect(oIdx)}
                style={{
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  background: 'rgba(30, 41, 59, 0.9)',
                  color: '#f8fafc',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                ▸ {typeof opt === 'string' ? opt : opt.text}
              </button>
            ))}
          </div>
        )}
        <div
          className="dialogueBox"
          style={{
            position: 'absolute',
            left: portraitVisible && portraitSrc ? 'clamp(84px, 28%, 180px)' : 16,
            right: 16,
            bottom: 62,
            padding: '12px 14px',
            background: 'linear-gradient(180deg, rgba(10,16,30,0.94), rgba(15,23,42,0.97))',
            border: '1px solid rgba(148, 163, 184, 0.32)',
            borderRadius: 12,
            boxShadow: '0 8px 24px rgba(0,0,0,0.42)',
            color: '#f8fafc',
            boxSizing: 'border-box',
            zIndex: 15,
          }}
        >
          <div style={{ fontWeight: 700, color: '#7dd3fc', marginBottom: 6, fontSize: 13 }}>
            {speaker}
          </div>
          <div
            style={{
              whiteSpace: 'pre-wrap',
              lineHeight: 1.4,
              fontSize: 15,
              minHeight: 44,
              color: '#f8fafc',
            }}
          >
            {dialogueText}
          </div>
        </div>
        <div
          className="stageControls"
          data-player-control="true"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 10,
            minHeight: 38,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '6px 10px',
            borderRadius: 8,
            background: 'rgba(10, 16, 30, 0.92)',
            border: '1px solid rgba(148, 163, 184, 0.28)',
            color: '#f8fafc',
            '--color-text-primary': '#f8fafc',
            '--color-text-secondary': '#cbd5e1',
            '--color-bg-hover': 'rgba(148, 163, 184, 0.22)',
            boxSizing: 'border-box',
            zIndex: 20,
          }}
        >
          {events.length > 0 ? (
            <label
              data-player-control="true"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 11,
                color: '#cbd5e1',
                flex: 1,
                maxWidth: 320,
              }}
            >
              <span>Scrub</span>
              <input
                type="range"
                data-player-control="true"
                aria-label="Scrub cutscene timeline"
                min={0}
                max={Math.max(0, events.length - 1)}
                value={Math.max(0, scrubIndex)}
                onChange={e => scrubToEvent(Number(e.target.value))}
                style={{
                  flex: 1,
                  accentColor: '#38bdf8',
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  margin: 0,
                  height: 16,
                  boxShadow: 'none',
                }}
              />
              <span style={{ color: '#f8fafc', fontVariantNumeric: 'tabular-nums' }}>
                {scrubIndex >= 0 ? scrubIndex + 1 : 0}/{events.length}
              </span>
            </label>
          ) : (
            <span />
          )}
          <div data-player-control="true" className="ps-row-gap-sm">
            <Button
              variant="ghost"
              size="small"
              data-player-control="true"
              style={{
                background: playing ? 'rgba(56, 189, 248, 0.16)' : '#0284c7',
                color: '#ffffff',
                border: '1px solid rgba(125, 211, 252, 0.55)',
              }}
              onClick={() => internalPlay()}
              disabled={playing}
            >
              Play
            </Button>
            <Button
              variant="ghost"
              size="small"
              data-player-control="true"
              style={{
                background: 'rgba(30, 41, 59, 0.85)',
                color: '#f8fafc',
                border: '1px solid rgba(148, 163, 184, 0.35)',
              }}
              onClick={() => internalStop()}
              disabled={!playing}
            >
              Stop
            </Button>
            <Button
              variant="ghost"
              size="small"
              data-player-control="true"
              style={{
                background: 'rgba(30, 41, 59, 0.85)',
                color: '#f8fafc',
                border: '1px solid rgba(148, 163, 184, 0.35)',
              }}
              onClick={() => internalSkip()}
            >
              Skip
            </Button>
          </div>
        </div>
      </div>
    );
  }
);

CutscenePlayer.displayName = 'CutscenePlayer';

CutscenePlayer.propTypes = {
  scriptText: PropTypes.string,
  documentPath: PropTypes.string,
  speed: PropTypes.oneOfType([PropTypes.number, PropTypes.func]),
  autoAdvance: PropTypes.bool,
  onPlayStart: PropTypes.func,
  onPlayStop: PropTypes.func,
  assetLoader: PropTypes.func,
  onExportProgress: PropTypes.func,
  liveMapData: PropTypes.object,
  liveMapName: PropTypes.string,
  stageDimensions: PropTypes.shape({ width: PropTypes.number, height: PropTypes.number }),
  documentAssetRevision: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
};

export default CutscenePlayer;
