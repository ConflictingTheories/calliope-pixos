import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import PropTypes from 'prop-types';
import { debug } from '../shared/debug-logger.js';
import { Button } from '../ui';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';

// Dynamically import html2canvas for DOM-to-canvas capture
let html2canvasModule = null;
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

function resolveThemeColor(varName, fallback = '#f1f5f9') {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      const val = getComputedStyle(document.documentElement).getPropertyValue(varName)?.trim();
      if (val) return val;
    }
  } catch {
    // Ignore non-DOM environments
  }
  return fallback;
}

function generatePlaceholder(name, color = '#112430') {
  const displayName = String(name || 'SPRITE').toUpperCase();
  const textColor = resolveThemeColor('--color-text-primary', '#f1f5f9');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" font-size="72" fill="${textColor}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function generateBackdropPlaceholder(name) {
  const displayName = String(name || 'BACKDROP').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#08202a"/><text x="50%" y="80%" font-size="64" fill="#aee6ff" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/**
 * React CutscenePlayer component backed by the canonical core-js `PxcPlayer`.
 * Renders a lightweight 2D preview stage (backdrops, portraits, cutins, dialogue,
 * live-mode actors, bubbles, choices, camera transforms, VFX overlays, and WebM export)
 * while delegating all `.pxc` parsing, control flow, branching, typewriter, audio,
 * and transitions to `PxcPlayer`.
 */
const CutscenePlayer = forwardRef(
  (
    {
      scriptText,
      speed = 60,
      autoAdvance = false,
      onPlayStart,
      onPlayStop,
      assetLoader,
      onExportProgress,
      liveMapData = null,
      liveMapName = null,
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
    const [cameraTransform, setCameraTransform] = useState({ x: 0, y: 0, scale: 1, rotate: 0 });
    const [activeVFX, setActiveVFX] = useState(null);
    const [damagePopups, setDamagePopups] = useState([]);

    const playerRef = useRef(null);
    const stopFlag = useRef(false);
    const resourceCache = useRef({});
    const stageRef = useRef(null);
    const exportContextRef = useRef(null);
    const waitInputCleanupRef = useRef(null);
    const pendingTimersRef = useRef(new Set());
    const shakeIntervalRef = useRef(null);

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
      for (const timerId of pendingTimersRef.current) {
        clearTimeout(timerId);
      }
      pendingTimersRef.current.clear();
    };

    useEffect(() => {
      return () => {
        stopFlag.current = true;
        playerRef.current?.stop();
        playerRef.current = null;
        clearPendingInteractions();
        if (exportContextRef.current?.stopRecording) {
          exportContextRef.current.stopRecording();
        }
        if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
          exportContextRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      if (scriptText !== undefined && scriptText !== null) {
        const parsed = parsePxcScript(scriptText || '');
        setEvents(parsed);
        if (scrubIndex >= 0 && parsed.length > 0) {
          const clamped = Math.min(scrubIndex, parsed.length - 1);
          const ev = parsed[clamped];
          if (ev && (ev.type === 'dialogue' || ev.type === 'text')) {
            setSpeaker(ev.actor || ev.args?.speaker || '—');
            setDialogueText(ev.text || ev.raw || '');
          }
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
      setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 });
      setActiveVFX(null);
      setDamagePopups([]);
    }

    /** Scrub deterministically to any event index so designers can inspect @mode live positions & dialogue */
    function scrubToEvent(targetIdx) {
      if (!events.length) return;
      internalStop();
      const clamped = Math.max(0, Math.min(events.length - 1, targetIdx));
      setScrubIndex(clamped);
      let mode = 'backdrop';
      const actors = {};
      const bubbles = {};
      let nextSpeaker = '—';
      let nextText = '';

      for (let i = 0; i <= clamped; i++) {
        const ev = events[i];
        if (!ev) continue;
        if (ev.type === 'mode') {
          mode = ev.mode || 'backdrop';
        } else if (ev.type === 'live3d') {
          mode = ev.enabled ? 'live' : 'backdrop';
        } else if (ev.type === 'sprite') {
          mode = 'live';
          const id = ev.targetId || 'actor';
          const cur = actors[id] || { id, x: 50, y: 55, facing: 'S', anim: 'idle' };
          const { subcmd, params = [] } = ev;
          const next = { ...cur };
          if (
            (subcmd === 'walk' || subcmd === 'move' || subcmd === 'teleport') &&
            params.length >= 2
          ) {
            next.x = Math.max(12, Math.min(88, 12 + (Number(params[0]) % 20) * 3.8));
            next.y = Math.max(22, Math.min(72, 22 + (Number(params[1]) % 16) * 3.1));
            next.anim = subcmd === 'walk' ? 'walk' : 'idle';
          } else if (subcmd === 'face' && params[0]) {
            next.facing = params[0];
          } else if ((subcmd === 'animate' || subcmd === 'anim') && params[0]) {
            next.anim = params[0];
          }
          actors[id] = next;
        } else if (ev.type === 'bubble') {
          mode = 'live';
          bubbles[ev.spriteId] = ev.text || '';
        } else if (ev.type === 'dialogue') {
          nextSpeaker = ev.actor || '—';
          nextText = ev.text || '';
        } else if (ev.type === 'text') {
          nextSpeaker = ev.args?.speaker || ev.args?.actor || '—';
          nextText = ev.raw || '';
        }
      }

      setSceneMode(mode);
      if (mode === 'live') setBackdropSrc(null);
      setLiveActors(actors);
      setLiveBubbles(bubbles);
      setSpeaker(nextSpeaker);
      setDialogueText(nextText);
    }

    // Resolve an asset URL through the editor ZIP assetLoader with sprite JSON & placeholder fallback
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
     * Apply camera commands as visual CSS transforms on the 2D preview stage.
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
            setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 });
            return;
          }
          const dx = (Math.random() - 0.5) * intensity;
          const dy = (Math.random() - 0.5) * intensity;
          setCameraTransform({ x: dx, y: dy, scale: 1, rotate: 0 });
        }, 25);
        scheduleTimer(() => {
          if (shakeIntervalRef.current) {
            clearInterval(shakeIntervalRef.current);
            shakeIntervalRef.current = null;
          }
          setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 });
        }, durationMs);
        return;
      }
      if (cmd === 'zoom') {
        const dist = Number(params[0] ?? args.distance ?? 10);
        const scale = Math.max(0.5, Math.min(2, 10 / Math.max(1, dist)));
        setCameraTransform({ x: 0, y: 0, scale, rotate: 0 });
        return;
      }
      if (cmd === 'pan') {
        const deg = Number(params[0] ?? args.yaw ?? 90);
        setCameraTransform({ x: deg * 2, y: 0, scale: 1, rotate: 0 });
        return;
      }
      if (cmd === 'pop' || cmd === 'reset') {
        setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 });
        return;
      }
      if (cmd === 'target') {
        const raw = args.target ?? params[0] ?? '';
        const coords = String(raw)
          .replace(/[()[\]]/g, '')
          .split(',')
          .map(Number);
        if (coords.length >= 2 && coords.every(n => Number.isFinite(n))) {
          setCameraTransform({ x: coords[0] * 4, y: -coords[1] * 4, scale: 1, rotate: 0 });
        }
        return;
      }
      if (cmd === 'focus') {
        setZoneBanner('🎯 Camera focus');
        scheduleTimer(() => setZoneBanner(null), durationMs);
        return;
      }
      if (cmd === 'bind' || cmd === 'follow') {
        setSceneMode('live');
      }
    }

    /**
     * Builds the React 2D stage adapter callbacks for the canonical `PxcPlayer`.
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
          const name = String(resolved.requestedEffect || resolved.effect || resolved.type || 'fade').toLowerCase();
          const duration = resolved.durationMs || 300;
          if (name === 'fadeoutbackdrop' || name === 'fade' || name === 'fade-out' || name === 'fade_out') {
            setBackdropSrc(null);
            await waitMs(duration);
          } else if (name === 'wipe') {
            setCutinVisible(false);
            setPortraitVisible(false);
            await waitMs(duration);
          } else {
            setZoneBanner(`✨ Transition: ${resolved.type || resolved.effect || name}`);
            await waitMs(duration);
            setZoneBanner(null);
          }
        },
        onEvent: async ev => {
          processedEvents += 1;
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
                  next.x = Math.max(12, Math.min(88, 12 + (Number(params[0]) % 20) * 3.8));
                  next.y = Math.max(22, Math.min(72, 22 + (Number(params[1]) % 16) * 3.1));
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
              setActiveVFX({ preset: ev.preset || 'spark', x: ev.x, y: ev.y, z: ev.z });
              scheduleTimer(() => setActiveVFX(null), 600);
              break;
            case 'damage': {
              const amount = ev.amount ?? 0;
              const kind = ev.kind || 'damage';
              const color = kind === 'crit' ? '#fbbf24' : '#ffffff';
              const popup = { x: ev.x ?? 50, y: ev.y ?? 30, amount, kind, color };
              setDamagePopups(prev => [...prev, popup]);
              scheduleTimer(() => setDamagePopups(prev => prev.slice(0, -1)), 1000);
              break;
            }
            case 'set':
              setZoneBanner(`🏷️ ${ev.key} = ${ev.value}`);
              scheduleTimer(() => setZoneBanner(null), 280);
              break;
            case 'hook':
              if (ev.action === 'runScript') {
                setZoneBanner(`▶️ runScript ${ev.args?.name || ev.args?.script || ''}`.trim());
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
              setZoneBanner(`✨ @${ev.type} ${label}`.trim());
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

    async function internalPlay({ forExport = false, onStepProgress = null } = {}) {
      if (!scriptText && !events.length) return;
      internalStop();
      if (!forExport && onPlayStart) onPlayStart();
      stopFlag.current = false;
      setPlaying(true);
      const initialMode = events.find(e => e.type === 'mode')?.mode || 'backdrop';
      resetDisplay(initialMode);

      const player = new PxcPlayer(null, buildStageCallbacks({ forExport, onStepProgress }));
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
        if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
        }
      }
    }

    return (
      <div
        ref={stageRef}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: 'var(--color-bg-primary)',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 16px 50px rgba(0,0,0,0.6)',
          transform: `translate(${cameraTransform.x}px, ${cameraTransform.y}px) scale(${cameraTransform.scale}) rotate(${cameraTransform.rotate}deg)`,
          transition: 'transform 0.25s ease-out',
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
              width: '60%',
              height: 200,
              background: 'var(--color-bg-secondary)',
              opacity: 0.65,
              borderRadius: 6,
              marginBottom: 70,
            }}
          />
        </div>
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
            background: 'var(--color-bg-primary)',
            boxShadow: '0 8px 24px rgba(0,0,0,.6)',
            transition: 'transform 0.25s, opacity 0.25s, z-index 0.1s',
            opacity: portraitVisible ? 1 : 0,
            transform: portraitVisible ? 'none' : 'translateY(10px)',
            zIndex: portraitVisible ? 10 : -1,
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
                background: 'rgba(255,255,255,0.02)',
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
                  ? 'rgba(16, 185, 129, 0.22)'
                  : 'rgba(56, 189, 248, 0.22)',
              border:
                sceneMode === 'live' && !backdropSrc
                  ? '1px solid rgba(52, 211, 153, 0.65)'
                  : '1px solid rgba(56, 189, 248, 0.65)',
              color: '#f8fafc',
            }}
          >
            {sceneMode === 'live' && !backdropSrc ? '🎬 Live In-Scene' : '🖼️ Background Cutscene'}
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
                      border: '1px solid rgba(255,255,255,0.06)',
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
                <div>☃ {actor.id}</div>
                <div style={{ fontSize: 10, opacity: 0.75 }}>
                  {actor.facing} · {actor.anim}
                </div>
              </div>
            ))}
          </div>
        )}
        {activeVFX && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              zIndex: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              animation: 'vfxPulse 0.6s ease-in-out infinite',
            }}
          >
            <div
              style={{
                width: 120,
                height: 120,
                border: '3px solid #fbbf24',
                borderRadius: '50%',
                boxShadow: '0 0 40px #fbbf24',
                opacity: 0.9,
              }}
            />
            <div
              style={{
                position: 'absolute',
                fontSize: 10,
                fontWeight: 700,
                color: '#fbbf24',
                textShadow: '0 0 8px rgba(0,0,0,0.8)',
                whiteSpace: 'nowrap',
              }}
            >
              ✨ {activeVFX.preset || activeVFX.type || 'VFX'}
            </div>
          </div>
        )}
        {damagePopups.length > 0 && (
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 25 }}>
            {damagePopups.map((dp, i) => (
              <div
                key={i}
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
            <style>
              {`
                @keyframes damageFloat {
                  0% { transform: translate(-50%, -50%) translateY(0); opacity: 1; }
                  100% { transform: translate(-50%, -50%) translateY(-40px); opacity: 0; }
                }
                @keyframes vfxPulse {
                  0%, 100% { transform: scale(1); opacity: 0.8; }
                  50% { transform: scale(1.15); opacity: 1; }
                }
              `}
            </style>
          </div>
        )}
        {pendingChoice && (
          <div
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
            bottom: 52,
            padding: '12px 14px',
            background: 'linear-gradient(180deg, rgba(2,6,11,0.95), rgba(3,7,13,0.95))',
            borderRadius: 12,
            boxShadow: '0 12px 30px rgba(0,0,0,0.5)',
            color: 'var(--color-text-primary)',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: 6 }}>
            {speaker}
          </div>
          <div
            style={{
              whiteSpace: 'pre-wrap',
              lineHeight: 1.38,
              fontSize: 16,
              minHeight: 46,
            }}
          >
            {dialogueText}
          </div>
        </div>
        <div
          className="stageControls"
          style={{
            position: 'absolute',
            left: 18,
            right: 18,
            bottom: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            zIndex: 20,
          }}
        >
          {events.length > 0 ? (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 11,
                color: 'var(--color-text-secondary, #94a3b8)',
                flex: 1,
                maxWidth: 320,
              }}
            >
              <span>Scrub</span>
              <input
                type="range"
                aria-label="Scrub cutscene timeline"
                min={0}
                max={Math.max(0, events.length - 1)}
                value={Math.max(0, scrubIndex)}
                onChange={e => scrubToEvent(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <span>
                {scrubIndex >= 0 ? scrubIndex + 1 : 0}/{events.length}
              </span>
            </label>
          ) : (
            <span />
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <Button appearance="ghost" size="sm" onClick={() => internalPlay()} disabled={playing}>
              Play
            </Button>
            <Button appearance="ghost" size="sm" onClick={() => internalStop()} disabled={!playing}>
              Stop
            </Button>
            <Button appearance="ghost" size="sm" onClick={() => internalSkip()}>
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
  speed: PropTypes.oneOfType([PropTypes.number, PropTypes.func]),
  autoAdvance: PropTypes.bool,
  onPlayStart: PropTypes.func,
  onPlayStop: PropTypes.func,
  assetLoader: PropTypes.func,
  onExportProgress: PropTypes.func,
  liveMapData: PropTypes.object,
  liveMapName: PropTypes.string,
};

export default CutscenePlayer;
