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
import TacticalHudOverlay from './TacticalHudOverlay.jsx';
//
const WebGLView = ({ width, height, SpritzProvider, class: string, zipData, manifest }) => {
  // Canvas
  const ref = useRef();
  const hudRef = useRef();
  const gamepadRef = useRef();
  const fileRef = useRef();
  const mmRef = useRef();

  const engineRef = useRef(null);

  const [error, setError] = useState(null);

  // keyboard & touch - use wrapper functions to guard against uninitialized engine
  const onKeyEvent = e => {
    try {
      if (SpritzProvider && SpritzProvider.onKeyEvent) SpritzProvider.onKeyEvent(e);
    } catch (err) {
      // swallow until engine initialized
    }
  };

  /**
   * Handles touch/mouse events with proper coordinate transformation.
   * The canvas element may be scaled via CSS to fit the viewport, but its
   * internal resolution (width/height attributes) can differ from the display
   * size (getBoundingClientRect). This function computes the correct canvas
   * coordinates by accounting for the scale difference and any offset.
   */
  const onTouchEvent = e => {
    try {
      const canvas = hudRef.current;
      if (!canvas) {
        if (SpritzProvider && SpritzProvider.onTouchEvent) SpritzProvider.onTouchEvent(e);
        return;
      }

      const rect = canvas.getBoundingClientRect();

      // Handle both mouse and touch events
      let clientX, clientY;
      if (e.touches && e.touches.length > 0) {
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      } else if (e.changedTouches && e.changedTouches.length > 0) {
        clientX = e.changedTouches[0].clientX;
        clientY = e.changedTouches[0].clientY;
      } else {
        clientX = e.clientX;
        clientY = e.clientY;
      }

      // Calculate scale factors between internal canvas size and displayed size
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;

      // Calculate position relative to canvas with proper scaling
      const canvasX = (clientX - rect.left) * scaleX;
      const canvasY = (clientY - rect.top) * scaleY;

      // Create adjusted event with canvas-relative coordinates
      const adjustedEvent = {
        ...e,
        type: e.type,
        clientX: clientX,
        clientY: clientY,
        // Pre-computed canvas coordinates for the engine
        canvasX: canvasX,
        canvasY: canvasY,
        pageX: canvasX + rect.left,
        pageY: canvasY + rect.top,
        _canvasRect: rect,
        _scaleX: scaleX,
        _scaleY: scaleY,
      };

      if (SpritzProvider && SpritzProvider.onTouchEvent) {
        SpritzProvider.onTouchEvent(adjustedEvent);
      }
    } catch (err) {
      console.warn('onTouchEvent error:', err);
    }
  };

  /**
   * Handles touch/mouse events for gamepad canvas with proper coordinate transformation.
   */
  const onGamepadTouchEvent = e => {
    try {
      const canvas = gamepadRef.current;
      if (!canvas) {
        return;
      }

      const rect = canvas.getBoundingClientRect();

      // Handle both mouse and touch events
      let clientX, clientY;
      if (e.touches && e.touches.length > 0) {
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      } else if (e.changedTouches && e.changedTouches.length > 0) {
        clientX = e.changedTouches[0].clientX;
        clientY = e.changedTouches[0].clientY;
      } else {
        clientX = e.clientX;
        clientY = e.clientY;
      }

      // Calculate scale factors between internal canvas size and displayed size
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;

      // Calculate position relative to canvas with proper scaling
      const canvasX = (clientX - rect.left) * scaleX;
      const canvasY = (clientY - rect.top) * scaleY;

      // Create adjusted event with canvas-relative coordinates
      const adjustedEvent = {
        ...e,
        type: e.type,
        clientX: clientX,
        clientY: clientY,
        // Pre-computed canvas coordinates for the engine
        canvasX: canvasX,
        canvasY: canvasY,
        pageX: canvasX + rect.left,
        pageY: canvasY + rect.top,
        _canvasRect: rect,
        _scaleX: scaleX,
        _scaleY: scaleY,
      };

      const activeEngine = engineRef.current;
      if (activeEngine && activeEngine.inputManager && activeEngine.inputManager.gamepad) {
        activeEngine.inputManager.gamepad.listen(adjustedEvent);
      }
    } catch (err) {
      console.warn('onGamepadTouchEvent error:', err);
    }
  };

  // Resize
  const [screenSize, getDimension] = useState({
    dynamicWidth: window.innerWidth,
    dynamicHeight: window.innerHeight,
  });

  // window dimensions
  const setDimension = () => {
    getDimension({
      dynamicWidth: window.innerWidth,
      dynamicHeight: window.innerHeight,
    });
  };

  // load fonts
  async function loadFonts() {
    await minecraftia.load();
    document.fonts.add(minecraftia);
  }

  // Track touch-scroll prevention handlers so they can be removed on cleanup.
  const touchHandlers = useRef([]);

  function stopTouchScrolling(canvas) {
    // Prevent scrolling when touching the canvas
    const handler = function (e) {
      if (e.target === canvas) {
        e.preventDefault();
      }
    };
    document.body.addEventListener('touchstart', handler, { passive: false });
    document.body.addEventListener('touchend', handler, { passive: false });
    document.body.addEventListener('touchmove', handler, { passive: false });
    touchHandlers.current.push({ canvas, handler });
  }

  function removeTouchScrolling() {
    for (const { handler } of touchHandlers.current) {
      document.body.removeEventListener('touchstart', handler);
      document.body.removeEventListener('touchend', handler);
      document.body.removeEventListener('touchmove', handler);
    }
    touchHandlers.current = [];
  }

  useEffect(() => {
    // NOTE: React effects must be synchronous. The engine bootstrap is async,
    // so it lives in an inner function; the effect returns the real cleanup.
    // Returning a Promise here (useEffect(async () => ...)) makes React treat
    // the Promise as the destroy function and throws "destroy is not a function".
    let cancelled = false;
    let engine = null;
    let resizeObserver = null;

    const boot = async () => {
      try {
        // handle resize
        window.addEventListener('resize', setDimension);

        // setup canvases
        const canvas = ref.current;
        const hud = hudRef.current;
        const mipmap = mmRef.current;
        const gamepad = gamepadRef.current;
        const fileUpload = fileRef.current;

        // Webgl Engine
        engine = new glEngine(canvas, hud, mipmap, gamepad, fileUpload, width, height);
        engineRef.current = engine;

        // Pass manifest
        engine.manifestUrl = manifest;
        engine.gameFile = zipData || null;

        // Connect error handler
        engine.triggerError = err => {
          console.error('Engine Triggered Error:', err);
          setError(err);
        };

        // load fonts
        await loadFonts();

        // If the effect was torn down while awaiting, don't start the engine.
        if (cancelled) {
          if (engine) engine.close();
          return;
        }

        // Initialize Spritz
        await engine.init(SpritzProvider);

        if (cancelled) {
          if (engine) engine.close();
          return;
        }

        // Create ResizeObserver for proper canvas resize handling
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(entries => {
            for (const entry of entries) {
              if (entry.target === canvas || entry.target === hud) {
                // Notify engine of resize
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
        // These must be native listeners, not React synthetic events
        if (hud) {
          hud.addEventListener('touchstart', onTouchEvent, { passive: false });
          hud.addEventListener('touchmove', onTouchEvent, { passive: false });
          hud.addEventListener('touchend', onTouchEvent, { passive: false });
          hud.addEventListener('touchcancel', onTouchEvent, { passive: false });
          hud.addEventListener('mousedown', onTouchEvent, { passive: false });
          hud.addEventListener('mouseup', onTouchEvent, { passive: false });
          hud.addEventListener('mousemove', onTouchEvent, { passive: false });
        }

        if (gamepad) {
          gamepad.addEventListener('touchstart', onGamepadTouchEvent, { passive: false });
          gamepad.addEventListener('touchmove', onGamepadTouchEvent, { passive: false });
          gamepad.addEventListener('touchend', onGamepadTouchEvent, { passive: false });
          gamepad.addEventListener('touchcancel', onGamepadTouchEvent, { passive: false });
          gamepad.addEventListener('mousedown', onGamepadTouchEvent, { passive: false });
          gamepad.addEventListener('mouseup', onGamepadTouchEvent, { passive: false });
          gamepad.addEventListener('mousemove', onGamepadTouchEvent, { passive: false });
        }

        // render loop
        engine.render();
      } catch (e) {
        console.error('WebGLView initialization error:', e);
        setError(e);
      }
    };

    boot();

    // cleanup
    return () => {
      cancelled = true;
      removeTouchScrolling();
      window.removeEventListener('resize', setDimension);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }

      // Remove native event listeners
      if (hudRef.current) {
        hudRef.current.removeEventListener('touchstart', onTouchEvent);
        hudRef.current.removeEventListener('touchmove', onTouchEvent);
        hudRef.current.removeEventListener('touchend', onTouchEvent);
        hudRef.current.removeEventListener('touchcancel', onTouchEvent);
        hudRef.current.removeEventListener('mousedown', onTouchEvent);
        hudRef.current.removeEventListener('mouseup', onTouchEvent);
        hudRef.current.removeEventListener('mousemove', onTouchEvent);
      }

      if (gamepadRef.current) {
        gamepadRef.current.removeEventListener('touchstart', onGamepadTouchEvent);
        gamepadRef.current.removeEventListener('touchmove', onGamepadTouchEvent);
        gamepadRef.current.removeEventListener('touchend', onGamepadTouchEvent);
        gamepadRef.current.removeEventListener('touchcancel', onGamepadTouchEvent);
        gamepadRef.current.removeEventListener('mousedown', onGamepadTouchEvent);
        gamepadRef.current.removeEventListener('mouseup', onGamepadTouchEvent);
        gamepadRef.current.removeEventListener('mousemove', onGamepadTouchEvent);
      }

      if (engine) engine.close();
    };
  }, [SpritzProvider, manifest]);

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
          onClick={() => setError(null)}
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
  const showGamepad = screenSize.dynamicWidth <= 900 && isTouchDevice;
  const gamepadHeight = 200;

  return (
    <div
      style={{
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
        style={{
          position: 'relative',
          padding: 0,
          background: 'var(--color-bg, #0a0a0f)',
          width: '100%',
          height: showGamepad ? `calc(100% - ${gamepadHeight + 10}px)` : '100%',
          aspectRatio: `${internalWidth} / ${internalHeight}`,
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
            className={string}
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
            className={string}
          />
          {/* MIPMAP - For Sprite Text / Speech / Titles */}
          <canvas style={{ display: 'none' }} ref={mmRef} width={256} height={256} />
          <TacticalHudOverlay
            renderDialogue={false}
            controlsHint="WASD: Move · E: Interact · Q/R: Rotate Cam · C: Pitch · B: Battle"
          />
        </div>
      </div>
      {/* Gamepad - For controls on Touch / Mobile Only - Positioned BELOW game canvas */}
      <div
        style={{
          display: showGamepad ? 'block' : 'none',
          width: '100%',
          height: `${gamepadHeight}px`,
          marginTop: '10px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <canvas
          style={{
            position: 'absolute',
            zIndex: 5,
            top: 0,
            left: 0,
            background: 'none',
            width: '100%',
            height: '100%',
            display: 'block',
            touchAction: 'none', // Prevent browser gestures and scrolling
          }}
          ref={gamepadRef}
          width={Math.min(900, screenSize.dynamicWidth)}
          height={gamepadHeight}
          className={string}
        />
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
  class: PropTypes.string.isRequired,
  manifest: PropTypes.string,
};

export default WebGLView;
