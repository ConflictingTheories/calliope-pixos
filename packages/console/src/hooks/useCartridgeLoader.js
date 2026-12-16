/**
 * @fileoverview React hook and helpers for fetching, validating, and mounting
 * `.pxz` cartridges and manifest URLs in the PixoSpritz Console player.
 */
import { useState, useRef, useCallback } from 'react';
import SpritzPlayer from '@Spritz/player.js';
import {
  DEFAULT_VIEWPORT,
  resolveViewportDimensions as resolveSharedViewport,
} from 'pixospritz-specs/viewport';
import { resolvePackageAssetUrl } from '../manifest-url.js';

const PLAYABLE_CARTRIDGE_RE = /\.(pxz|zip)(\?.*|#.*)?$/i;
const PIXOPACK_EXT_RE = /\.pxpack$/i;

/** Lifecycle phases for cartridge loading and validation. */
export const PHASE = Object.freeze({
  IDLE: 'idle',
  FETCHING: 'fetching',
  VALIDATING: 'validating',
  READY: 'ready',
  ERROR: 'error',
});

/** MIME type for PixoSpritz `.pxz` cartridge archives. */
export const SPRITZ_MIME = 'application/x-pixospritz+zip';

/**
 * Returns `true` if `url` points to a playable `.pxz` or `.zip` archive.
 * @param {string} url
 * @returns {boolean}
 */
export function isPlayableCartridgeUrl(url) {
  return PLAYABLE_CARTRIDGE_RE.test(String(url || '').trim());
}

/**
 * Returns `true` if `filename` has a `.pxpack` asset pack extension.
 * @param {string} filename
 * @returns {boolean}
 */
export function isPixoPackFile(filename) {
  return PIXOPACK_EXT_RE.test(String(filename || '').trim());
}

/**
 * Resolves the render viewport dimensions for a manifest using the shared specs rule.
 * @param {object|null|undefined} manifest
 * @returns {{ width: number, height: number }}
 */
export function resolveViewportDimensions(manifest) {
  return resolveSharedViewport(manifest);
}

/**
 * Extracts the trailing filename from a POSIX or Windows path.
 * @param {string} filePath
 * @returns {string}
 */
export function basenameOf(filePath) {
  return (
    String(filePath || 'game.pxz')
      .split(/[\\/]/)
      .pop() || 'game.pxz'
  );
}

/**
 * Fetches with progress.
 * @param {string} url - URL.
 * @param {Function} onProgress - On progress.
 * @param {boolean} [asBinary] - As binary.
 * @returns {Promise<*>}
 */
async function fetchWithProgress(url, onProgress, asBinary = false) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed: ${res.status} ${res.statusText}`);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      `Expected ${asBinary ? 'a .pxz archive' : 'JSON manifest'} at "${url}", but received HTML (404/fallback).`
    );
  }
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || typeof res.body.getReader !== 'function') {
    return asBinary ? res.arrayBuffer() : res.text();
  }
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(total > 0 ? Math.min(99, Math.round((received / total) * 100)) : null);
  }
  const blob = new Blob(chunks);
  return asBinary ? blob.arrayBuffer() : blob.text();
}

/**
 * Manages cartridge/manifest loading state, streaming progress, validation, and error reporting.
 *
 * @param {{ engineRef: import('react').MutableRefObject<any> }} options
 * @returns {Record<string, any>}
 */
export function useCartridgeLoader({ engineRef }) {
  const [phase, setPhase] = useState(PHASE.IDLE);
  const [progress, setProgress] = useState(null);
  const [problem, setProblem] = useState(null);
  const [manifestUrl, setManifestUrl] = useState(null);
  const [activePxzUrl, setActivePxzUrl] = useState(null);
  const [activeManifest, setActiveManifest] = useState(null);
  const [manifestOk, setManifestOk] = useState(false);
  const [gameFile, setGameFile] = useState(null);
  const [preValidatedArchive, setPreValidatedArchive] = useState(null);
  const [gameTitle, setGameTitle] = useState('');
  const [viewport, setViewport] = useState(() => ({ ...DEFAULT_VIEWPORT }));
  const requestId = useRef(0);

  const showError = useCallback((error, code = 'LOAD_FAILED') => {
    setProblem({
      code: error.code || code,
      message: error.message || String(error),
      issues: error.issues,
    });
    setPhase(PHASE.ERROR);
  }, []);

  const loadManifest = useCallback(
    async rawUrl => {
      const url = rawUrl.trim();
      if (!url) return;
      const currentRequest = ++requestId.current;
      engineRef.current = null;
      setProblem(null);
      setGameFile(null);
      setPreValidatedArchive(null);
      setActivePxzUrl(null);
      setPhase(PHASE.FETCHING);
      setProgress(null);
      try {
        const text = await fetchWithProgress(resolvePackageAssetUrl(url), value => {
          if (requestId.current === currentRequest) setProgress(value);
        });
        if (requestId.current !== currentRequest) return;
        let manifest;
        try {
          manifest = JSON.parse(text);
        } catch (error) {
          error.code = 'BAD_JSON';
          error.message = `Manifest is not valid JSON: ${error.message}`;
          throw error;
        }
        setPhase(PHASE.VALIDATING);
        const prepared = SpritzPlayer.prepareManifest(manifest);
        if (requestId.current !== currentRequest) return;
        setManifestUrl(url);
        setActiveManifest(prepared.manifest);
        setGameTitle(prepared.manifest.title || url);
        setViewport(resolveViewportDimensions(prepared.manifest));
        setManifestOk(true);
        setProgress(100);
        setPhase(PHASE.READY);
      } catch (error) {
        if (requestId.current === currentRequest) showError(error);
      }
    },
    [engineRef, showError]
  );

  const loadPackage = useCallback(
    async (file, sourceUrl = null) => {
      if (!file) return;
      const currentRequest = ++requestId.current;
      engineRef.current = null;
      setProblem(null);
      setActivePxzUrl(sourceUrl || null);
      setPhase(PHASE.VALIDATING);
      setProgress(null);
      try {
        const report = await SpritzPlayer.inspectArchive(await file.arrayBuffer());
        if (requestId.current !== currentRequest) return;
        if (!report.valid) {
          const errors = (report.issues || []).filter(issue => issue.severity === 'error');
          const error = new Error(
            errors[0]?.message || 'This archive is not a valid PixoSpritz game package.'
          );
          error.code = 'INVALID_PACKAGE';
          error.issues = report.issues;
          throw error;
        }
        setManifestUrl(null);
        setGameFile(file);
        setPreValidatedArchive(
          report.zip && report.manifest ? { zip: report.zip, manifest: report.manifest } : null
        );
        setActiveManifest(report.manifest || null);
        setGameTitle(report.title || file.name);
        if (report.manifest) {
          setViewport(resolveViewportDimensions(report.manifest));
        }
        setManifestOk(true);
        setPhase(PHASE.READY);
      } catch (error) {
        if (requestId.current === currentRequest) showError(error, 'INVALID_PACKAGE');
      }
    },
    [engineRef, showError]
  );

  const loadRemotePackage = useCallback(
    async rawUrl => {
      const url = rawUrl.trim();
      if (!url) return;
      const currentRequest = ++requestId.current;
      setProblem(null);
      setActivePxzUrl(url);
      setPhase(PHASE.FETCHING);
      setProgress(null);
      try {
        const buffer = await fetchWithProgress(
          resolvePackageAssetUrl(url),
          value => {
            if (requestId.current === currentRequest) setProgress(value);
          },
          true
        );
        if (requestId.current !== currentRequest) return;
        const file = new File([buffer], basenameOf(url), {
          type: SPRITZ_MIME,
          lastModified: Date.now(),
        });
        await loadPackage(file, url);
      } catch (error) {
        if (requestId.current === currentRequest) showError(error, 'PACKAGE_FETCH_FAILED');
      }
    },
    [loadPackage, showError]
  );

  const loadLocalPath = useCallback(
    async filePath => {
      const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!desktop?.readLocalFile || !filePath) return;
      if (isPixoPackFile(filePath)) {
        showError(
          new Error(
            `"${basenameOf(filePath)}" is a PixoPack (.pxpack) asset pack for PixoSpritz Studio, not a playable .pxz game cartridge.`
          ),
          'PIXOPACK_NOT_PLAYABLE'
        );
        return;
      }
      const currentRequest = ++requestId.current;
      engineRef.current = null;
      setProblem(null);
      setPhase(PHASE.FETCHING);
      setProgress(null);
      try {
        const bytes = await desktop.readLocalFile(filePath);
        if (requestId.current !== currentRequest) return;
        const file = new File([bytes], basenameOf(filePath), {
          type: SPRITZ_MIME,
          lastModified: Date.now(),
        });
        await loadPackage(file);
      } catch (error) {
        if (requestId.current === currentRequest) showError(error, 'DESKTOP_READ_FAILED');
      }
    },
    [loadPackage, showError]
  );

  const resetCartridge = useCallback(() => {
    requestId.current += 1;
    engineRef.current = null;
    setProblem(null);
    setManifestUrl(null);
    setActivePxzUrl(null);
    setActiveManifest(null);
    setManifestOk(false);
    setGameFile(null);
    setPreValidatedArchive(null);
    setGameTitle('');
    setViewport(DEFAULT_VIEWPORT);
    setProgress(null);
    setPhase(PHASE.READY);
  }, [engineRef]);

  return {
    phase,
    setPhase,
    progress,
    problem,
    manifestUrl,
    activePxzUrl,
    activeManifest,
    manifestOk,
    gameFile,
    preValidatedArchive,
    gameTitle,
    viewport,
    requestId,
    loadManifest,
    loadPackage,
    loadRemotePackage,
    loadLocalPath,
    resetCartridge,
  };
}
