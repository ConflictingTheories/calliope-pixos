/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Demo & Cartridge Loader
 * ---------------------------------------------------------------
 * Unified demo catalog (all 8 public original PixoSpritz showcase cartridges),
 * remote cartridge loader with URL scheme guards, and boot query
 * (`?demo=`, `?pxz=`, `?pack=`) orchestration extracted from `app.jsx`.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { loadPackFromUrl } from '../../core/packs/packLoader.js';
import emberfallHavenPackageUrl from '../../../../../demos/emberfall-haven/emberfall-haven.pxz?url';
import skywardCitadelPackageUrl from '../../../../../demos/skyward-citadel/skyward-citadel.pxz?url';
import verdantSanctumPackageUrl from '../../../../../demos/verdant-sanctum/verdant-sanctum.pxz?url';
import aetherChroniclesPackageUrl from '../../../../../demos/aether-chronicles/aether-chronicles.pxz?url';

/**
 * Canonical catalog of all 8 public original PixoSpritz demo cartridges.
 */
export const DEMO_CATALOG = Object.freeze([
  {
    id: 'emberfall-haven',
    title: 'Emberfall Haven',
    fileName: 'emberfall-haven.pxz',
    url: emberfallHavenPackageUrl,
    bundled: true,
  },
  {
    id: 'skyward-citadel',
    title: 'Skyward Citadel',
    fileName: 'skyward-citadel.pxz',
    url: skywardCitadelPackageUrl,
    bundled: true,
  },
  {
    id: 'verdant-sanctum',
    title: 'Verdant Sanctum',
    fileName: 'verdant-sanctum.pxz',
    url: verdantSanctumPackageUrl,
    bundled: true,
  },
  {
    id: 'aether-chronicles',
    title: 'Aether Chronicles',
    fileName: 'aether-chronicles.pxz',
    url: aetherChroniclesPackageUrl,
    bundled: true,
  },
  {
    id: 'lantern-plaza-mp',
    title: 'Lantern Plaza MP',
    fileName: 'lantern-plaza-mp.pxz',
    url: '../demos/lantern-plaza-mp/lantern-plaza-mp.pxz',
    bundled: false,
  },
  {
    id: 'elemental-trials',
    aliases: ['example-spritz'],
    title: 'Elemental Trials',
    fileName: 'elemental-trials.pxz',
    url: '../demos/example-spritz/elemental-trials.pxz',
    bundled: false,
  },
  {
    id: 'astral-sanctum',
    title: 'Astral Sanctum',
    fileName: 'astral-sanctum.pxz',
    url: '../demos/astral-sanctum/astral-sanctum.pxz',
    bundled: false,
  },
  {
    id: 'yuletide-nocturne',
    title: 'Yuletide Nocturne',
    fileName: 'yuletide-nocturne.pxz',
    url: '../demos/yuletide-nocturne/yuletide-nocturne.pxz',
    bundled: false,
  },
  {
    id: 'moonlit-conservatory-vn',
    title: 'Moonlit Conservatory (VN)',
    fileName: 'moonlit-conservatory-vn.pxz',
    url: '../demos/moonlit-conservatory-vn/moonlit-conservatory-vn.pxz',
    bundled: false,
  },
  {
    id: 'clockwork-elegy-cinema',
    title: 'Clockwork Elegy (Film)',
    fileName: 'clockwork-elegy-cinema.pxz',
    url: '../demos/clockwork-elegy-cinema/clockwork-elegy-cinema.pxz',
    bundled: false,
  },
  {
    id: 'midnight-frequency-podcast',
    title: 'Midnight Frequency (Podcast)',
    fileName: 'midnight-frequency-podcast.pxz',
    url: '../demos/midnight-frequency-podcast/midnight-frequency-podcast.pxz',
    bundled: false,
  },
  {
    id: 'clockwork-manor-pnc',
    title: 'Clockwork Manor (Point-n-Click)',
    fileName: 'clockwork-manor-pnc.pxz',
    url: '../demos/clockwork-manor-pnc/clockwork-manor-pnc.pxz',
    bundled: false,
  },
  {
    id: 'prism-sanctuary-puzzle',
    title: 'Prism Sanctuary (Puzzle)',
    fileName: 'prism-sanctuary-puzzle.pxz',
    url: '../demos/prism-sanctuary-puzzle/prism-sanctuary-puzzle.pxz',
    bundled: false,
  },
  {
    id: 'maple-hearth-life',
    title: 'Maple Hearth (Life Sim)',
    fileName: 'maple-hearth-life.pxz',
    url: '../demos/maple-hearth-life/maple-hearth-life.pxz',
    bundled: false,
  },
  {
    id: 'harborcrest-builder',
    title: 'Harborcrest (City Builder)',
    fileName: 'harborcrest-builder.pxz',
    url: '../demos/harborcrest-builder/harborcrest-builder.pxz',
    bundled: false,
  },
  {
    id: 'ashen-cathedral-souls',
    title: 'Ashen Cathedral (Souls-Lite)',
    fileName: 'ashen-cathedral-souls.pxz',
    url: '../demos/ashen-cathedral-souls/ashen-cathedral-souls.pxz',
    bundled: false,
  },
  {
    id: 'blackwood-asylum-horror',
    title: 'Blackwood Ward (Horror)',
    fileName: 'blackwood-asylum-horror.pxz',
    url: '../demos/blackwood-asylum-horror/blackwood-asylum-horror.pxz',
    bundled: false,
  },
  {
    id: 'velvet-heist-stealth',
    title: 'Velvet Heist (Stealth)',
    fileName: 'velvet-heist-stealth.pxz',
    url: '../demos/velvet-heist-stealth/velvet-heist-stealth.pxz',
    bundled: false,
  },
  {
    id: 'horizon-drift-infinite',
    title: 'Horizon Drift (Infinite World)',
    fileName: 'horizon-drift-infinite.pxz',
    url: '../demos/horizon-drift-infinite/horizon-drift-infinite.pxz',
    bundled: false,
  },
  {
    id: 'starwing-corridor-rail',
    title: 'Starwing Trench (Rail Shooter)',
    fileName: 'starwing-corridor-rail.pxz',
    url: '../demos/starwing-corridor-rail/starwing-corridor-rail.pxz',
    bundled: false,
  },
  {
    id: 'neon-breach-fps',
    title: 'Neon Breach (FPS)',
    fileName: 'neon-breach-fps.pxz',
    url: '../demos/neon-breach-fps/neon-breach-fps.pxz',
    bundled: false,
  },
]);

