/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useRef, useState } from 'react';

import glEngine from '@Engine/core/index.js';
import { minecraftia } from '@Engine/core/hud/index.js';
import { debug, debugError } from '../engine/utils/debugLogger.js';
import TacticalHudOverlay, { themeToCssVars } from '@pixospritz/ui/runtime';

const NARROW_VIEWPORT_QUERY = '(max-width: 900px)';
const NARROW_MOBILE_QUERY = '(max-width: 768px)';
const SHORT_LANDSCAPE_QUERY = '(max-height: 500px) and (max-width: 1024px)';
const COARSE_POINTER_QUERY = '(pointer: coarse), (hover: none)';

/**
 * Resolves whether the virtual touch gamepad should auto-enable.
 * Auto-enables on coarse-pointer/touch screens (phones & tablets at any width),
 * compact mobile viewports, short landscape phones, or after first touch input.
 *
 * @param {object} env
 * @param {boolean} [env.isCoarsePointer]
 * @param {boolean} [env.isNarrowMobile]
 * @param {boolean} [env.isShortLandscape]
 * @param {boolean} [env.isNarrowViewport]
 * @param {boolean} [env.isTouchDevice]
 * @param {boolean} [env.hasTouched]
 * @returns {boolean}
 */
export function shouldAutoEnableTouchControls({
  isCoarsePointer = false,
  isNarrowMobile = false,
  isShortLandscape = false,
  isNarrowViewport = false,
  isTouchDevice = false,
  hasTouched = false,
} = {}) {
  return Boolean(
    isCoarsePointer ||
    isNarrowMobile ||
    isShortLandscape ||
    hasTouched ||
    (isNarrowViewport && isTouchDevice)
  );
}

/**
 * Safely evaluates a CSS media query in browser or jsdom environments.
 * @param {string} query
 * @param {boolean} fallback
 * @returns {boolean}
 */
function matchMediaQuery(query, fallback = false) {
  if (typeof window === 'undefined') return fallback;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(query).matches;
  }
  return fallback;
}

