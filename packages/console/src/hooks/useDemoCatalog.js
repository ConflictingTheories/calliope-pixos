import { useState, useCallback, useMemo, useRef } from 'react';
import { resolvePackageAssetUrl } from '../manifestUrl.js';

// Offline/static fallback paths for Official Reference Demos when no Edge API is mounted.
export const DEMO_CATALOG_URLS = [
  '/demos/catalog.json', // Console's own catalog (absolute root path)
  '../demos/catalog.json', // Relative fallback from /console/
  './demos/catalog.json', // Relative fallback from dev server root
];

const DEFAULT_PAGE_SIZE = 24;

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
 * Normalizes catalog entries from either an array or `{ cartridges|items: [...] }`.
 * @param {Object} payload - Payload.
 * @param {'official_demo'|'community'} [defaultOrigin='official_demo']
 * @returns {Array}
 */
export function normalizeCatalogEntries(payload, defaultOrigin = 'official_demo') {
  const raw = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(payload?.cartridges)
        ? payload.cartridges
        : [];
  return raw.filter(Boolean).map(entry => ({
    ...entry,
    id: entry.id || entry.slug,
    slug: entry.slug || entry.id,
    title: entry.title || entry.label || entry.name || entry.slug || entry.id,
    origin: entry.origin || defaultOrigin,
    medium: entry.medium || 'game',
    pxzUrl: normalizeCatalogUrl(
      entry.playUrl ||
        entry.pxzUrl ||
        entry.archiveUrl ||
        entry.downloadUrl ||
        entry.downloadPath ||
        null
    ),
    manifest: normalizeCatalogUrl(entry.manifest || entry.manifestUrl || null),
    genre: entry.genre || entry.category || 'Game',
    author:
      entry.author ||
      entry.creatorName ||
      (defaultOrigin === 'official_demo' ? 'PixoSpritz' : 'Community'),
    pocketReady: Boolean(entry.pocketReady || entry.armReady),
    playCount: Number(entry.playCount) || 0,
    ratingAvg: entry.ratingAvg ?? null,
    ratingCount: Number(entry.ratingCount) || 0,
  }));
}

/**
 * Manages the Console platform catalog with strict separation between:
 * 1. Community Marketplace / Pixoverse Gallery (`origin=community`, live FTS5 search,
 *    multi-facet filtering, sorting, and cursor pagination for 1,000s+ cartridges)
 * 2. Official Reference Demos (`origin=official_demo`, first-party showcases with offline fallback)
 * 3. Owned Library (`My Library`, synced from `/api/library` entitlements)
 *
 * @param {{ accountSession: object|null, apiBase?: string }} options
 */