/**
 * Finds demo entry.
 * @param {string} demoId - Demo ID.
 * @returns {*|null}
 */
export function findDemoEntry(demoId) {
  const key = String(demoId || '')
    .trim()
    .toLowerCase();
  if (!key) return null;
  return (
    DEMO_CATALOG.find(d => d.id === key || (Array.isArray(d.aliases) && d.aliases.includes(key))) ||
    null
  );
}

/**
 * Validate and normalize a remote cartridge URL. Returns `{ ok, url?, error? }`.
 * @param {string} rawUrl - Raw URL.
 * @returns {{ ok: boolean, error: string }|{ ok: boolean, url: string }}
 */
export function resolveSafeCartridgeUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { ok: false, error: 'Empty cartridge URL.' };
  if (
    /^\s*(javascript|vbscript|data|file):/i.test(trimmed) ||
    trimmed.startsWith('//') ||
    (/^[a-z][a-z\d+.-]*:/i.test(trimmed) && !/^https?:/i.test(trimmed))
  ) {
    return { ok: false, error: 'Blocked unsafe cartridge URL.' };
  }
  let resolved = trimmed;
  if (resolved.startsWith('demos/')) {
    resolved = `../${resolved}`;
  } else if (resolved.startsWith('/packages/demos/')) {
    resolved = `../demos/${resolved.slice('/packages/demos/'.length)}`;
  } else if (resolved.startsWith('/demos/')) {
    resolved = `../demos/${resolved.slice('/demos/'.length)}`;
  }
  return { ok: true, url: resolved };
}

/**
 * Controller hook for loading demos, remote cartridges, and boot query links.
 * @param {{ handleLoadPackageFile: any, toast: any, onPackLoaded: Function }} options - Options object.
 * @returns {Record<string, any>}
 */
