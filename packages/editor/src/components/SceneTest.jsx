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
import PropTypes from 'prop-types';
import JSZip from 'jszip';

/**
 * SceneTest: load a scene and play it, like Unity's Play mode.
 *
 * - Takes a map ID and optional mode
 * - Creates an isolated engine instance
 * - Runs the game loop
 * - Exit returns to editor
 */

async function readPackageText(zip, path) {
  const entry = typeof zip?.file === 'function' ? zip.file(path) : null;
  if (entry?.async) return entry.async('string');

  const findEntry = (node, target, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const fullPath = child.fullName?.includes('/') ? child.fullName : parentPath;
      if (fullPath === target || fullPath.endsWith(target)) return child;
      if (child.directory) {
        const found = findEntry(child, target, parentPath);
        if (found) return found;
      }
    }
    return null;
  };
  const fsEntry = findEntry(zip?.root || zip, path);
  if (!fsEntry) return null;
  if (typeof fsEntry.getText === 'function') return fsEntry.getText();
  if (fsEntry.data?.getData) {
    const stream = new TransformStream();
    const text = new Response(stream.readable).text();
    await fsEntry.data.getData(stream.writable);
    return text;
  }
  return null;
}

export default function SceneTest({ mapId, mode, zip, scope = 'scene', onClose, onError }) {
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
          if (!cancelled) {
            setError(err.message || String(err));
            setStatus('error');
            onError?.(err);
          }
        };

        const player = new SpritzPlayer();

        // SpritzPlayer/World expect a JSZip instance (.file/.async), whereas the
        // editor uses a @zip.js/zip.js FS (.exportUint8Array). Materialize a
        // JSZip snapshot of the live editor package when needed.
        let runtimeZip = zip;
        if (zip && typeof zip.file !== 'function') {
          if (typeof zip.exportUint8Array === 'function') {
            const bytes = await zip.exportUint8Array();
            runtimeZip = await JSZip.loadAsync(bytes);
          } else if (typeof zip.exportBlob === 'function') {
            const blob = await zip.exportBlob();
            runtimeZip = await JSZip.loadAsync(await blob.arrayBuffer());
          }
        }

        if (runtimeZip && scope === 'game') {
          const manifestText = await readPackageText(runtimeZip, 'manifest.json');
          if (!manifestText) throw new Error('Package has no root manifest.json');
          const manifest = SpritzPlayer.prepareManifest(JSON.parse(manifestText)).manifest;
          player.bundleGame = { zip: runtimeZip, manifest };
        } else if (runtimeZip && mapId) {
          const mapPath = `maps/${mapId}/map.json`;
          const cellsPath = `maps/${mapId}/cells.json`;
          const mapText = await readPackageText(runtimeZip, mapPath);
          if (!mapText) throw new Error(`Map not found: ${mapPath}`);
          const cellsText = await readPackageText(runtimeZip, cellsPath);

          const mapJson = mapText ? JSON.parse(mapText) : null;
          if (mapJson && mode) mapJson.mode = mode;
          const cellsJson = cellsText ? JSON.parse(cellsText) : null;
          player.bundleZip = runtimeZip;
          player.bundleMap = { id: mapId, mapJson, cellsJson };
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
  }, [mapId, mode, scope, zip]);

  return (
    <div className="ps-scene-test">
      <div className="ps-scene-test-header">
        <span className="ps-scene-test-title">
          Testing: {scope === 'game' ? 'Full game' : mapId}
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
          Playing <strong>{scope === 'game' ? 'all initial game zones' : mapId}</strong>{' '}
          {scope !== 'game' && (
            <>
              in <strong>{mode || 'default'}</strong> mode.{' '}
            </>
          )}
          Press <strong>Esc</strong> or click Stop to return to the editor.
        </div>
      )}
    </div>
  );
}

SceneTest.propTypes = {
  mapId: PropTypes.string,
  mode: PropTypes.string,
  zip: PropTypes.object,
  scope: PropTypes.string,
  onClose: PropTypes.func,
  onError: PropTypes.func,
};