/**
 * @param {{ width: number, height: number, SpritzProvider: Record<string, any>, className: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
const WebGLView = ({
  width,
  height,
  SpritzProvider,
  className: classNameProp,
  zipData,
  preValidatedArchive,
  manifest,
  manifestData = null,
  gameTitle = '',
  fontUrl,
  controlsHint,
  showTouchControls = 'auto',
  touchConfig = null,
  onTouchDirectionModeChange = null,
  onEngineReady,
  onErrorDismiss,
}) => {
  const canvasClass = classNameProp || 'pixos';
  // Canvas
  const ref = useRef();
  const hudRef = useRef();
  const fileRef = useRef();
  const mmRef = useRef();
  const containerRef = useRef(null);

  const engineRef = useRef(null);
  const onEngineReadyRef = useRef(onEngineReady);
  onEngineReadyRef.current = onEngineReady;
  const spritzProviderRef = useRef(SpritzProvider);
  spritzProviderRef.current = SpritzProvider;

  const [error, setError] = useState(null);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [bootState, setBootState] = useState({
    ready: false,
    label: 'Preparing game engine…',
    percent: 12,
  });
  const [engineInstance, setEngineInstance] = useState(null);
  const [manifestTheme, setManifestTheme] = useState(() => manifest?.theme || null);
  const [hasTouched, setHasTouched] = useState(false);

  // Track responsive breakpoints & coarse pointer changes without per-pixel re-renders (CJ-06)
  const [viewportFlags, setViewportFlags] = useState(() => ({
    isNarrowViewport: matchMediaQuery(
      NARROW_VIEWPORT_QUERY,
      typeof window !== 'undefined' && window.innerWidth <= 900
    ),
    isNarrowMobile: matchMediaQuery(
      NARROW_MOBILE_QUERY,
      typeof window !== 'undefined' && window.innerWidth <= 768
    ),
    isShortLandscape: matchMediaQuery(
      SHORT_LANDSCAPE_QUERY,
      typeof window !== 'undefined' && window.innerHeight <= 500 && window.innerWidth <= 1024
    ),
    isCoarsePointer: matchMediaQuery(COARSE_POINTER_QUERY, false),
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const onFirstTouch = e => {
      if (e.type === 'touchstart' || e.pointerType === 'touch') {
        setHasTouched(true);
        window.removeEventListener('touchstart', onFirstTouch);
        window.removeEventListener('pointerdown', onFirstTouch);
      }
    };
    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    window.addEventListener('pointerdown', onFirstTouch, { passive: true });

    const cleanups = [
      () => {
        window.removeEventListener('touchstart', onFirstTouch);
        window.removeEventListener('pointerdown', onFirstTouch);
      },
    ];

    if (typeof window.matchMedia === 'function') {
      const queries = [
        ['isNarrowViewport', NARROW_VIEWPORT_QUERY],
        ['isNarrowMobile', NARROW_MOBILE_QUERY],
        ['isShortLandscape', SHORT_LANDSCAPE_QUERY],
        ['isCoarsePointer', COARSE_POINTER_QUERY],
      ];
      for (const [key, query] of queries) {
        const mql = window.matchMedia(query);
        const onChange = e =>
          setViewportFlags(prev =>
            prev[key] === e.matches ? prev : { ...prev, [key]: e.matches }
          );
        setViewportFlags(prev =>
          prev[key] === mql.matches ? prev : { ...prev, [key]: mql.matches }
        );
        if (typeof mql.addEventListener === 'function') {
          mql.addEventListener('change', onChange);
          cleanups.push(() => mql.removeEventListener('change', onChange));
        } else if (typeof mql.addListener === 'function') {
          mql.addListener(onChange);
          cleanups.push(() => mql.removeListener?.(onChange));
        }
      }
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let engine = null;
    let resizeObserver = null;
    let resizeRafId = null;
    let readyRafId = null;

    const scheduleResize = () => {
      if (cancelled || !engine?.handleResize) return;
      if (resizeRafId !== null) return;
      const run = () => {
        resizeRafId = null;
        if (!cancelled && engine?.handleResize) {
          engine.handleResize();
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        resizeRafId = requestAnimationFrame(run);
      } else {
        run();
      }
    };

    /**
     * load fonts (best-effort — never block WebGL initialization if a font file is missing).
     * @returns {Promise<void>}
     */
    async function loadFonts() {
      if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
        return;
      }
      const candidates = [
        fontUrl ? new FontFace('minecraftia', `url(${fontUrl})`) : null,
        minecraftia,
        new FontFace('minecraftia', 'url(./pixospritz/font/minecraftia.ttf)'),
      ].filter(Boolean);

      for (const face of candidates) {
        try {
          await face.load();
          document.fonts.add(face);
          return;
        } catch {
          // Try next candidate path
        }
      }
      debug('WebGLView', 'minecraftia font unavailable, using monospace fallback.');
    }

    const boot = async () => {
      try {
        // setup canvases
        const canvas = ref.current;
        const hud = hudRef.current;
        const mipmap = mmRef.current;
        const fileUpload = fileRef.current;
        const container = containerRef.current;

        if (!canvas || !hud) return;

        // Webgl Engine (6-arg signature: canvas, hudCanvas, mipmap, fileUpload, width, height)
        engine = new glEngine(canvas, hud, mipmap, fileUpload, width, height);
        engineRef.current = engine;

        // Pass manifest / archive inputs
        engine.manifestUrl = manifest;
        engine.gameFile = zipData || null;
        engine.preValidatedArchive = preValidatedArchive || null;

        // Connect error handler & live boot progress stages
        engine.triggerError = err => {
          debugError('WebGLView', 'Engine Triggered Error:', err);
          setError(err);
        };
        engine.onBootProgress = info => {
          if (!cancelled && info) {
            setBootState({
              ready: false,
              label: info.label || 'Loading…',
              percent: Number.isFinite(info.percent) ? info.percent : 50,
            });
          }
        };

        setBootState({ ready: false, label: 'Starting renderer…', percent: 15 });

        // Kick off font loading without blocking engine boot behind sequential 404s
        await Promise.race([loadFonts(), new Promise(resolve => setTimeout(resolve, 250))]);

        // If the effect was torn down while awaiting, don't start the engine.
        if (cancelled) {
          if (engine) (engine.destroy || engine.close).call(engine);
          return;
        }

        // Initialize Spritz
        await engine.init(SpritzProvider);

        if (cancelled) {
          if (engine) (engine.destroy || engine.close).call(engine);
          return;
        }

        // Sync WebGL & HUD backing buffers to the actual rendered container size immediately
        engine.handleResize?.();
        scheduleResize();

        // Create ResizeObserver for proper canvas & container resize handling
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            scheduleResize();
          });
          if (container) resizeObserver.observe(container);
          resizeObserver.observe(canvas);
          resizeObserver.observe(hud);
        }

        // Also react to window resize, iOS visualViewport changes, orientation changes, and fullscreen transitions
        if (typeof window !== 'undefined') {
          window.addEventListener('resize', scheduleResize);
          window.addEventListener('orientationchange', scheduleResize);
          window.visualViewport?.addEventListener?.('resize', scheduleResize);
        }
        if (typeof document !== 'undefined') {
          document.addEventListener('fullscreenchange', scheduleResize);
          document.addEventListener('webkitfullscreenchange', scheduleResize);
        }

        setEngineInstance(engine);
        onEngineReadyRef.current?.(engine);

        // render loop
        setManifestTheme(
          engine?.spritz?.manifest?.theme ||
            SpritzProvider?.spritz?.manifest?.theme ||
            manifest?.theme ||
            null
        );
        engine.render();
        const markReady = () => {
          readyRafId = null;
          if (!cancelled) {
            setBootState({ ready: true, label: 'Ready', percent: 100 });
          }
        };
        if (typeof requestAnimationFrame === 'function') {
          readyRafId = requestAnimationFrame(markReady);
        } else {
          markReady();
        }
      } catch (e) {
        debugError('WebGLView', 'WebGLView initialization error:', e);
        setError(e);
      }
    };

    boot();

    // cleanup
    return () => {
      cancelled = true;
      if (resizeRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(resizeRafId);
      }
      if (readyRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(readyRafId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', scheduleResize);
        window.removeEventListener('orientationchange', scheduleResize);
        window.visualViewport?.removeEventListener?.('resize', scheduleResize);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('fullscreenchange', scheduleResize);
        document.removeEventListener('webkitfullscreenchange', scheduleResize);
      }

      setEngineInstance(null);
      if (engine) {
        if (typeof engine.destroy === 'function') engine.destroy();
        else engine.close();
      }
    };
  }, [SpritzProvider, manifest, zipData, preValidatedArchive, fontUrl, width, height, bootAttempt]);

  // Keep the error panel after all hooks so changing error state never changes
  // the number or order of hooks rendered by this component.
  if (error) {
    return (
      <div
        role="alert"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: '#0a0a12',
          color: '#f0f0f5',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
          textAlign: 'center',
          zIndex: 1000,
        }}
      >
        <div>
          <h3 style={{ margin: '0 0 8px 0', color: '#ef4444' }}>Engine Error</h3>
          <p style={{ margin: 0, color: '#a0a0b0', fontSize: 14 }}>{error.message}</p>
        </div>
        <button
          onClick={() => {
            setError(null);
            if (typeof onErrorDismiss === 'function') {
              onErrorDismiss(error);
            } else {
              setBootAttempt(n => n + 1);
            }
          }}
          style={{
            padding: '8px 16px',
            background: '#ececf1',
            color: '#0a0a12',
            border: 'none',
            borderRadius: 4,
            cursor: 'pointer',
            fontWeight: 600,
          }}
          aria-label="Dismiss error"
        >
          Dismiss
        </button>
      </div>
    );
  }

  const internalWidth = Number(width) > 0 ? Number(width) : 1280;
  const internalHeight = Number(height) > 0 ? Number(height) : 720;
  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0));
  const autoTouch = shouldAutoEnableTouchControls({
    ...viewportFlags,
    isTouchDevice,
    hasTouched,
  });
  const touchControlsActive =
    typeof showTouchControls === 'boolean' ? showTouchControls : autoTouch;

  const activeThemeVars = themeToCssVars(manifestTheme || manifest?.theme);

  return (
    <div
      style={{
        ...activeThemeVars,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 'auto',
        marginRight: 'auto',
      }}
    >
      <div
        ref={containerRef}
        style={{
          position: 'relative',
          padding: 0,
          background: 'var(--color-bg, #0a0a0f)',
          width: '100%',
          height: '100%',
          maxWidth: '100%',
          maxHeight: '100%',
        }}
        tabIndex={0}
      >
        {/* Game */}
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
          {/* // WEBGL - For 3D Rendering */}
          <canvas
            style={{
              position: 'absolute',
              zIndex: 1,
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              touchAction: 'none',
            }}
            ref={ref}
            width={internalWidth}
            height={internalHeight}
            className={canvasClass}
          />
          {/* HUD - For Dialogue / Menus / Overlays */}
          <canvas
            style={{
              position: 'absolute',
              zIndex: 2,
              top: 0,
              left: 0,
              background: 'none',
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              touchAction: 'none', // Prevent browser gestures
              cursor: 'pointer',
            }}
            ref={hudRef}
            width={internalWidth}
            height={internalHeight}
            className={canvasClass}
          />
          {/* MIPMAP - For Sprite Text / Speech / Titles */}
          <canvas style={{ display: 'none' }} ref={mmRef} width={256} height={256} />
          {!bootState.ready && !error && (
            <div className="pixos-boot-overlay" role="status" aria-live="polite">
              <div className="pixos-boot-card">
                <div className="pixos-boot-title">
                  {gameTitle ||
                    manifestData?.title ||
                    (manifest && typeof manifest === 'object' ? manifest.title : '') ||
                    'PixoSpritz'}
                </div>
                <div className="pixos-boot-bar">
                  <div
                    className="pixos-boot-bar-fill"
                    style={{ width: `${Math.max(8, Math.min(100, bootState.percent || 12))}%` }}
                  />
                </div>
                <div className="pixos-boot-stage">{bootState.label}</div>
              </div>
            </div>
          )}
          <TacticalHudOverlay
            engine={engineInstance}
            containerRef={containerRef}
            renderDialogue
            controlsHint={controlsHint}
            theme={manifestTheme || manifest?.theme || engineInstance?.spritz?.manifest?.theme}
            hudLayout={manifest?.hud || engineInstance?.spritz?.manifest?.hud || null}
            manifest={
              manifestData ||
              engineInstance?.spritz?.manifest ||
              (manifest && typeof manifest === 'object' ? manifest : null)
            }
            touchConfig={(() => {
              const manifestTouch =
                manifest?.controls?.touch ||
                engineInstance?.spritz?.manifest?.controls?.touch ||
                manifest?.hud?.touchControls ||
                null;
              if (!manifestTouch && !touchConfig) return null;
              return {
                ...(manifestTouch && typeof manifestTouch === 'object' ? manifestTouch : {}),
                ...(touchConfig && typeof touchConfig === 'object' ? touchConfig : {}),
              };
            })()}
            onTouchDirectionModeChange={onTouchDirectionModeChange}
            showTouchControls={touchControlsActive}
          />
        </div>
      </div>
      <div>
        <input type="file" ref={fileRef} accept=".pxz,.zip" hidden />
      </div>
    </div>
  );
};

export default WebGLView;