export function useDemoCatalog({ accountSession, apiBase = '/api' }) {
  const [officialDemos, setOfficialDemos] = useState([]);
  const [communityCatalog, setCommunityCatalog] = useState([]);
  const [communityTotal, setCommunityTotal] = useState(0);
  const [communityHasMore, setCommunityHasMore] = useState(false);
  const [communityNextCursor, setCommunityNextCursor] = useState(null);
  const [communityLoading, setCommunityLoading] = useState(false);

  const [catalogStatus, setCatalogStatus] = useState('loading');
  const [catalogTab, setCatalogTab] = useState('community'); // 'community' | 'official' | 'library'
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMedium, setSelectedMedium] = useState('all');
  const [selectedSort, setSelectedSort] = useState('featured');
  const [pocketOnly, setPocketOnly] = useState(false);

  const querySeqRef = useRef(0);

  /**
   * Queries the live Edge Marketplace API (`/api/catalog?origin=community`) with
   * FTS5 search, medium/genre/pocket filters, sort order, and cursor pagination.
   */
  const fetchCommunityPage = useCallback(
    async ({
      q = searchQuery,
      medium = selectedMedium,
      sort = selectedSort,
      pocketReady = pocketOnly,
      cursor = null,
      append = false,
      isActive = () => true,
    } = {}) => {
      const seq = ++querySeqRef.current;
      setCommunityLoading(true);
      try {
        const params = new URLSearchParams();
        params.set('type', 'game');
        params.set('origin', 'community');
        params.set('limit', String(DEFAULT_PAGE_SIZE));
        if (q && q.trim()) params.set('q', q.trim());
        if (medium && medium !== 'all') params.set('medium', medium);
        if (sort) params.set('sort', sort);
        if (pocketReady) params.set('pocketReady', '1');
        if (cursor) params.set('cursor', String(cursor));

        const res = await fetch(`${apiBase}/catalog?${params.toString()}`, {
          credentials: 'same-origin',
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('application/json')) {
          return { available: false, count: 0 };
        }
        const payload = await res.json().catch(() => null);
        if (!isActive() || seq !== querySeqRef.current || !payload) {
          return { available: true, count: 0 };
        }
        const normalized = normalizeCatalogEntries(payload, 'community');
        setCommunityCatalog(prev => {
          if (!append) return normalized;
          const seen = new Set(prev.map(i => i.id));
          const additions = normalized.filter(i => i.id && !seen.has(i.id));
          return [...prev, ...additions];
        });
        setCommunityTotal(Number(payload.total ?? normalized.length) || 0);
        setCommunityHasMore(Boolean(payload.hasMore));
        setCommunityNextCursor(payload.nextCursor || null);
        setCatalogStatus('ready');
        return { available: true, count: normalized.length };
      } catch {
        return { available: false, count: 0 };
      } finally {
        if (isActive() && seq === querySeqRef.current) {
          setCommunityLoading(false);
        }
      }
    },
    [apiBase, pocketOnly, searchQuery, selectedMedium, selectedSort]
  );

  /**
   * Loads Official Reference Demos from Edge (`origin=official_demo`) first,
   * falling back to bundled `/demos/catalog.json` when offline/static.
   */
  const loadDemoCatalog = useCallback(
    async (isActive = () => true) => {
      setCatalogStatus('loading');
      // 1. Try live Edge API for Official Reference Demos
      try {
        const res = await fetch(`${apiBase}/catalog?type=game&origin=official_demo&limit=50`, {
          credentials: 'same-origin',
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          const payload = await res.json().catch(() => null);
          const list = normalizeCatalogEntries(payload, 'official_demo');
          if (isActive() && list.length > 0) {
            setOfficialDemos(list);
            setCatalogStatus('ready');
            return;
          }
        }
      } catch {
        // Fall through to bundled offline official demos manifest
      }

      // 2. Offline / static bundle fallback
      for (const candidate of DEMO_CATALOG_URLS) {
        try {
          const res = await fetch(resolvePackageAssetUrl(candidate));
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok || ct.includes('text/html')) continue;
          const payload = await res.json();
          const list = normalizeCatalogEntries(payload, 'official_demo');
          if (isActive() && list.length > 0) {
            setOfficialDemos(list);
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
    },
    [apiBase]
  );

  const loadMoreCommunity = useCallback(() => {
    if (!communityHasMore || communityLoading || !communityNextCursor) return;
    void fetchCommunityPage({ cursor: communityNextCursor, append: true });
  }, [communityHasMore, communityLoading, communityNextCursor, fetchCommunityPage]);

  const ownedSpritzIds = useMemo(() => {
    const set = new Set();
    for (const id of accountSession?.user?.purchasedItemIds || []) {
      set.add(id);
      set.add(String(id).replace(/^game-/, ''));
    }
    return set;
  }, [accountSession]);

  // Combined index used for save-game & federated-portal lookups (never mixed in UI tabs)
  const demoCatalog = useMemo(() => {
    const seen = new Set();
    const combined = [];
    for (const item of [...officialDemos, ...communityCatalog]) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [officialDemos, communityCatalog]);

  const flagshipDemos = useMemo(() => {
    const hasExplicitTier = officialDemos.some(
      d => d.showcaseTier === 'flagship' || d.showcaseTier === 'prototype'
    );
    if (!hasExplicitTier) return officialDemos;
    return officialDemos.filter(d => d.showcaseTier === 'flagship' || Boolean(d.featured));
  }, [officialDemos]);

  const prototypeDemos = useMemo(() => {
    const hasExplicitTier = officialDemos.some(
      d => d.showcaseTier === 'flagship' || d.showcaseTier === 'prototype'
    );
    if (!hasExplicitTier) return [];
    return officialDemos.filter(d => d.showcaseTier !== 'flagship' && !d.featured);
  }, [officialDemos]);

  const activeSourceList = useMemo(() => {
    if (catalogTab === 'official') {
      return flagshipDemos.length > 0 ? flagshipDemos : officialDemos;
    }
    if (catalogTab === 'prototypes') {
      return prototypeDemos;
    }
    if (catalogTab === 'library') {
      return demoCatalog.filter(
        d => ownedSpritzIds.has(d.id) || ownedSpritzIds.has(`game-${d.id}`)
      );
    }
    return communityCatalog;
  }, [
    catalogTab,
    flagshipDemos,
    prototypeDemos,
    officialDemos,
    communityCatalog,
    demoCatalog,
    ownedSpritzIds,
  ]);

  const genres = useMemo(() => {
    const set = new Set(activeSourceList.map(d => d.genre).filter(Boolean));
    return accountSession?.user && catalogTab !== 'library'
      ? ['All', 'My Library', ...Array.from(set)]
      : ['All', ...Array.from(set)];
  }, [activeSourceList, accountSession, catalogTab]);

  const filteredCatalog = useMemo(() => {
    let list = activeSourceList;
    if (selectedGenre === 'My Library') {
      list = demoCatalog.filter(
        d => ownedSpritzIds.has(d.id) || ownedSpritzIds.has(`game-${d.id}`)
      );
    } else if (selectedGenre !== 'All') {
      list = list.filter(d => d.genre === selectedGenre);
    }
    // Client-side filter fallback for Official Demos tab (community tab is server FTS5-filtered)
    if (catalogTab !== 'community') {
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        list = list.filter(d =>
          `${d.title || ''} ${d.description || ''} ${d.genre || ''} ${(d.tags || []).join(' ')}`
            .toLowerCase()
            .includes(q)
        );
      }
      if (selectedMedium !== 'all') {
        list = list.filter(d => (d.medium || 'game') === selectedMedium);
      }
      if (pocketOnly) {
        list = list.filter(d => Boolean(d.pocketReady));
      }
    }
    return list;
  }, [
    activeSourceList,
    catalogTab,
    demoCatalog,
    ownedSpritzIds,
    pocketOnly,
    searchQuery,
    selectedGenre,
    selectedMedium,
  ]);

  return {
    officialDemos,
    flagshipDemos,
    prototypeDemos,
    communityCatalog,
    communityTotal,
    communityHasMore,
    communityLoading,
    demoCatalog,
    catalogStatus,
    catalogTab,
    setCatalogTab,
    selectedGenre,
    setSelectedGenre,
    searchQuery,
    setSearchQuery,
    selectedMedium,
    setSelectedMedium,
    selectedSort,
    setSelectedSort,
    pocketOnly,
    setPocketOnly,
    genres,
    filteredCatalog,
    ownedSpritzIds,
    loadDemoCatalog,
    fetchCommunityPage,
    loadMoreCommunity,
  };
}
