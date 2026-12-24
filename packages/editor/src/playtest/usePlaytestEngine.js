/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect } from 'react';
import JSZip from 'jszip';
import { minecraftia } from 'pixospritz-core/engine/core/hud/index.js';
import { normalizePointerEvent } from 'pixospritz-core/engine/core/input/normalizePointerEvent.js';
import { createLiveZipAdapter, readPackageText } from './sceneTestZipAdapter.js';

/**
 * Best-effort loads the canonical minecraftia HUD font (matching Console WebGLView).
 * @returns {Promise<void>}
 */
async function loadHudFont() {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return;
  }
  const candidates = [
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
      // try next candidate
    }
  }
}

/**
 * Parses a JSON file from the package with a clear file-labeled error.
 * @param {string|null} rawText
 * @param {string} fileLabel
 */
function parseJsonFile(rawText, fileLabel) {
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch (err) {
    throw new Error(`Invalid JSON in ${fileLabel}: ${err?.message || err}`);
  }
}

/**
 * Owns the Studio playtest `GLEngine` + `SpritzPlayer` lifecycle:
 * live ZIP adapter setup, manifest/map loading, Play-from-Here spawn override,
 * native pointer/touch wiring, rAF-coalesced ResizeObserver, and deterministic teardown.
 *
 * @param {object} options
 */
