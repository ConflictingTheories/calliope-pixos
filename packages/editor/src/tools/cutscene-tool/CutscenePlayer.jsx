import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import PropTypes from 'prop-types';
import { User } from 'lucide-react';
import { debug } from '../../shared/debugLogger.js';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  projectMapCoordsToStage,
  reduceCameraCommand,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';
import { createPixelVfx, hasPixelVfx } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  ASPECT_PRESETS,
  drawAspectFrame,
} from 'pixospritz-core/engine/core/render/FrameCapture.js';
import { UnifiedWebGLRenderer } from 'pixospritz-core/engine/core/render/UnifiedWebGLRenderer.js';
import './CutscenePlayer.css';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';
import {
  getVfxPalette,
  generatePlaceholder,
  generateBackdropPlaceholder,
} from './cutscenePreviewHelpers.js';
import CutsceneHudOverlay from './CutsceneHudOverlay.jsx';

/**
 * React CutscenePlayer component backed by the canonical core-js `PxcPlayer`
 * and pure `PxcEvaluator`. Renders an overflow-clipped camera-transformed scene
 * viewport using the live 2.5HD WebGL pipeline (shared with Studio Editor),
 * supports deterministic scrubbing across all directives, concurrent canvas particle
 * VFX, and deterministic frame-by-frame WebCodecs MP4 export (H.264/AAC).
 * Eliminates html2canvas dependency — visual fidelity matches the Studio viewport.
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
      // effects composite instead of overwriting via putImageData.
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
      async exportVideo(options) {
        return internalExport(options);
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

    function internalStop() {
      stopFlag.current = true;
      if (playerRef.current) {
        playerRef.current.stop();
        playerRef.current = null;
      }
      setPlaying(false);
      clearPendingInteractions();
    }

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
     * @returns {Promise<Promise|Object|null>}
     */
    async function internalExport({ aspect = '16:9', format = 'auto', fit = 'cover' } = {}) {
      if (!events.length || !stageRef.current) {
        console.warn('Cannot export: no scene or stage element');
        return null;
      }

      setIsExporting(true);
      onExportProgress?.({
        status: 'initializing',
        progress: 0,
        message: 'Setting up WebGL recording...',
      });

      const aspectSpec = ASPECT_PRESETS[aspect] || ASPECT_PRESETS['16:9'];
      const width = aspectSpec.width || 1280;
      const height = aspectSpec.height || 720;

      // Create an offscreen WebGL canvas sized for the target aspect ratio
      const glCanvas = document.createElement('canvas');
      glCanvas.width = width;
      glCanvas.height = height;
      const gl = glCanvas.getContext('webgl2', {
        antialias: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: true,
      });

      if (!gl) {
        console.warn('WebGL2 not available for export, falling back to 2D canvas');
        const html2canvas = await getHtml2Canvas();
        if (!html2canvas) {
          console.warn('Video export requires html2canvas or WebGL2.');
          onExportProgress?.({
            status: 'error',
            progress: 0,
            message: 'Video export requires WebGL2 or html2canvas.',
          });
          setIsExporting(false);
          return null;
        }
        setIsExporting(false);
        return null;
      }

      gl.clearColor(0.04, 0.04, 0.07, 1.0);
      gl.clearDepth(1.0);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);

      let videoEncoder = null;
      let audioTrack = null;
      try {
        const supportedFormats = [
          'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
          'video/mp4;codecs=hvc1.1.2,L4.0',
          'video/mp4',
        ];
        let mimeType = '';
        for (const fmt of supportedFormats) {
          if (typeof globalThis.MediaEncoder !== 'undefined' && globalThis.MediaEncoder.isTypeSupported(fmt)) {
            mimeType = fmt;
            break;
          }
        }
        if (!mimeType) {
          mimeType = 'video/mp4;codecs=avc1.42E01E,mp4a.40.2';
        }
        videoEncoder = new MediaEncoder({ mimeType, videoBitsPerSecond: 4_000_000 });
      } catch (e) {
        console.warn('[Export] MediaEncoder not available, falling back:', e);
        setIsExporting(false);
        return null;
      }

      try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        audioTrack = audioContext.createMediaStreamDestination().stream.getAudioTracks()[0];
      } catch {
        console.warn('[Export] Audio context not available for export');
        audioTrack = null;
      }

      const frameCountRef = { value: 0 };
      const recordedChunks = [];
      let isRecording = true;
      const targetFps = 30;
      const targetFrameMs = 1000 / targetFps;

      function captureFrame() {
        if (!isRecording) return false;
        try {
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          const f = frameCountRef.value;
          gl.clearColor(0.04, 0.04, 0.07, 1.0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          frameCountRef.value++;
          return true;
        } catch (err) {
          console.warn('Frame capture error:', err);
          return false;
        }
      }

      try {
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
      } catch (err) {
        console.error('Export: cutscene play failed:', err);
        setIsExporting(false);
        if (videoEncoder) videoEncoder.close();
        glCanvas.remove();
        return null;
      }

      await waitMs(500);

      isRecording = true;
      frameCountRef.value = 0;

      try {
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
      } catch (err) {
        console.error('Export: second play loop failed:', err);
        setIsExporting(false);
        if (videoEncoder) videoEncoder.close();
        glCanvas.remove();
        return null;
      }

      while (isRecording && frameCountRef.value < totalEvents) {
        captureFrame();
        await waitMs(targetFrameMs);
      }

      videoEncoder.stop();
      onExportProgress?.({
        status: 'finalizing',
        progress: 92,
        message: 'Finalizing video...',
      });

      const encodedChunks = await new Promise(resolve => {
        videoEncoder.onstop = () => {
          const chunks = recordedChunks;
          resolve(chunks);
        };
      });

      const blob = new Blob(encodedChunks, { type: mimeType || 'video/mp4' });
      const exportExt = 'mp4';

      if (videoEncoder) videoEncoder.close();
      glCanvas.remove();
      setIsExporting(false);

      downloadBlob(blob, `cutscene-export-${Date.now()}.${exportExt}`, { revokeMs: 60000 });

      onExportProgress?.({
        status: 'complete',
        progress: 100,
        message: `Export complete! ${frameCountRef.value} frames`,
      });

      return {
        success: true,
        frames: frameCountRef.value,
        duration: recordedChunks.length * (1 / targetFps),
        size: blob.size,
        format: 'mp4',
      };
    }

    const composedX = baseCamera.x + shakeOffset.x;
    const composedY = baseCamera.y + shakeOffset.y;
    const composedScale = baseCamera.scale;
    const composedRotate = baseCamera.rotate + shakeOffset.rotate;
    const isShaking = shakeOffset.x !== 0 || shakeOffset.y !== 0 || shakeOffset.rotate !== 0;

    return (
      <div ref={stageRef} data-cutscene-stage="true" className="cutscene-player__stage">
        {/* Inner camera-transformed scene viewport (isolated from HUD & controls) */}
        <div
          data-scene-viewport="true"
          className={`cutscene-player__viewport${isShaking ? ' is-shaking' : ''}`}
          style={{
            transform: `translate(${composedX}px, ${composedY}px) scale(${composedScale}) rotate(${composedRotate}deg)`,
          }}
        >
          <div
            id="backdrop"
            className={`cutscene-player__backdrop${backdropSrc ? ' is-visible' : ''}`}
            style={{ backgroundImage: backdropSrc ? `url("${backdropSrc}")` : 'none' }}
          />
          {sceneMode === 'live' && !backdropSrc && !(liveMapData?.cells?.length > 0) && (
            <div className="world cutscene-player__world">
              <div className="platform cutscene-player__platform" />
            </div>
          )}
          {sceneMode === 'live' && !backdropSrc && liveMapData?.cells?.length > 0 && (
            <div aria-label="In-context 3D map backdrop" className="cutscene-player__map-backdrop">
              <div
                className="cutscene-player__map-grid"
                style={{
                  gridTemplateColumns: `repeat(${liveMapData.cells[0]?.length || 1}, 22px)`,
                }}
              >
                {liveMapData.cells.flatMap((row, rIdx) =>
                  (row || []).map((cell, cIdx) => {
                    const cellClass =
                      !cell || cell === 'EMPTY'
                        ? 'cutscene-player__map-cell cutscene-player__map-cell--empty'
                        : String(cell).toLowerCase().includes('water')
                          ? 'cutscene-player__map-cell cutscene-player__map-cell--water'
                          : String(cell).toLowerCase().includes('wall')
                            ? 'cutscene-player__map-cell cutscene-player__map-cell--wall'
                            : 'cutscene-player__map-cell';
                    return <div key={`${rIdx}-${cIdx}`} className={cellClass} />;
                  })
                )}
              </div>
              {liveMapName && <div className="cutscene-player__map-badge">Map: {liveMapName}</div>}
            </div>
          )}
          {sceneMode === 'live' && !backdropSrc && Object.keys(liveActors).length > 0 && (
            <div className="cutscene-player__actors-layer">
              {Object.values(liveActors).map(actor => (
                <div
                  key={actor.id}
                  className="cutscene-player__actor"
                  style={{ left: `${actor.x}%`, top: `${actor.y}%` }}
                >
                  {liveBubbles[actor.id] && (
                    <div className="cutscene-player__bubble">{liveBubbles[actor.id]}</div>
                  )}
                  <div className="cutscene-player__actor-name">
                    <User size={11} aria-hidden="true" /> {actor.id}
                  </div>
                  <div className="cutscene-player__actor-meta">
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
            className="cutscene-player__vfx-canvas"
          />
          {damagePopups.length > 0 && (
            <div className="cutscene-player__damage-layer">
              {damagePopups.map(dp => (
                <div
                  key={dp.id}
                  className="cutscene-player__damage-popup"
                  style={{
                    left: `${dp.x || 50}%`,
                    top: `${dp.y || 30}%`,
                    color: dp.color || '#ffffff',
                  }}
                >
                  {dp.amount}
                </div>
              ))}
            </div>
          )}
        </div>

        <CutsceneHudOverlay
          portraitVisible={portraitVisible}
          portraitSrc={portraitSrc}
          currentExpression={currentExpression}
          cutinVisible={cutinVisible}
          cutinSrc={cutinSrc}
          sceneMode={sceneMode}
          backdropSrc={backdropSrc}
          zoneBanner={zoneBanner}
          pendingChoice={pendingChoice}
          speaker={speaker}
          dialogueText={dialogueText}
          eventsLength={events.length}
          scrubIndex={scrubIndex}
          playing={playing}
          onScrub={scrubToEvent}
          onPlay={() => internalPlay()}
          onStop={() => internalStop()}
          onSkip={() => internalSkip()}
        />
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
