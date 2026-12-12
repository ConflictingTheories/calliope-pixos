import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import PropTypes from 'prop-types';
import { debug } from '../shared/debug-logger.js';
import { Button } from '../ui';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';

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

/**
 * React CutscenePlayer component closely modeled on demos/cutscene-editor.html.
 * Plays SpritzCut DSL script with backdrop, portraits, cutins, dialogue box, and controls.
 * Supports Play, Stop, and Skip imperative commands via forwarded ref.
 * Props:
 *  - scriptText: string SpritzCut DSL script
 *  - speed: number ms per character (default 60)
 *  - autoAdvance: boolean (default false)
 *  - onPlayStart: function callback when play starts
 *  - onPlayStop: function callback when play ends or stops
 *  - assetLoader: function(path) => Promise<url> for loading assets from ZIP
 */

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

// Generate placeholder images as data URLs matching demo style
function generatePlaceholder(name, color = '#112430') {
  const displayName = name.toUpperCase();
  const textColor = resolveThemeColor('--color-text-primary', '#f1f5f9');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" font-size="72" fill="${textColor}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function generateBackdropPlaceholder(name) {
  const displayName = name.toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#08202a"/><text x="50%" y="80%" font-size="64" fill="#aee6ff" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

/**
 * Adapt canonical core-js PxcParser events into the CutscenePlayer stage model (ED-02).
 * Keeps editor preview 100% aligned with pixospritz-core PxcPlayer syntax.
 */
function parseScript(text) {
  const coreEvents = parsePxcScript(text || '');
  const scene = { meta: {}, chars: {}, resources: [], events: [] };

  const adaptEvent = ev => {
    if (!ev) return;
    switch (ev.type) {
      case 'char':
        scene.chars[ev.name] = {
          ...(ev.options || {}),
          sprite: ev.sprite || ev.options?.sprite,
          portrait: ev.portrait || ev.options?.portrait,
        };
        if (ev.sprite) scene.resources.push(ev.sprite);
        if (ev.portrait) scene.resources.push(ev.portrait);
        return;
      case 'backdrop':
        if (ev.url) scene.resources.push(ev.url);
        scene.events.push({
          type: 'backdrop',
          payload: { file: ev.url || '', options: ev.options || {} },
          blocking: Boolean(ev.options?.blocking),
        });
        return;
      case 'dialogue':
        scene.events.push({
          type: ev.isCutin ? 'cutin' : 'dialogue',
          actor: ev.actor,
          payload: { text: ev.text || '', meta: ev.meta || {} },
          blocking: true,
        });
        return;
      case 'action':
        scene.events.push({
          type: 'action',
          actor: ev.actor,
          payload: { verb: ev.verb, args: ev.args || {} },
          blocking: Boolean(ev.args?.blocking),
        });
        return;
      case 'hook':
        if (ev.args?.name) scene.resources.push(ev.args.name);
        scene.events.push({
          type: 'hook',
          payload: { hook: ev.action, args: ev.args || {} },
          blocking: Boolean(ev.args?.blocking),
        });
        return;
      case 'transition':
        scene.events.push({
          type: 'transition',
          payload: { name: ev.effect || 'fade', params: ev.options || {} },
          blocking: !(ev.options && ev.options.nonblocking),
        });
        return;
      case 'mode':
        scene.meta.mode = ev.mode;
        scene.events.push({ type: 'mode', payload: { mode: ev.mode }, blocking: false });
        return;
      case 'live3d':
        if (ev.enabled) scene.meta.mode = 'live';
        scene.events.push({
          type: 'mode',
          payload: { mode: ev.enabled ? 'live' : 'backdrop' },
          blocking: false,
        });
        return;
      case 'label':
        scene.events.push({ type: 'label', payload: { name: ev.name }, blocking: false });
        return;
      case 'goto':
        scene.events.push({ type: 'goto', payload: { target: ev.target }, blocking: false });
        return;
      case 'choice':
        scene.events.push({
          type: 'choice',
          payload: { options: ev.options || [] },
          blocking: true,
        });
        return;
      case 'sprite':
        scene.events.push({
          type: 'sprite',
          actor: ev.targetId || '',
          payload: { subcmd: ev.subcmd || '', params: ev.params || [], args: ev.args || {} },
          blocking: true,
        });
        return;
      case 'zone':
        scene.events.push({
          type: 'zone',
          payload: { zoneId: ev.zoneId || '', options: ev.options || {} },
          blocking: true,
        });
        return;
      case 'bubble':
        scene.events.push({
          type: 'bubble',
          actor: ev.spriteId || '',
          payload: { text: ev.text || '', duration: ev.duration || 2200 },
          blocking: false,
        });
        return;
      case 'wait':
        scene.events.push({
          type: 'wait',
          payload: { ms: Number(ev.duration) || 200 },
          blocking: true,
        });
        return;
      case 'waitInput':
        scene.events.push({ type: 'waitInput', payload: {}, blocking: true });
        return;
      case 'end':
        scene.events.push({ type: 'end', payload: {}, blocking: false });
        return;
      case 'parallel':
        scene.events.push({
          type: 'parallel',
          payload: { events: (ev.events || []).map(sub => ({ ...sub })) },
          blocking: true,
        });
        return;
      case 'text':
        scene.events.push({
          type: 'dialogue',
          actor: ev.args?.speaker || ev.args?.actor || '',
          payload: { text: ev.raw || '', meta: ev.args || {} },
          blocking: true,
        });
        return;
      case 'audio':
      case 'music':
      case 'sfx':
        scene.events.push({
          type: 'audio',
          payload: {
            subcmd: ev.subcmd || 'play',
            target: ev.target || '',
            args: { ...(ev.args || {}), subcmd: ev.subcmd || 'play', target: ev.target || '' },
          },
          blocking: false,
        });
        return;
      case 'set':
        scene.events.push({
          type: 'set',
          payload: {
            key: ev.key || '',
            value: ev.value !== undefined ? ev.value : '',
            args: { key: ev.key || '', value: ev.value !== undefined ? ev.value : '' },
          },
          blocking: false,
        });
        return;
      case 'timescale':
        scene.events.push({
          type: 'timescale',
          payload: {
            scale: Number(ev.scale ?? 1),
            durationMs: Number(ev.durationMs ?? 0),
            args: { scale: Number(ev.scale ?? 1), durationMs: Number(ev.durationMs ?? 0) },
          },
          blocking: false,
        });
        return;
      case 'damage':
        scene.events.push({
          type: 'damage',
          payload: {
            amount: Number(ev.amount ?? 0),
            x: Number(ev.x ?? 0),
            y: Number(ev.y ?? 0),
            kind: ev.kind || 'damage',
            args: { amount: Number(ev.amount ?? 0), x: Number(ev.x ?? 0), y: Number(ev.y ?? 0), kind: ev.kind || 'damage' },
          },
          blocking: true,
        });
        return;
      case 'vfx':
        scene.events.push({
          type: 'vfx',
          payload: {
            preset: ev.preset || 'spark',
            x: Number(ev.x ?? 0),
            y: Number(ev.y ?? 0),
            z: Number(ev.z ?? 1),
            args: { preset: ev.preset || 'spark', x: Number(ev.x ?? 0), y: Number(ev.y ?? 0), z: Number(ev.z ?? 1) },
          },
          blocking: false,
        });
        return;
      case 'camera':
        scene.events.push({
          type: 'camera',
          payload: {
            subcmd: ev.subcmd || '',
            params: ev.params || [],
            args: { subcmd: ev.subcmd || '', ...(ev.args || {}) },
          },
          blocking: false,
        });
        return;
      case 'hitstop':
        scene.events.push({
          type: 'hitstop',
          payload: {
            duration: Number(ev.duration || 140),
            args: { duration: Number(ev.duration || 140) },
          },
          blocking: true,
        });
        return;
      case 'effect':
      case 'atmosphere':
      case 'fog':
      case 'bloom':
      case 'focal':
      case 'skybox':
      case 'light':
      case 'shader':
        scene.events.push({
          type: ev.type,
          payload: {
            raw: [ev.subcmd, ev.preset, ev.target, ...(ev.params || [])].filter(Boolean).join(' '),
            args: { ...(ev.args || {}), subcmd: ev.subcmd || '' },
          },
          blocking: false,
        });
        return;
      case 'stagemode':
        scene.events.push({
          type: 'stagemode',
          payload: {
            enabled: ev.enabled !== false,
            args: { enabled: ev.enabled !== false },
          },
          blocking: false,
        });
        return;
      default:
        scene.events.push({
          type: ev.type,
          payload: {
            raw: [ev.subcmd, ev.preset, ev.target, ...(ev.params || [])].filter(Boolean).join(' '),
            args: ev.args || ev.options || {},
          },
          blocking: false,
        });
    }
  };

  for (const ev of coreEvents) adaptEvent(ev);
  return scene;
}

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
    const [scene, setScene] = useState(null);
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
    const [playbackSpeed, setPlaybackSpeed] = useState(1);
    const stopFlag = useRef(false);
    const resourceCache = useRef({});
    const stageRef = useRef(null);
    const exportContextRef = useRef(null);
    const waitInputCleanupRef = useRef(null);
    const pendingTimersRef = useRef(new Set());

    const clearPendingInteractions = () => {
      if (waitInputCleanupRef.current) {
        try {
          waitInputCleanupRef.current();
        } catch {
          /* ignore */
        }
        waitInputCleanupRef.current = null;
      }
      for (const timerId of pendingTimersRef.current) {
        clearTimeout(timerId);
      }
      pendingTimersRef.current.clear();
    };

    const stopAllAudio = () => {
      if (sfxRef.current) {
        sfxRef.current.pause();
        sfxRef.current = null;
      }
      if (bgmRef.current) {
        bgmRef.current.pause();
        bgmRef.current = null;
      }
      if (voiceRef.current) {
        voiceRef.current.pause();
        voiceRef.current = null;
      }
    };

    useEffect(() => {
      return () => {
        stopFlag.current = true;
        clearPendingInteractions();
        stopAllAudio();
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
        const parsed = parseScript(scriptText);
        setScene(parsed);
        if (scrubIndex >= 0 && parsed.events.length > 0) {
          const clamped = Math.min(scrubIndex, parsed.events.length - 1);
          const ev = parsed.events[clamped];
          if (ev && (ev.type === 'dialogue' || ev.type === 'cutin')) {
            setSpeaker(ev.actor || '—');
            setDialogueText(ev.payload?.text || '');
          }
        } else {
          resetDisplay();
        }
      }
    }, [scriptText]);

    useImperativeHandle(ref, () => ({
      play() {
        internalPlay();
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

    function resetDisplay() {
      setBackdropSrc(null);
      setPortraitSrc(null);
      setCutinSrc(null);
      setSpeaker('—');
      setDialogueText('(press Play)');
      setCutinVisible(false);
      setPortraitVisible(false);
      setCurrentExpression(null);
      setSceneMode(scene?.meta?.mode || 'backdrop');
      setLiveActors({});
      setLiveBubbles({});
      setScrubIndex(-1);
      setPendingChoice(null);
      setZoneBanner(null);
    }

    /** Scrub deterministically to any event index so designers can inspect @mode live positions & dialogue */
    function scrubToEvent(targetIdx) {
      if (!scene || !scene.events.length) return;
      internalStop();
      const clamped = Math.max(0, Math.min(scene.events.length - 1, targetIdx));
      setScrubIndex(clamped);
      let mode = scene.meta?.mode || 'backdrop';
      const actors = {};
      const bubbles = {};
      let nextSpeaker = '—';
      let nextText = '';
      for (let i = 0; i <= clamped; i++) {
        const ev = scene.events[i];
        if (ev.type === 'mode') mode = ev.payload?.mode || 'backdrop';
        else if (ev.type === 'sprite') {
          mode = 'live';
          const id = ev.actor || 'actor';
          const cur = actors[id] || { id, x: 50, y: 55, facing: 'S', anim: 'idle' };
          const { subcmd, params = [] } = ev.payload || {};
          const next = { ...cur };
          if (
            (subcmd === 'walk' || subcmd === 'move' || subcmd === 'teleport') &&
            params.length >= 2
          ) {
            next.x = Math.max(12, Math.min(88, 12 + (Number(params[0]) % 20) * 3.8));
            next.y = Math.max(22, Math.min(72, 22 + (Number(params[1]) % 16) * 3.1));
            next.anim = subcmd === 'walk' ? 'walk' : 'idle';
          } else if (subcmd === 'face' && params[0]) next.facing = params[0];
          else if (subcmd === 'animate' && params[0]) next.anim = params[0];
          actors[id] = next;
        } else if (ev.type === 'bubble') {
          mode = 'live';
          bubbles[ev.actor] = ev.payload?.text || '';
        } else if (ev.type === 'dialogue' || ev.type === 'cutin') {
          nextSpeaker = ev.actor || '—';
          nextText = ev.payload?.text || '';
        }
      }
      setSceneMode(mode);
      if (mode === 'live') setBackdropSrc(null);
      setLiveActors(actors);
      setLiveBubbles(bubbles);
      setSpeaker(nextSpeaker);
      setDialogueText(nextText);
    }

    // Load asset with fallback to placeholder
    async function loadAsset(path, isBackdrop = false) {
      if (!path) return null;

      // Check cache first
      if (resourceCache.current[path]) {
        return resourceCache.current[path];
      }

      // Handle data: URIs - generate placeholder with the name
      if (path.startsWith('data:')) {
        const name = path.replace('data:', '');
        const placeholder = isBackdrop
          ? generateBackdropPlaceholder(name)
          : generatePlaceholder(name);
        resourceCache.current[path] = placeholder;
        return placeholder;
      }

      // If it's http(s):// URL, use it directly
      if (path.startsWith('http://') || path.startsWith('https://')) {
        resourceCache.current[path] = path;
        return path;
      }

      // Try to load from ZIP using assetLoader
      if (assetLoader && typeof assetLoader === 'function') {
        try {
          const url = await assetLoader(path);
          if (url) {
            resourceCache.current[path] = url;
            return url;
          }
        } catch (err) {
          console.warn(`Failed to load asset: ${path}`, err);
        }
      }

      // Fallback to placeholder
      const name = path.split('/').pop() || (isBackdrop ? 'BACKDROP' : 'SPRITE');
      const placeholder = isBackdrop
        ? generateBackdropPlaceholder(name)
        : generatePlaceholder(name);

      resourceCache.current[path] = placeholder;
      return placeholder;
    }

    async function internalPlay() {
      if (!scene) return;
      internalStop();
      if (onPlayStart) onPlayStart();
      stopFlag.current = false;
      setPlaying(true);
      resetDisplay();

      const labelMap = Object.create(null);
      scene.events.forEach((ev, idx) => {
        if (ev.type === 'label' && ev.payload?.name) labelMap[ev.payload.name] = idx;
      });

      for (let idx = 0; idx < scene.events.length; idx++) {
        if (stopFlag.current) break;
        const ev = scene.events[idx];
        if (ev.type === 'end') break;
        if (ev.type === 'label') continue;
        if (ev.type === 'goto') {
          if (ev.payload?.target && labelMap[ev.payload.target] !== undefined) {
            idx = labelMap[ev.payload.target];
          }
          continue;
        }
        if (ev.type === 'choice') {
          const chosen = await showChoicePrompt(ev.payload?.options || []);
          if (stopFlag.current) break;
          if (chosen?.label && labelMap[chosen.label] !== undefined) {
            idx = labelMap[chosen.label];
          }
          continue;
        }
        await handleEvent(ev);
      }
      setPendingChoice(null);
      setPlaying(false);
      if (onPlayStop) onPlayStop();
    }

    function internalStop() {
      stopFlag.current = true;
      setPlaying(false);
      clearPendingInteractions();
      stopAllAudio();
    }

    function internalSkip() {
      stopFlag.current = true;
      setPlaying(false);
      clearPendingInteractions();
      resetDisplay();
      setSpeaker('(skipped)');
      setDialogueText('');
      setPortraitVisible(false);
      setCutinVisible(false);
      setBackdropSrc(null);
      stopAllAudio();
    }

    // ==========================================================================
    // Video Export Functionality
    // ==========================================================================
    async function internalExport() {
      if (!scene || !stageRef.current) {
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
      if (onExportProgress)
        onExportProgress({
          status: 'initializing',
          progress: 0,
          message: 'Setting up recording...',
        });

      try {
        // Create an offscreen canvas for recording
        const stageElement = stageRef.current;
        const width = stageElement.offsetWidth || 960;
        const height = stageElement.offsetHeight || 540;

        const recordCanvas = document.createElement('canvas');
        recordCanvas.width = width;
        recordCanvas.height = height;
        const recordCtx = recordCanvas.getContext('2d', { willReadFrequently: true });

        // Fill with initial black frame so the stream has content
        recordCtx.fillStyle = '#000';
        recordCtx.fillRect(0, 0, width, height);

        // Set up audio context for capturing audio
        let audioContext = null;
        let audioDestination = null;
        try {
          audioContext = new (window.AudioContext || window.webkitAudioContext)();
          audioDestination = audioContext.createMediaStreamDestination();
        } catch (e) {
          console.warn('[Export] Audio context not available, exporting without audio');
        }

        // Store original Audio constructor
        const OriginalAudio = window.Audio;
        const audioElements = [];

        // Override Audio to capture audio streams during export
        if (audioContext && audioDestination) {
          window.Audio = function (src) {
            const audio = new OriginalAudio(src);
            audioElements.push(audio);

            // When audio loads, connect it to our destination
            audio.addEventListener(
              'canplaythrough',
              () => {
                try {
                  const source = audioContext.createMediaElementSource(audio);
                  source.connect(audioDestination);
                  source.connect(audioContext.destination); // Also play through speakers
                } catch (e) {
                  // Already connected or error
                }
              },
              { once: true }
            );

            return audio;
          };
        }

        // Get canvas stream - use fixed framerate
        const canvasStream = recordCanvas.captureStream(30);

        // Combine video and audio streams
        const tracks = [...canvasStream.getVideoTracks()];
        if (audioDestination) {
          tracks.push(...audioDestination.stream.getAudioTracks());
        }
        const combinedStream = new MediaStream(tracks);

        // Set up MediaRecorder with fallback mime types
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
          videoBitsPerSecond: 4000000, // 4 Mbps for better quality
        });

        const recordedChunks = [];
        mediaRecorder.ondataavailable = event => {
          if (event.data.size > 0) {
            recordedChunks.push(event.data);
            debug(
              'CutscenePlayer',
              '[Export] Data chunk:',
              event.data.size,
              'bytes, total chunks:',
              recordedChunks.length
            );
          }
        };

        mediaRecorder.onerror = event => {
          console.error('[Export] MediaRecorder error:', event);
        };

        // Start recording - request data frequently for more reliable capture
        mediaRecorder.start(50); // Collect data every 50ms
        debug('CutscenePlayer', '[Export] MediaRecorder started, state:', mediaRecorder.state);

        if (onExportProgress)
          onExportProgress({ status: 'recording', progress: 5, message: 'Starting playback...' });

        // Frame capture state
        const frameCountRef = { value: 0 };
        let isRecording = true;
        let lastCaptureTime = 0;
        const targetFrameTime = 1000 / 30; // 30 FPS target

        // Optimized frame capture using rAF for better timing
        const captureFrame = async () => {
          if (!isRecording) return;

          const now = performance.now();
          if (now - lastCaptureTime < targetFrameTime * 0.8) {
            // Skip if too soon to maintain consistent framerate
            return;
          }
          lastCaptureTime = now;

          try {
            const capturedCanvas = await html2canvas(stageElement, {
              backgroundColor: '#000',
              scale: 1,
              useCORS: true,
              allowTaint: true,
              logging: false,
              imageTimeout: 0,
              removeContainer: true, // Clean up temp container
            });

            recordCtx.clearRect(0, 0, width, height);
            recordCtx.drawImage(capturedCanvas, 0, 0, width, height);

            frameCountRef.value++;
            if (frameCountRef.value % 10 === 0) {
              debug('CutscenePlayer', '[Export] Captured frame:', frameCountRef.value);
            }
          } catch (err) {
            console.warn('Frame capture error:', err);
            // Draw fallback frame with current state indicator
            recordCtx.fillStyle = '#112430';
            recordCtx.fillRect(0, 0, width, height);
            recordCtx.fillStyle = resolveThemeColor('--color-text-primary', '#f1f5f9');
            recordCtx.font = '24px system-ui';
            recordCtx.textAlign = 'center';
            recordCtx.fillText('Frame ' + frameCountRef.value, width / 2, height / 2);
          }
        };

        // Continuous frame capture loop using requestAnimationFrame for smoother capture
        let frameLoopId = null;
        const frameLoop = async () => {
          if (!isRecording) return;

          await captureFrame();

          // Use setTimeout for more consistent timing with html2canvas
          frameLoopId = setTimeout(frameLoop, targetFrameTime);
        };

        // Start capturing frames
        frameLoop();

        // Store export context for cleanup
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

        // Play the cutscene for export (auto-advance enabled)
        stopFlag.current = false;
        setPlaying(true);
        resetDisplay();

        // Wait a moment for initial capture
        await waitMs(300);

        const totalEvents = scene.events.length;
        let processedEvents = 0;

        for (const ev of scene.events) {
          if (stopFlag.current) break;

          // For export, we auto-advance waitInput events
          if (ev.type === 'waitInput') {
            await waitMs(500); // Brief pause instead of waiting for input
          } else {
            await handleEvent(ev);
          }

          // Give html2canvas time to capture the state
          await waitMs(50);

          processedEvents++;
          if (onExportProgress) {
            const progress = 5 + Math.round((processedEvents / totalEvents) * 85);
            onExportProgress({
              status: 'recording',
              progress,
              message: `Processing event ${processedEvents} of ${totalEvents}`,
              event: processedEvents,
              total: totalEvents,
            });
          }
        }

        // Wait a moment for final frames to be captured
        await waitMs(1000);
        debug(
          'CutscenePlayer',
          '[Export] Playback complete, captured',
          frameCountRef.value,
          'frames'
        );

        // Stop the frame capture loop
        isRecording = false;
        exportContextRef.current.stopRecording();

        // Wait a bit for any pending frames
        await waitMs(200);

        // Request one final data collection before stopping
        if (mediaRecorder.state === 'recording') {
          mediaRecorder.requestData();
        }
        await waitMs(100);

        if (onExportProgress)
          onExportProgress({ status: 'processing', progress: 92, message: 'Processing video...' });

        debug(
          'CutscenePlayer',
          '[Export] Stopping recorder, state:',
          mediaRecorder.state,
          'chunks so far:',
          recordedChunks.length
        );

        // Stop media recorder and wait for final data
        return new Promise(resolve => {
          mediaRecorder.onstop = async () => {
            debug(
              'CutscenePlayer',
              '[Export] MediaRecorder stopped, total chunks:',
              recordedChunks.length
            );

            // Calculate total size of chunks
            const totalSize = recordedChunks.reduce((acc, chunk) => acc + chunk.size, 0);
            debug('CutscenePlayer', '[Export] Total chunk data:', totalSize, 'bytes');

            // Restore original Audio constructor
            window.Audio = OriginalAudio;

            // Clean up audio
            audioElements.forEach(audio => {
              try {
                audio.pause();
              } catch (e) {
                /* ignore */
              }
            });
            if (audioContext) {
              try {
                audioContext.close();
              } catch (e) {
                /* ignore */
              }
            }

            // Stop all player audio
            if (sfxRef.current) {
              sfxRef.current.pause();
              sfxRef.current = null;
            }
            if (bgmRef.current) {
              bgmRef.current.pause();
              bgmRef.current = null;
            }
            if (voiceRef.current) {
              voiceRef.current.pause();
              voiceRef.current = null;
            }

            if (onExportProgress)
              onExportProgress({
                status: 'finalizing',
                progress: 95,
                message: 'Creating video file...',
              });

            // Create blob
            const blob = new Blob(recordedChunks, { type: mimeType });
            debug('CutscenePlayer', '[Export] Created blob, size:', blob.size);

            if (blob.size === 0) {
              console.error('[Export] Blob is empty!');
              setPlaying(false);
              setIsExporting(false);
              exportContextRef.current = null;
              if (onExportProgress)
                onExportProgress({
                  status: 'error',
                  progress: 0,
                  message: 'Export failed: No video data captured',
                });
              resolve({ success: false, error: 'No video data captured' });
              return;
            }

            // Create download link
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cutscene-export-${Date.now()}.webm`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            // Cleanup
            setTimeout(() => URL.revokeObjectURL(url), 60000);

            setPlaying(false);
            setIsExporting(false);
            exportContextRef.current = null;

            if (onExportProgress)
              onExportProgress({
                status: 'complete',
                progress: 100,
                message: `Export complete! ${frameCountRef.value} frames, ${(blob.size / 1024 / 1024).toFixed(2)} MB`,
              });

            resolve({
              success: true,
              frames: frameCountRef.value,
              duration: recordedChunks.length * 0.05, // 50ms per chunk
              size: blob.size,
            });
          };

          mediaRecorder.stop();
        });
      } catch (error) {
        console.error('Export failed:', error);
        setIsExporting(false);

        // Stop recording loop
        if (exportContextRef.current?.stopRecording) {
          exportContextRef.current.stopRecording();
        }

        // Restore Audio if overridden
        if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
        }

        if (onExportProgress)
          onExportProgress({ status: 'error', progress: 0, message: error.message });
        return { success: false, error: error.message };
      } finally {
        if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
        }
      }
    }

    function showChoicePrompt(options) {
      if (!Array.isArray(options) || options.length === 0) return Promise.resolve(null);
      return new Promise(resolve => {
        const finish = opt => {
          setPendingChoice(null);
          if (waitInputCleanupRef.current === cancel) waitInputCleanupRef.current = null;
          resolve(opt);
        };
        const cancel = () => {
          setPendingChoice(null);
          resolve(null);
        };
        waitInputCleanupRef.current = cancel;
        setPendingChoice({ options, onSelect: finish });
      });
    }

    async function handleEvent(ev) {
      if (ev.type === 'mode') {
        setSceneMode(ev.payload?.mode || 'backdrop');
        if (ev.payload?.mode === 'live') setBackdropSrc(null);
        return Promise.resolve();
      }
      if (ev.type === 'sprite') {
        setSceneMode('live');
        const id = ev.actor || 'actor';
        const { subcmd, params = [], args = {} } = ev.payload || {};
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
          } else if (subcmd === 'animate' && params[0]) {
            next.anim = params[0];
          }
          return { ...prev, [id]: next };
        });
        return waitMs(Number(args.duration) || 350);
      }
      if (ev.type === 'bubble') {
        setSceneMode('live');
        setLiveBubbles(prev => ({ ...prev, [ev.actor]: ev.payload?.text || '' }));
        const dur = Number(ev.payload?.duration) || 2200;
        const tid = setTimeout(() => {
          setLiveBubbles(prev => {
            const next = { ...prev };
            delete next[ev.actor];
            return next;
          });
        }, dur);
        pendingTimersRef.current.add(tid);
        return Promise.resolve();
      }
      if (ev.type === 'zone') {
        setZoneBanner(
          `Transition → ${ev.payload?.zoneId || 'zone'} (${ev.payload?.options?.effect || 'fade'})`
        );
        await waitMs(Number(ev.payload?.options?.duration) || 450);
        setZoneBanner(null);
        return;
      }
      if (
        ev.type === 'vfx' ||
        ev.type === 'camera' ||
        ev.type === 'hitstop' ||
        ev.type === 'damage' ||
        ev.type === 'effect' ||
        ev.type === 'atmosphere' ||
        ev.type === 'fog' ||
        ev.type === 'bloom' ||
        ev.type === 'focal' ||
        ev.type === 'skybox' ||
        ev.type === 'light'
      ) {
        const args = ev.payload?.args || {};
        // Camera commands apply visual transforms to the stage
        if (ev.type === 'camera') {
          return handleCameraEvent(args);
        }
        // VFX: show particle burst overlay
        if (ev.type === 'vfx') {
          setActiveVFX({ preset: args.preset || 'spark', x: args.x, y: args.y, z: args.z });
          const tid = setTimeout(() => setActiveVFX(null), 600);
          pendingTimersRef.current.add(tid);
          return waitMs(Number(args.duration) || 280);
        }
        // Hit-stop: freeze playback briefly
        if (ev.type === 'hitstop') {
          return waitMs(Number(args.duration || args.ms || 140));
        }
        // Damage: show floating damage popup
        if (ev.type === 'damage') {
          const amount = args.amount ?? 0;
          const kind = args.kind || 'damage';
          const color = kind === 'crit' ? '#fbbf24' : '#ffffff';
          const popup = { x: args.x ?? 50, y: args.y ?? 30, amount, kind, color };
          setDamagePopups(prev => [...prev, popup]);
          const tid = setTimeout(() => setDamagePopups(prev => prev.slice(0, -1)), 1000);
          pendingTimersRef.current.add(tid);
          return waitMs(280);
        }
        // Atmospheric / render effects: apply to stage via banner + state
        setZoneBanner(`✨ @${ev.type} ${args.raw || ''}`.trim());
        await waitMs(280);
        setZoneBanner(null);
        return;
      }
      if (ev.type === 'backdrop') return showBackdrop(ev);
      if (ev.type === 'dialogue' || ev.type === 'cutin') return showDialogue(ev);
      if (ev.type === 'action') return doAction(ev);
      if (ev.type === 'hook') return doHook(ev);
      if (ev.type === 'transition') return doTransition(ev);
      if (ev.type === 'waitInput') return waitInput();
      if (ev.type === 'wait') return waitMs(ev.payload.ms || 200);

      // Audio: play BGM/SFX through Audio element
      if (ev.type === 'audio') {
        const subcmd = ev.payload?.subcmd || 'play';
        const target = ev.payload?.target || '';
        const aArgs = ev.payload?.args || {};
        if (target && typeof Audio !== 'undefined') {
          try {
            if (subcmd === 'sfx') {
              const sfx = new Audio(target);
              sfx.volume = Number(aArgs.volume ?? 0.8);
              sfx.play().catch(() => {});
            } else {
              // play/crossfade/stop BGM
              if (bgmRef.current) {
                bgmRef.current.pause();
                bgmRef.current = null;
              }
              if (subcmd !== 'stop') {
                const audio = new Audio(target);
                audio.loop = subcmd === 'play' || subcmd === 'crossfade';
                audio.volume = Number(aArgs.volume ?? 0.7);
                bgmRef.current = audio;
                audio.play().catch(() => {});
              }
            }
          } catch {
            // Audio playback blocked or failed — non-fatal in preview
          }
        }
        return waitMs(Number(aArgs.duration || aArgs.dur) || 200);
      }

      // Timescale: adjust playback speed multiplier
      if (ev.type === 'timescale') {
        const tArgs = ev.payload?.args || {};
        setPlaybackSpeed(Number(tArgs.scale ?? 1));
        const durationMs = Number(tArgs.durationMs ?? 0);
        if (durationMs > 0) {
          const prev = playbackSpeed;
          await waitMs(durationMs);
          setPlaybackSpeed(prev);
        }
        return;
      }

      // Stagemode: toggle live/backdrop mode
      if (ev.type === 'stagemode' || ev.type === 'live3d') {
        const sArgs = ev.payload?.args || {};
        const enabled = sArgs.enabled !== false;
        setSceneMode(enabled ? 'live' : 'backdrop');
        if (!enabled) setBackdropSrc(null);
        return waitMs(Number(sArgs.duration || 350));
      }

      // Set / setFlag: set a cutscene variable
      if (ev.type === 'set') {
        const sArgs = ev.payload?.args || {};
        setZoneBanner(`🏷️ ${sArgs.key} = ${sArgs.value}`);
        await waitMs(280);
        setZoneBanner(null);
        return;
      }

      // RunScript: execute a PixoScript (preview shows banner; full runtime executes)
      if (ev.type === 'runScript' || ev.type === 'hook') {
        const rArgs = ev.payload?.args || {};
        const name = rArgs.name || rArgs.script || '';
        setZoneBanner(`▶️ runScript ${name}`);
        await waitMs(400);
        setZoneBanner(null);
        return;
      }

      // Parallel: execute sub-events concurrently
      if (ev.type === 'parallel') {
        const subEvents = ev.payload?.events || [];
        await Promise.allSettled(
          subEvents.map(sub => handleEvent(sub))
        );
        return;
      }

      // Shader: apply visual effect banner
      if (ev.type === 'shader') {
        const sArgs = ev.payload?.args || {};
        setZoneBanner(`🎨 @effect ${sArgs.effect || sArgs.name || 'clear'}`);
        await waitMs(280);
        setZoneBanner(null);
        return;
      }

      return Promise.resolve();
    }

    async function showBackdrop(ev) {
      const file = String(ev.payload.file || '').trim();
      if (!file || ['none', 'clear', 'live'].includes(file.toLowerCase())) {
        setBackdropSrc(null);
        setSceneMode('live');
        return;
      }
      setSceneMode('backdrop');
      const url = await loadAsset(file, true);
      setBackdropSrc(url);
      if (ev.payload.options && ev.payload.options.fadeIn) {
        return new Promise(resolve => setTimeout(resolve, ev.payload.options.fadeIn));
      }
    }

    async function showDialogue(ev) {
      const { actor, payload } = ev;
      const text = payload.text || '';
      const meta = payload.meta || {};
      const sprite = meta.sprite || (scene.chars[actor] && scene.chars[actor].sprite) || null;
      const expression = meta.expression;
      const voiceFile = meta.voice; // Check for voice-over in dialogue metadata

      // Start playing voice-over if specified
      let voicePromise = null;
      if (voiceFile) {
        voicePromise = (async () => {
          try {
            debug('CutscenePlayer', ' Loading dialogue voice-over:', voiceFile);
            let soundUrl = null;
            if (assetLoader && typeof assetLoader === 'function') {
              soundUrl = await assetLoader(voiceFile);
            }
            if (!soundUrl) {
              console.warn('[CutscenePlayer] Could not load dialogue voice-over:', voiceFile);
              return;
            }

            if (voiceRef.current) {
              voiceRef.current.pause();
              voiceRef.current.currentTime = 0;
            }

            const audio = new Audio(soundUrl);
            voiceRef.current = audio;

            return new Promise(resolve => {
              audio.onended = () => {
                debug('CutscenePlayer', ' Dialogue voice-over ended:', voiceFile);
                voiceRef.current = null;
                resolve();
              };

              audio.onerror = err => {
                console.warn('[CutscenePlayer] Dialogue voice-over error:', voiceFile, err);
                voiceRef.current = null;
                resolve();
              };

              audio
                .play()
                .then(() => {
                  debug('CutscenePlayer', ' Dialogue voice-over playing:', voiceFile);
                })
                .catch(err => {
                  console.warn(
                    '[CutscenePlayer] Dialogue voice-over playback prevented:',
                    voiceFile,
                    err.message
                  );
                  resolve();
                });
            });
          } catch (err) {
            console.warn('[CutscenePlayer] Failed to play dialogue voice-over:', voiceFile, err);
          }
        })();
      }

      // Load sprite with fallback - handle JSON sprite files
      let spriteUrl = null;
      if (sprite) {
        // If sprite path points to a JSON file, load it and extract the portraitSrc
        if (sprite.endsWith('.json')) {
          try {
            const jsonUrl = await loadAsset(sprite, false);
            if (jsonUrl && assetLoader) {
              // Fetch the JSON content
              const response = await fetch(jsonUrl);
              const spriteData = await response.json();
              // Extract portraitSrc from the sprite data
              if (spriteData.portraitSrc) {
                // Load the actual portrait image
                const portraitPath = sprite.replace(/[^/]+$/, spriteData.portraitSrc);
                spriteUrl = await loadAsset(portraitPath, false);
              } else if (spriteData.src) {
                // Fallback to main sprite src
                const srcPath = sprite.replace(/[^/]+$/, spriteData.src);
                spriteUrl = await loadAsset(srcPath, false);
              }
            }
          } catch (err) {
            console.warn('Failed to load sprite JSON:', sprite, err);
            spriteUrl = await loadAsset(sprite, false);
          }
        } else if (sprite.match(/\.(gif|png|jpg|jpeg|webp)$/i)) {
          // Direct image reference
          spriteUrl = await loadAsset(sprite, false);
        } else {
          // No extension, might be a sprite reference, try common extensions
          // Check if it's a direct portrait reference or texture reference
          const isPortraitRef = sprite.includes('_portrait') || sprite.includes('portrait');
          const isSpriteRef =
            sprite.includes('characters/') ||
            sprite.includes('npc/') ||
            sprite.includes('monsters/');

          const tryPaths = isPortraitRef
            ? [
                // For direct portraits, try .gif first (most common)
                'textures/' + sprite + '.gif',
                sprite + '.gif',
                'textures/' + sprite + '.png',
                sprite + '.png',
                sprite,
              ]
            : isSpriteRef
              ? [
                  // For sprite references, try .json first
                  sprite + '.json',
                  'sprites/' + sprite + '.json',
                  sprite + '.gif',
                  sprite + '.png',
                  sprite,
                ]
              : [
                  // Unknown type, try image formats first
                  sprite + '.gif',
                  sprite + '.png',
                  'textures/' + sprite + '.gif',
                  sprite + '.json',
                  sprite,
                ];

          for (const tryPath of tryPaths) {
            try {
              const result = await loadAsset(tryPath, false);
              if (result && !result.includes('SPRITE') && !result.includes('BACKDROP')) {
                // Check if it's a JSON by trying to fetch and parse
                if (tryPath.endsWith('.json')) {
                  try {
                    const response = await fetch(result);
                    const spriteData = await response.json();
                    if (spriteData.portraitSrc) {
                      const portraitPath = tryPath.replace(/[^/]+$/, spriteData.portraitSrc);
                      spriteUrl = await loadAsset(portraitPath, false);
                      break;
                    }
                  } catch {
                    // Not valid JSON, continue
                  }
                } else {
                  spriteUrl = result;
                  break;
                }
              }
            } catch {
              continue;
            }
          }

          // If still no sprite, use as-is for placeholder
          if (!spriteUrl) {
            spriteUrl = await loadAsset(sprite, false);
          }
        }
      }

      if (ev.type === 'dialogue') {
        setPortraitSrc(spriteUrl);
        setPortraitVisible(!!spriteUrl);
        setCutinVisible(false);
        setCurrentExpression(expression || null);
      } else if (ev.type === 'cutin') {
        setCutinSrc(spriteUrl);
        setCutinVisible(!!spriteUrl);
        setPortraitVisible(false);
        setCurrentExpression(expression || null);
      }
      setSpeaker(actor);
      setDialogueText('');

      return new Promise(resolve => {
        let i = 0;
        const baseSpeed = typeof speed === 'function' ? speed() : speed;
        function typeStep() {
          if (stopFlag.current) {
            resolve();
            return;
          }
          if (i < text.length) {
            // Use slice instead of charAt to ensure we get the exact substring
            setDialogueText(text.slice(0, i + 1));
            i++;
            let delay = baseSpeed;
            if (/[.,!?]/.test(text.charAt(i - 1))) {
              delay += Math.round(baseSpeed * 1.2);
            }
            setTimeout(typeStep, delay);
          } else {
            // Text typing complete, now wait for voice-over if playing
            (async () => {
              if (voicePromise) {
                await voicePromise;
              }
              if (autoAdvance) setTimeout(resolve, 400);
              else resolve();
            })();
          }
        }
        typeStep();
      });
    }

    function doAction(ev) {
      return new Promise(resolve => {
        const { verb, args } = ev.payload;
        if (verb === 'moveTo') {
          // Animate portrait horizontal movement (simulated via CSS translateX)
          // For demo, just timeout for duration
          setTimeout(resolve, args.duration || 300);
        } else {
          resolve();
        }
      });
    }

    // Refs to hold currently playing audio instances
    const sfxRef = useRef(null); // One-shot sound effects
    const bgmRef = useRef(null); // Looping background music
    const voiceRef = useRef(null); // Blocking voice-overs

    function doHook(ev) {
      debug('CutscenePlayer', ' doHook called with event:', JSON.stringify(ev, null, 2));
      const hookType = ev.payload.hook;
      const soundName = ev.payload.args?.name;

      if (!soundName) {
        console.warn('[CutscenePlayer] No sound name provided for hook:', hookType);
        return Promise.resolve();
      }

      // playBgm - Looping background music
      if (hookType === 'playBgm') {
        (async () => {
          try {
            debug('CutscenePlayer', ' Loading BGM:', soundName);
            let soundUrl = null;
            if (assetLoader && typeof assetLoader === 'function') {
              soundUrl = await assetLoader(soundName);
            }
            if (!soundUrl) {
              console.warn('[CutscenePlayer] Could not load BGM:', soundName);
              return;
            }

            // Stop any currently playing BGM
            if (bgmRef.current) {
              bgmRef.current.pause();
              bgmRef.current.currentTime = 0;
            }

            const audio = new Audio(soundUrl);
            audio.loop = true; // Loop background music
            bgmRef.current = audio;

            audio
              .play()
              .then(() => {
                debug('CutscenePlayer', ' BGM playing (looping):', soundName);
              })
              .catch(err => {
                console.warn('[CutscenePlayer] BGM playback prevented:', soundName, err.message);
              });

            audio.onerror = err => {
              console.warn('[CutscenePlayer] BGM error:', soundName, err);
              bgmRef.current = null;
            };
          } catch (err) {
            console.warn('[CutscenePlayer] Failed to play BGM:', soundName, err);
          }
        })();
        return Promise.resolve(); // Non-blocking
      }

      // playSfx - One-shot sound effect (non-blocking)
      if (hookType === 'playSfx') {
        (async () => {
          try {
            debug('CutscenePlayer', ' Loading SFX:', soundName);
            let soundUrl = null;
            if (assetLoader && typeof assetLoader === 'function') {
              soundUrl = await assetLoader(soundName);
            }
            if (!soundUrl) {
              console.warn('[CutscenePlayer] Could not load SFX:', soundName);
              return;
            }

            // Stop any currently playing SFX
            if (sfxRef.current) {
              sfxRef.current.pause();
              sfxRef.current.currentTime = 0;
            }

            const audio = new Audio(soundUrl);
            sfxRef.current = audio;

            audio
              .play()
              .then(() => {
                debug('CutscenePlayer', ' SFX playing:', soundName);
              })
              .catch(err => {
                console.warn('[CutscenePlayer] SFX playback prevented:', soundName, err.message);
              });

            audio.onended = () => {
              debug('CutscenePlayer', ' SFX ended:', soundName);
              sfxRef.current = null;
            };
            audio.onerror = err => {
              console.warn('[CutscenePlayer] SFX error:', soundName, err);
              sfxRef.current = null;
            };
          } catch (err) {
            console.warn('[CutscenePlayer] Failed to play SFX:', soundName, err);
          }
        })();
        return Promise.resolve(); // Non-blocking
      }

      // playVoice - Voice-over (blocking, waits for completion)
      if (hookType === 'playVoice') {
        return (async () => {
          try {
            debug('CutscenePlayer', ' Loading voice-over:', soundName);
            let soundUrl = null;
            if (assetLoader && typeof assetLoader === 'function') {
              soundUrl = await assetLoader(soundName);
            }
            if (!soundUrl) {
              console.warn('[CutscenePlayer] Could not load voice-over:', soundName);
              return;
            }

            // Stop any currently playing voice-over
            if (voiceRef.current) {
              voiceRef.current.pause();
              voiceRef.current.currentTime = 0;
            }

            const audio = new Audio(soundUrl);
            voiceRef.current = audio;

            await new Promise(resolve => {
              audio.onended = () => {
                debug('CutscenePlayer', ' Voice-over ended:', soundName);
                voiceRef.current = null;
                resolve();
              };

              audio.onerror = err => {
                console.warn('[CutscenePlayer] Voice-over error:', soundName, err);
                voiceRef.current = null;
                resolve();
              };

              audio
                .play()
                .then(() => {
                  debug('CutscenePlayer', ' Voice-over playing (blocking):', soundName);
                })
                .catch(err => {
                  console.warn(
                    '[CutscenePlayer] Voice-over playback prevented:',
                    soundName,
                    err.message
                  );
                  resolve();
                });
            });
          } catch (err) {
            console.warn('[CutscenePlayer] Failed to play voice-over:', soundName, err);
          }
        })();
      }

      // stopBgm - Stop background music
      if (hookType === 'stopBgm') {
        debug('CutscenePlayer', ' Stopping BGM');
        if (bgmRef.current) {
          bgmRef.current.pause();
          bgmRef.current = null;
        }
        return Promise.resolve();
      }

      // stopAll - Stop all audio
      if (hookType === 'stopAll') {
        debug('CutscenePlayer', ' Stopping all audio');
        if (sfxRef.current) {
          sfxRef.current.pause();
          sfxRef.current = null;
        }
        if (bgmRef.current) {
          bgmRef.current.pause();
          bgmRef.current = null;
        }
        if (voiceRef.current) {
          voiceRef.current.pause();
          voiceRef.current = null;
        }
        return Promise.resolve();
      }

      // runScript - Execute a PixoScript (preview shows banner; full runtime executes)
      if (hookType === 'runScript') {
        const scriptName = ev.payload.args?.name || ev.payload.args?.script || '';
        setZoneBanner(`▶️ runScript ${scriptName}`);
        return waitMs(400).then(() => {
          setZoneBanner(null);
        });
      }

      return Promise.resolve();
    }

    function doTransition(ev) {
      return new Promise(resolve => {
        const name = String(ev.payload.name || 'fade').toLowerCase();
        const params = ev.payload.params || {};
        const duration = Number(params.duration || 300);
        if (name === 'fadeoutbackdrop' || name === 'fade' || name === 'fade-out') {
          setBackdropSrc(null);
          setTimeout(resolve, duration);
        } else if (name === 'wipe') {
          setCutinVisible(false);
          setPortraitVisible(false);
          setTimeout(resolve, duration);
        } else if (name === 'iris_in' || name === 'iris-in') {
          setZoneBanner('🌀 Iris In transition');
          setTimeout(() => { setZoneBanner(null); resolve(); }, duration);
        } else if (name === 'pixel_dissolve' || name === 'pixel-dissolve') {
          setZoneBanner('🟫 Pixel Dissolve transition');
          setTimeout(() => { setZoneBanner(null); resolve(); }, duration);
        } else if (name === 'curtain' || name === 'wipe') {
          setZoneBanner('🎭 Curtain transition');
          setTimeout(() => { setZoneBanner(null); resolve(); }, duration);
        } else {
          setZoneBanner(`✨ Transition: ${name}`);
          setTimeout(() => { setZoneBanner(null); resolve(); }, duration);
        }
      });
    }

    /**
     * Apply camera commands as visual transforms on the preview stage.
     * Mirrors PxcPlayer camera subcmds: shake, zoom, pan, pop, reset, target, focus, bind/unbind.
     */
    function handleCameraEvent(args = {}) {
      const subcmd = String(args.subcmd || '').toLowerCase();
      const durationMs = Number(args.duration || 300);
      if (subcmd === 'shake') {
        const intensity = Number(args.intensity ?? 8);
        let shake = 0;
        const shakeInterval = setInterval(() => {
          if (stopFlag.current) { clearInterval(shakeInterval); setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 }); return; }
          shake = (shake + 1) % 6;
          const dx = (Math.random() - 0.5) * intensity;
          const dy = (Math.random() - 0.5) * intensity;
          setCameraTransform({ x: dx, y: dy, scale: 1, rotate: 0 });
        }, 25);
        setTimeout(() => {
          clearInterval(shakeInterval);
          setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 });
        }, durationMs);
        return waitMs(durationMs);
      }
      if (subcmd === 'zoom') {
        const dist = Number(args.distance ?? 10);
        const scale = Math.max(0.5, Math.min(2, 10 / dist));
        setCameraTransform({ x: 0, y: 0, scale, rotate: 0 });
        return waitMs(durationMs);
      }
      if (subcmd === 'pan') {
        const deg = Number(args.yaw ?? 90);
        setCameraTransform({ x: deg * 2, y: 0, scale: 1, rotate: 0 });
        return waitMs(durationMs);
      }
      if (subcmd === 'pop') {
        setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 });
        return waitMs(durationMs);
      }
      if (subcmd === 'reset') {
        setCameraTransform({ x: 0, y: 0, scale: 1, rotate: 0 });
        return waitMs(durationMs);
      }
      if (subcmd === 'target') {
        const raw = args.target ?? '';
        const coords = String(raw).replace(/][()[]/g, '').split(',').map(Number);
        if (coords.length >= 2 && coords.every(n => Number.isFinite(n))) {
          setCameraTransform({ x: coords[0] * 4, y: -coords[1] * 4, scale: 1, rotate: 0 });
        }
        return waitMs(durationMs);
      }
      if (subcmd === 'focus') {
        setZoneBanner('🎯 Camera focus');
        setTimeout(() => setZoneBanner(null), durationMs);
        return waitMs(durationMs);
      }
      if (subcmd === 'bind' || subcmd === 'follow') {
        setSceneMode('live');
        return waitMs(durationMs);
      }
      if (subcmd === 'unbind') {
        return waitMs(durationMs);
      }
      return waitMs(durationMs);
    }

    function waitInput() {
      return new Promise(resolve => {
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

    function waitMs(ms) {
      return new Promise(resolve => {
        const timerId = setTimeout(() => {
          pendingTimersRef.current.delete(timerId);
          resolve();
        }, ms);
        pendingTimersRef.current.add(timerId);
      });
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
            title="Editor stage renders a lightweight 2D preview. Run Playtest (Ctrl+T) for full 3D WebGL shaders, fog, bloom, focal shift, and particle lighting."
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
                  animation: `damageFloat 1s ease-out forwards`,
                  fontWeight: 800,
                  fontSize: 16,
                  color: '#ffffff',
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
                onClick={() => pendingChoice.onSelect(opt)}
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
                ▸ {opt.text}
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
          {scene?.events?.length > 0 ? (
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
                max={Math.max(0, scene.events.length - 1)}
                value={Math.max(0, scrubIndex)}
                onChange={e => scrubToEvent(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <span>
                {scrubIndex >= 0 ? scrubIndex + 1 : 0}/{scene.events.length}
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