export function usePlaytestEngine({
  canvasRef,
  hudRef,
  mipmapRef,
  fileRef,
  zipRef,
  engineRef,
  playerRef,
  runtimeZipRef,
  disposeRef,
  spawnOverrideRef,
  onErrorRef,
  activeMapId,
  activeMode,
  mapId,
  mode,
  effectiveModeFromState,
  scope,
  hasZip,
  runKey,
  setStatus,
  setError,
  setEngineInstance,
  setAspectPreset,
  setManifestMeta,
}) {
  useEffect(() => {
    let cancelled = false;
    let errored = false;
    let resizeObserver = null;
    let localEngine = null;
    let disposed = false;
    const hudElForCleanup = hudRef.current;

    const onPointerEvent = e => {
      try {
        const hudCanvas = hudRef.current;
        const adjusted = normalizePointerEvent(e, hudCanvas);
        if (adjusted && playerRef.current?.onTouchEvent) {
          playerRef.current.onTouchEvent(adjusted);
        }
      } catch {
        // swallow until engine initialized
      }
    };

    const teardownLocalEngine = () => {
      if (disposed) return;
      disposed = true;
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (hudElForCleanup) {
        hudElForCleanup.removeEventListener('touchstart', onPointerEvent);
        hudElForCleanup.removeEventListener('touchmove', onPointerEvent);
        hudElForCleanup.removeEventListener('touchend', onPointerEvent);
        hudElForCleanup.removeEventListener('touchcancel', onPointerEvent);
        hudElForCleanup.removeEventListener('mousedown', onPointerEvent);
        hudElForCleanup.removeEventListener('mouseup', onPointerEvent);
        hudElForCleanup.removeEventListener('mousemove', onPointerEvent);
      }
      playerRef.current = null;
      if (localEngine) {
        try {
          if (localEngine.requestId) {
            cancelAnimationFrame(localEngine.requestId);
            localEngine.requestId = null;
          }
          if (typeof localEngine.destroy === 'function') {
            localEngine.destroy();
          } else {
            localEngine.close?.();
          }
        } catch (err) {
          console.warn('SceneTest engine teardown failed:', err);
        }
        if (engineRef.current === localEngine) {
          engineRef.current = null;
        }
        localEngine = null;
      }
    };

    async function init() {
      try {
        setStatus('loading');
        setEngineInstance(null);
        window.dispatchEvent(new CustomEvent('pixos:hud-reset'));

        const currentZip = zipRef.current;
        if (!currentZip) {
          throw new Error('Open a package before testing a scene or game.');
        }

        const canvas = canvasRef.current;
        if (!canvas) throw new Error('Canvas not available');

        const [{ default: GLEngine }, { default: SpritzPlayer }] = await Promise.all([
          import('pixospritz-core/engine/core/index.js'),
          import('pixospritz-core/spritz/player.js'),
          loadHudFont(),
        ]);

        if (cancelled) return;

        const width = canvas.clientWidth || canvas.width || 1280;
        const height = canvas.clientHeight || canvas.height || 720;
        canvas.width = width;
        canvas.height = height;
        const hudCanvas = hudRef.current;
        if (hudCanvas) {
          hudCanvas.width = width;
          hudCanvas.height = height;
        }
        const fileInput = fileRef.current;

        const engine = new GLEngine(canvas, hudCanvas, mipmapRef.current, fileInput, width, height);
        localEngine = engine;
        engineRef.current = engine;
        engine.triggerError = err => {
          console.error('SceneTest engine error:', err);
          errored = true;
          if (!cancelled) {
            setError(err?.message || String(err));
            setStatus('error');
            onErrorRef.current?.(err);
          }
        };

        const player = new SpritzPlayer();
        playerRef.current = player;

        const currentZipForAdapter = zipRef.current;
        let runtimeZip = createLiveZipAdapter(currentZipForAdapter);
        if (
          !runtimeZip &&
          currentZipForAdapter &&
          typeof currentZipForAdapter.file !== 'function'
        ) {
          if (typeof currentZipForAdapter.exportUint8Array === 'function') {
            const bytes = await currentZipForAdapter.exportUint8Array();
            runtimeZip = await JSZip.loadAsync(bytes);
          } else if (typeof currentZipForAdapter.exportBlob === 'function') {
            const blob = await currentZipForAdapter.exportBlob();
            runtimeZip = await JSZip.loadAsync(await blob.arrayBuffer());
          }
        }
        if (!runtimeZip) runtimeZip = currentZipForAdapter;
        if (cancelled) {
          teardownLocalEngine();
          return;
        }
        runtimeZipRef.current = runtimeZip;

        let parsedManifestDoc = null;
        try {
          const manifestText = await readPackageText(runtimeZip, 'manifest.json');
          if (manifestText) {
            parsedManifestDoc = JSON.parse(manifestText);
            const mapList = (parsedManifestDoc.maps || [])
              .map(m => (typeof m === 'string' ? m : m?.id || m?.name))
              .filter(Boolean);
            const modeList = (parsedManifestDoc.modes || [])
              .map(m => (typeof m === 'string' ? m : m?.id || m?.name))
              .filter(Boolean);
            if (!cancelled) {
              const res = parsedManifestDoc.settings?.resolution;
              if (Array.isArray(res) && Number(res[0]) > 0 && Number(res[1]) > 0) {
                const ratio = Number(res[0]) / Number(res[1]);
                if (Math.abs(ratio - 16 / 9) < 0.08) setAspectPreset('16:9');
                else if (Math.abs(ratio - 16 / 10) < 0.08) setAspectPreset('16:10');
                else if (Math.abs(ratio - 4 / 3) < 0.08) setAspectPreset('4:3');
              }
              setManifestMeta({
                maps: mapList,
                modes: modeList,
                theme: parsedManifestDoc.theme || null,
                hud: parsedManifestDoc.hud || null,
              });
            }
          }
        } catch {
          // Optional manifest metadata for switcher / theme
        }

        if (cancelled) {
          teardownLocalEngine();
          return;
        }

        const effectiveMapId = activeMapId || mapId;
        const effectiveMode = effectiveModeFromState;

        if (runtimeZip && scope === 'game') {
          const manifestText = parsedManifestDoc
            ? null
            : await readPackageText(runtimeZip, 'manifest.json');
          const rawManifest = parsedManifestDoc || parseJsonFile(manifestText, 'manifest.json');
          if (!rawManifest) throw new Error('Package has no root manifest.json');
          const manifest = SpritzPlayer.prepareManifest(rawManifest).manifest;
          player.bundleGame = { zip: runtimeZip, manifest };
        } else if (runtimeZip && effectiveMapId) {
          const mapPath = `maps/${effectiveMapId}/map.json`;
          const cellsPath = `maps/${effectiveMapId}/cells.json`;
          const mapText = await readPackageText(runtimeZip, mapPath);
          if (!mapText) throw new Error(`Map not found: ${mapPath}`);
          const cellsText = await readPackageText(runtimeZip, cellsPath);

          const mapJson = parseJsonFile(mapText, mapPath);
          if (mapJson && effectiveMode) mapJson.mode = effectiveMode;
          const cellsJson = parseJsonFile(cellsText, cellsPath);
          if (parsedManifestDoc) {
            player.manifest = parsedManifestDoc;
          }
          player.bundleZip = runtimeZip;
          player.bundleMap = { id: effectiveMapId, mapJson, cellsJson };
        }

        if (cancelled) {
          teardownLocalEngine();
          return;
        }

        setStatus('starting');
        await engine.init(player);

        if (cancelled || errored) {
          teardownLocalEngine();
          return;
        }

        // Play-from-Here: spawn avatar at selected cell if spawnOverride was provided
        const activeSpawn = spawnOverrideRef.current;
        if (activeSpawn && typeof activeSpawn.x === 'number' && typeof activeSpawn.y === 'number') {
          const world = engine.spritz?.world;
          const zone = world?.currentZone;
          const avatar =
            zone?.avatar ||
            world?.spriteDict?.['avatar'] ||
            zone?.getSpriteById?.('avatar') ||
            zone?.spriteList?.find(s => s?.bindCamera) ||
            zone?.spriteList?.[0];
          if (avatar?.pos) {
            avatar.pos.x = activeSpawn.x;
            avatar.pos.y = activeSpawn.y;
            const hz = activeSpawn.z ?? zone?.getHeight?.(activeSpawn.x, activeSpawn.y);
            if (typeof hz === 'number' && !Number.isNaN(hz)) avatar.pos.z = hz;
            engine.renderManager?.camera?.setTarget?.({
              x: avatar.pos.x,
              y: avatar.pos.y,
              z: avatar.pos.z,
            });
          }
        }

        if (hudCanvas) {
          hudCanvas.addEventListener('touchstart', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('touchmove', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('touchend', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('touchcancel', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('mousedown', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('mouseup', onPointerEvent, { passive: false });
          hudCanvas.addEventListener('mousemove', onPointerEvent, { passive: false });
        }

        engine.handleResize?.();
        requestAnimationFrame(() => {
          if (!cancelled && !disposed) engine.handleResize?.();
        });
        if (typeof ResizeObserver !== 'undefined') {
          let resizeRaf = null;
          resizeObserver = new ResizeObserver(() => {
            if (resizeRaf != null) return;
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = null;
              if (!cancelled && !disposed) engine.handleResize?.();
            });
          });
          resizeObserver.observe(canvas);
          if (hudCanvas) resizeObserver.observe(hudCanvas);
        }
        setEngineInstance(engine);
        engine.render();
        hudCanvas?.focus?.();
        setStatus('running');
        window.dispatchEvent(new CustomEvent('px:scene-test-rendered'));

        disposeRef.current = teardownLocalEngine;
      } catch (e) {
        console.error('SceneTest failed:', e);
        teardownLocalEngine();
        if (!cancelled) {
          setEngineInstance(null);
          setError(e?.message || String(e));
          setStatus('error');
          onErrorRef.current?.(e);
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      teardownLocalEngine();
      disposeRef.current = null;
      runtimeZipRef.current = null;
      setEngineInstance(null);
      window.dispatchEvent(new CustomEvent('pixos:hud-reset'));
    };
  }, [
    activeMapId,
    activeMode,
    canvasRef,
    disposeRef,
    effectiveModeFromState,
    engineRef,
    fileRef,
    hasZip,
    hudRef,
    mapId,
    mipmapRef,
    mode,
    onErrorRef,
    playerRef,
    runKey,
    runtimeZipRef,
    scope,
    setAspectPreset,
    setEngineInstance,
    setError,
    setManifestMeta,
    setStatus,
    spawnOverrideRef,
    zipRef,
  ]);
}
