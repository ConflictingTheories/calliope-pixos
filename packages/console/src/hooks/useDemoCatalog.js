import { useState, useCallback, useMemo } from 'react';
import { resolvePackageAssetUrl } from '../manifestUrl.js';

// Prefer the console's own demo catalog (assembled at dist/demos/catalog.json).
export const DEMO_CATALOG_URLS = [
  '/demos/catalog.json', // Console's own catalog (absolute root path)
  '../demos/catalog.json', // Relative fallback from /console/
  './demos/catalog.json', // Relative fallback from dev server root
];

/**
 * Normalizes a catalog entry URL so `/packages/demos/` paths resolve relative to the console.
 * @param {string} raw - Raw catalog URL string.
 * @returns {string|null}
 */
export function normalizeCatalogUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/packages/demos/')) {
    return `../demos/${trimmed.slice('/packages/demos/'.length)}`;
  }
  return trimmed;
}

/**
 * Normalizes catalog entries from either an array or `{ cartridges: [...] }`.
 * @param {Object} payload - Payload.
 * @returns {Array}
 */
export function normalizeCatalogEntries(payload) {
  const raw = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.cartridges)
      ? payload.cartridges
      : [];
  return raw.map(entry => ({
    ...entry,
    pxzUrl: normalizeCatalogUrl(entry.pxzUrl || entry.archiveUrl || null),
    manifest: normalizeCatalogUrl(entry.manifest || entry.manifestUrl || null),
    genre: entry.genre || entry.category || 'Game',
  }));
}

/**
 * Manages the console demo + community cartridge catalog, loading state,
 * genre filtering, and owned-library matching.
 * @param {{ accountSession: object|null }} options
 */
export function useDemoCatalog({ accountSession }) {
  const [demoCatalog, setDemoCatalog] = useState([]);
  const [catalogStatus, setCatalogStatus] = useState('loading');
  const [selectedGenre, setSelectedGenre] = useState('All');

  const mergeCatalogEntries = useCallback(entries => {
    if (!Array.isArray(entries) || entries.length === 0) return;
    setDemoCatalog(prev => {
      const seen = new Set(prev.map(d => d.id));
      const additions = entries.filter(d => d.id && !seen.has(d.id));
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
    setCatalogStatus('ready');
  }, []);

  const loadDemoCatalog = useCallback(async (isActive = () => true) => {
    setCatalogStatus('loading');
    for (const candidate of DEMO_CATALOG_URLS) {
      try {
        const res = await fetch(resolvePackageAssetUrl(candidate));
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || ct.includes('text/html')) continue;
        const payload = await res.json();
        const list = normalizeCatalogEntries(payload);
        if (isActive() && list.length > 0) {
          setDemoCatalog(prev => {
            const seen = new Set(list.map(d => d.id));
            const extras = prev.filter(d => d.id && !seen.has(d.id));
            return [...list, ...extras];
          });
          setCatalogStatus('ready');
          return;
        }
      } catch {
        // try next catalog path
      }
    }
    if (isActive()) {
      setCatalogStatus('error');
    }
  }, []);

  const ownedSpritzIds = useMemo(() => {
    const set = new Set();
    for (const id of accountSession?.user?.purchasedItemIds || []) {
      set.add(id);
      set.add(String(id).replace(/^game-/, ''));
    }
    return set;
  }, [accountSession]);

  const genres = useMemo(() => {
    const set = new Set(demoCatalog.map(d => d.genre).filter(Boolean));
    return accountSession?.user
      ? ['All', 'My Library', ...Array.from(set)]
      : ['All', ...Array.from(set)];
  }, [demoCatalog, accountSession]);

  const filteredCatalog = useMemo(() => {
    if (selectedGenre === 'All') return demoCatalog;
    if (selectedGenre === 'My Library') {
      return demoCatalog.filter(
        d => ownedSpritzIds.has(d.id) || ownedSpritzIds.has(`game-${d.id}`)
      );
    }
    return demoCatalog.filter(d => d.genre === selectedGenre);
  }, [demoCatalog, selectedGenre, ownedSpritzIds]);

  return {
    demoCatalog,
    catalogStatus,
    selectedGenre,
    setSelectedGenre,
    genres,
    filteredCatalog,
    ownedSpritzIds,
    loadDemoCatalog,
    mergeCatalogEntries,
  };
}
