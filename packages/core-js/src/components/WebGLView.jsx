/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';

import glEngine from '@Engine/core/index.js';
import { minecraftia } from '@Engine/core/hud/index.js';
import { normalizePointerEvent } from '@Engine/core/input/normalizePointerEvent.js';
import { debug } from '@Engine/utils/debug-logger.js';
import TacticalHudOverlay, { themeToCssVars } from './TacticalHudOverlay.jsx';

const NARROW_VIEWPORT_QUERY = '(max-width: 900px)';

/**
 * Renders the WebGLView component.
 * @param {{ width: number, height: number, SpritzProvider: Record<string, any>, className: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
const WebGLView = ({
  width,
  height,
  SpritzProvider,
  className: classNameProp,
  class: legacyClass,
  zipData,
  preValidatedArchive,
  manifest,
  fontUrl,
  controlsHint,
  showTouchControls = 'auto',
  onEngineReady,
  onErrorDismiss,
}) => {
  const canvasClass = classNameProp || legacyClass || 'pixos';
  // Canvas
  const ref = useRef();
  const hudRef = useRef();
  const gamepadRef = useRef();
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
  const [engineInstance, setEngineInstance] = useState(null);
  const [manifestTheme, setManifestTheme] = useState(() => manifest?.theme || null);

  // Only re-render when crossing the 900px responsive breakpoint (CJ-06)
  const [isNarrowViewport, setIsNarrowViewport] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia(NARROW_VIEWPORT_QUERY).matches;
    }
    return window.innerWidth <= 900;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia(NARROW_VIEWPORT_QUERY);
    const onChange = e => setIsNarrowViewport(e.matches);
    setIsNarrowViewport(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener?.(onChange);
    return () => mql.removeListener?.(onChange);
  }, []);

  // keyboard & touch - use wrapper functions to guard against uninitialized engine
  const onKeyEvent = e => {
    try {
      const provider = spritzProviderRef.current;
      if (provider && provider.onKeyEvent) provider.onKeyEvent(e);
    } catch {
      // swallow until engine initialized
    }
  };

  useEffect(() => {
    let cancelled = false;
    let engine = null;
    let resizeObserver = null;

    const onTouchEvent = e => {
      try {
        const canvas = hudRef.current;
        const adjustedEvent = normalizePointerEvent(e, canvas);
        const provider = spritzProviderRef.current;
        if (adjustedEvent && provider && provider.onTouchEvent) {
          provider.onTouchEvent(adjustedEvent);
        }
      } catch (err) {
        debug('WebGLView', 'onTouchEvent error:', err);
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
        new FontFace('minecraftia', 'url(/pixospritz/font/minecraftia.ttf)'),
        new FontFace('minecraftia', 'url(/console/pixospritz/font/minecraftia.ttf)'),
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
        const gamepad = gamepadRef.current;
        const fileUpload = fileRef.current;

        if (!canvas || !hud) return;

        // Webgl Engine
        engine = new glEngine(canvas, hud, mipmap, gamepad, fileUpload, width, height);
        engineRef.current = engine;

        // Pass manifest / archive inputs
        engine.manifestUrl = manifest;
        engine.gameFile = zipData || null;
        engine.preValidatedArchive = preValidatedArchive || null;

        // Connect error handler
        engine.triggerError = err => {
          console.error('Engine Triggered Error:', err);
          setError(err);
        };

        // load fonts
        await loadFonts();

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

        // Create ResizeObserver for proper canvas resize handling
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(entries => {
            for (const entry of entries) {
              if (entry.target === canvas || entry.target === hud) {
                if (engine && engine.handleResize) {
                  engine.handleResize();
                }
              }
            }
          });
          resizeObserver.observe(canvas);
          resizeObserver.observe(hud);
        }

        // Add native event listeners with { passive: false } to allow preventDefault
        const hudEl = hud;
        if (hudEl) {
          hudEl.addEventListener('touchstart', onTouchEvent, { passive: false });
          hudEl.addEventListener('touchmove', onTouchEvent, { passive: false });
          hudEl.addEventListener('touchend', onTouchEvent, { passive: false });
          hudEl.addEventListener('touchcancel', onTouchEvent, { passive: false });
          hudEl.addEventListener('mousedown', onTouchEvent, { passive: false });
          hudEl.addEventListener('mouseup', onTouchEvent, { passive: false });
          hudEl.addEventListener('mousemove', onTouchEvent, { passive: false });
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
      } catch (e) {
        console.error('WebGLView initialization error:', e);
        setError(e);
      }
    };

    const hudEl = hudRef.current;

    boot();

    // cleanup
    return () => {
      cancelled = true;
      if (resizeObserver) {
        resizeObserver.disconnect();
      }

      if (hudEl) {
        hudEl.removeEventListener('touchstart', onTouchEvent);
        hudEl.removeEventListener('touchmove', onTouchEvent);
        hudEl.removeEventListener('touchend', onTouchEvent);
        hudEl.removeEventListener('touchcancel', onTouchEvent);
        hudEl.removeEventListener('mousedown', onTouchEvent);
        hudEl.removeEventListener('mouseup', onTouchEvent);
        hudEl.removeEventListener('mousemove', onTouchEvent);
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
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches));
  const autoTouch = isNarrowViewport && isTouchDevice;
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
        onKeyDownCapture={e => onKeyEvent(e.nativeEvent)}
        onKeyUpCapture={e => onKeyEvent(e.nativeEvent)}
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
          {/* Hidden legacy gamepad canvas kept for InputManager.gamepad compatibility */}
          <canvas style={{ display: 'none' }} ref={gamepadRef} width={320} height={180} />
          <TacticalHudOverlay
            engine={engineInstance}
            containerRef={containerRef}
            renderDialogue
            controlsHint={controlsHint}
            theme={manifestTheme || manifest?.theme || engineInstance?.spritz?.manifest?.theme}
            hudLayout={manifest?.hud || engineInstance?.spritz?.manifest?.hud || null}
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

WebGLView.propTypes = {
  width: PropTypes.number.isRequired,
  height: PropTypes.number.isRequired,
  SpritzProvider: PropTypes.object.isRequired,
  className: PropTypes.string,
  class: PropTypes.string,
  zipData: PropTypes.any,
  preValidatedArchive: PropTypes.shape({
    zip: PropTypes.object,
    manifest: PropTypes.object,
  }),
  manifest: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  fontUrl: PropTypes.string,
  controlsHint: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
  showTouchControls: PropTypes.oneOfType([PropTypes.bool, PropTypes.oneOf(['auto'])]),
  onEngineReady: PropTypes.func,
  onErrorDismiss: PropTypes.func,
};

export default WebGLView;
