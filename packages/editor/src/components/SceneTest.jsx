/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useState, useEffect, useRef } from 'react';

/**
 * SceneTest: load a scene and play it, like Unity's Play mode.
 *
 * - Takes a map ID and optional mode
 * - Creates an isolated engine instance
 * - Runs the game loop
 * - Exit returns to editor
 */

export default function SceneTest({ mapId, mode, zip, onClose, onError }) {
  const canvasRef = useRef(null);
  const hudRef = useRef(null);
  const mipmapRef = useRef(null);
  const gamepadRef = useRef(null);
  const fileRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const engineRef = useRef(null);
  const disposeRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        setStatus('loading');

        const canvas = canvasRef.current;
        if (!canvas) throw new Error('Canvas not available');

        // Engine + player are imported dynamically so they stay out of the
        // core editor bundle (matches SpritzPlayer.mountBundle).
        const [{ default: GLEngine }, { default: SpritzPlayer }] = await Promise.all([
          import('pixospritz-core/engine/core/index.js'),
          import('pixospritz-core/spritz/player.js'),
        ]);

        if (cancelled) return;

        const width = canvas.width;
        const height = canvas.height;
        const hudCanvas = hudRef.current;
        const gamepadCanvas = gamepadRef.current;
        const fileInput = fileRef.current;

        // Isolated engine instance bound to the preview canvases.
        const engine = new GLEngine(
          canvas,
          hudCanvas,
          mipmapRef.current,
          gamepadCanvas,
          fileInput,
          width,
          height
        );
        engineRef.current = engine;
        engine.triggerError = err => {
          console.error('SceneTest engine error:', err);
        };

        const player = new SpritzPlayer();

        // If the caller supplied an already-open zip we can play the map
        // directly; otherwise fall back to the player's load-file flow.
        if (zip && mapId) {
          const mapPath = `maps/${mapId}/map.json`;
          const cellsPath = `maps/${mapId}/cells.json`;
          let mapText = null;
          let cellsText = null;

          if (typeof zip.file === 'function') {
            const mapFile = zip.file(mapPath);
            if (!mapFile) throw new Error(`Map not found: ${mapPath}`);
            mapText = await mapFile.async('string');
            const cellsFile = zip.file(cellsPath);
            if (cellsFile) cellsText = await cellsFile.async('string');
          } else if (zip.root || zip.children) {
            // zip.js FileSystem
            const findEntry = (node, target, prefix = '') => {
              for (const child of node?.children || []) {
                const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
                const p = child.fullName?.includes('/') ? child.fullName : parentPath;
                if (p === target || p.endsWith(target)) return child;
                if (child.directory) {
                  const res = findEntry(child, target, parentPath);
                  if (res) return res;
                }
              }
              return null;
            };
            const mapEntry = findEntry(zip.root || zip, mapPath);
            if (!mapEntry) throw new Error(`Map not found: ${mapPath}`);
            mapText = mapEntry.getText ? await mapEntry.getText() : await mapEntry.async('string');
            const cellsEntry = findEntry(zip.root || zip, cellsPath);
            if (cellsEntry) {
              cellsText = cellsEntry.getText
                ? await cellsEntry.getText()
                : await cellsEntry.async('string');
            }
          }

          const mapJson = mapText ? JSON.parse(mapText) : null;
          if (mapJson && mode) mapJson.mode = mode;
          const cellsJson = cellsText ? JSON.parse(cellsText) : null;
          player.bundleZip = zip;
          player.bundleMap = { id: mapId, mapJson, cellsJson };
        }

        // Hook up input (keyboard on window, touch/mouse on the HUD canvas)
        // before starting the loop so controls work immediately.
        const onKey = e => {
          try {
            player.onKeyEvent?.(e);
          } catch (err) {
            /* swallow until initialized */
          }
        };
        const onTouch = e => {
          try {
            player.onTouchEvent?.(e);
          } catch (err) {
            /* swallow until initialized */
          }
        };

        window.addEventListener('keydown', onKey);
        window.addEventListener('keyup', onKey);

        if (hudCanvas) {
          hudCanvas.addEventListener('touchstart', onTouch, { passive: false });
          hudCanvas.addEventListener('touchmove', onTouch, { passive: false });
          hudCanvas.addEventListener('touchend', onTouch, { passive: false });
          hudCanvas.addEventListener('mousedown', onTouch);
          hudCanvas.addEventListener('mouseup', onTouch);
          hudCanvas.addEventListener('mousemove', onTouch);
        }

        setStatus('starting');

        // Initialize the engine with the player. This runs the game loop
        // setup (SpritzBase.init -> world creation -> render loop).
        await engine.init(player);

        if (cancelled) {
          if (engine.requestId) cancelAnimationFrame(engine.requestId);
          engine.close?.();
          return;
        }

        setStatus('running');

        disposeRef.current = () => {
          if (engine.requestId) {
            cancelAnimationFrame(engine.requestId);
            engine.requestId = null;
          }
          window.removeEventListener('keydown', onKey);
          window.removeEventListener('keyup', onKey);
          if (hudCanvas) {
            hudCanvas.removeEventListener('touchstart', onTouch);
            hudCanvas.removeEventListener('touchmove', onTouch);
            hudCanvas.removeEventListener('touchend', onTouch);
            hudCanvas.removeEventListener('mousedown', onTouch);
            hudCanvas.removeEventListener('mouseup', onTouch);
            hudCanvas.removeEventListener('mousemove', onTouch);
          }
          engine.close?.();
        };
      } catch (e) {
        console.error('SceneTest failed:', e);
        setError(e.message);
        setStatus('error');
        onError?.(e);
      }
    }

    init();

    return () => {
      cancelled = true;
      try {
        disposeRef.current?.();
      } catch (e) {
        console.warn('SceneTest cleanup failed:', e);
      }
      disposeRef.current = null;
      engineRef.current = null;
    };
  }, [mapId, mode, zip]);

  return (
    <div className="ps-scene-test">
      <div className="ps-scene-test-header">
        <span className="ps-scene-test-title">
          Testing: {mapId}
          {status === 'running' && <span className="ps-badge ps-badge-live">● LIVE</span>}
          {status === 'loading' && <span className="ps-badge">Loading…</span>}
        </span>
        <button className="ps-btn ps-btn-secondary" onClick={onClose}>
          ⏹ Stop
        </button>
      </div>

      <div className="ps-scene-test-body">
        {status === 'error' ? (
          <div className="ps-scene-test-error">
            <h3>Failed to start scene</h3>
            <p>{error}</p>
            <button className="ps-btn ps-btn-secondary" onClick={onClose}>
              Back to Editor
            </button>
          </div>
        ) : (
          <div
            className="ps-scene-test-stage"
            style={{ position: 'relative', width: 960, height: 600, margin: '0 auto' }}
          >
            <canvas
              ref={canvasRef}
              className="ps-scene-test-canvas"
              width={960}
              height={600}
              style={{ position: 'absolute', top: 0, left: 0 }}
            />
            {/* HUD overlay canvas for dialogue/menus/input */}
            <canvas
              ref={hudRef}
              className="ps-scene-test-canvas ps-scene-test-hud"
              width={960}
              height={600}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                touchAction: 'none',
                cursor: 'pointer',
              }}
            />
            {/* Hidden helpers required by the engine */}
            <canvas ref={mipmapRef} width={256} height={256} style={{ display: 'none' }} />
            <canvas ref={gamepadRef} width={960} height={200} style={{ display: 'none' }} />
            <input ref={fileRef} type="file" hidden />
          </div>
        )}
      </div>

      {status === 'running' && (
        <div className="ps-scene-test-hint">
          Playing <strong>{mapId}</strong> in <strong>{mode || 'default'}</strong> mode. Press{' '}
          <strong>Esc</strong> or click Stop to return to the editor.
        </div>
      )}
    </div>
  );
}