export function useDemoLoader({ handleLoadPackageFile, toast, onPackLoaded }) {
  const [remixSource, setRemixSource] = useState(null);
  const bootQueryHandledRef = useRef(false);

  const handleLoadRemoteCartridge = useCallback(
    async (rawUrl, fallbackName = 'cartridge.pxz') => {
      const check = resolveSafeCartridgeUrl(rawUrl);
      if (!check.ok) {
        if (check.error) toast(check.error);
        return;
      }
      const resolved = check.url;
      try {
        let response = await fetch(resolved);
        let ct = (response.headers.get('content-type') || '').toLowerCase();
        if ((!response.ok || ct.includes('text/html')) && resolved.startsWith('../demos/')) {
          const fallbackUrl = `./demos/${resolved.slice('../demos/'.length)}`;
          const fallbackRes = await fetch(fallbackUrl);
          const fallbackCt = (fallbackRes.headers.get('content-type') || '').toLowerCase();
          if (fallbackRes.ok && !fallbackCt.includes('text/html')) {
            response = fallbackRes;
            ct = fallbackCt;
          }
        }
        if (!response.ok) throw new Error(`Cartridge request failed (${response.status})`);
        if (ct.includes('text/html')) {
          throw new Error(`Cartridge URL "${resolved}" returned HTML instead of a .pxz archive.`);
        }
        const blob = await response.blob();
        const name = decodeURIComponent(resolved.split(/[?#]/)[0].split('/').pop() || fallbackName);
        await handleLoadPackageFile(new File([blob], name, { type: 'application/zip' }));
      } catch (err) {
        toast(`Failed to open cartridge: ${err.message}`);
      }
    },
    [handleLoadPackageFile, toast]
  );

  const loadDemo = useCallback(
    async demoId => {
      const entry = findDemoEntry(demoId);
      if (!entry) {
        if (/^[a-z0-9-]+$/i.test(String(demoId || ''))) {
          return handleLoadRemoteCartridge(`../demos/${demoId}/${demoId}.pxz`, `${demoId}.pxz`);
        }
        toast(`Unknown demo: ${demoId}`);
        return;
      }
      if (!entry.bundled) {
        return handleLoadRemoteCartridge(entry.url, entry.fileName);
      }
      try {
        const response = await fetch(entry.url);
        if (!response.ok) throw new Error(`Demo package request failed (${response.status})`);
        const blob = await response.blob();
        await handleLoadPackageFile(new File([blob], entry.fileName, { type: 'application/zip' }));
      } catch (err) {
        toast(`Failed to load ${entry.title}: ${err.message}`);
      }
    },
    [handleLoadPackageFile, handleLoadRemoteCartridge, toast]
  );

  // Handle boot URL query parameters (?demo=, ?pxz=, ?pack=) once.
  useEffect(() => {
    if (bootQueryHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const demoId = (params.get('demo') || '').trim().toLowerCase();
    const pxzRaw = (params.get('pxz') || '').trim();
    const packRaw = (params.get('pack') || '').trim();
    if (!demoId && !pxzRaw && !packRaw) return;
    bootQueryHandledRef.current = true;

    if (packRaw) {
      loadPackFromUrl(packRaw)
        .then(loaded => {
          onPackLoaded?.(loaded);
          toast(`Loaded PixoPack: ${loaded.manifest?.name || packRaw}`);
        })
        .catch(err => {
          toast.error(`Failed to load PixoPack: ${err.message || err}`);
        });
      if (!demoId && !pxzRaw) return;
    }

    setRemixSource(
      demoId ||
        pxzRaw
          .split(/[?#]/)[0]
          .split('/')
          .pop()
          ?.replace(/\.pxz$/i, '') ||
        'cartridge'
    );

    if (demoId && findDemoEntry(demoId)) {
      void loadDemo(demoId);
      return;
    }
    if (pxzRaw) {
      void handleLoadRemoteCartridge(pxzRaw);
      return;
    }
    if (demoId && /^[a-z0-9-]+$/i.test(demoId)) {
      void handleLoadRemoteCartridge(`../demos/${demoId}/${demoId}.pxz`, `${demoId}.pxz`);
    }
  }, [loadDemo, handleLoadRemoteCartridge, onPackLoaded, toast]);

  // Subscribe to Electron Desktop OS/menu file opens (`window.pixosDesktop.onLoadGame`).
  useEffect(() => {
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    if (!desktop?.onLoadGame || !desktop?.readLocalFile) return undefined;
    return desktop.onLoadGame(async filePath => {
      if (!filePath) return;
      try {
        const raw = await desktop.readLocalFile(filePath);
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        const name = String(filePath).split(/[\\/]/).pop() || 'cartridge.pxz';
        await handleLoadPackageFile(new File([bytes], name, { type: 'application/zip' }));
      } catch (err) {
        toast(`Failed to open desktop file: ${err?.message || err}`);
      }
    });
  }, [handleLoadPackageFile, toast]);

  return {
    demos: DEMO_CATALOG,
    loadDemo,
    handleLoadRemoteCartridge,
    remixSource,
    setRemixSource,
  };
}

export default useDemoLoader;
