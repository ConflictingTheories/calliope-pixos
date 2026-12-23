/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Layers, Map as MapIcon, Sparkles } from 'lucide-react';
import { Button, Tabs } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { TilesetBundle } from './tilesetBundle.js';
import { GeometryBricksTab } from './GeometryBricksTab.jsx';
import { TileComposerTab } from './TileComposerTab.jsx';
import { AtlasMaterialsTab } from './AtlasMaterialsTab.jsx';
import { DioramaSandboxTab } from './DioramaSandboxTab.jsx';
import './TilesetStudio.css';

/**
 * Consolidated PixoSpritz Tileset Studio.
 * Single managed unit for `tileset.json`, `tiles.json`, and `geometry.json`
 * with a continuous 4-stage pipeline:
 *   1. Atlas & Materials  →  2. Geometry Bricks  →  3. Tile Composer  →  4. 2.5HD Sandbox
 *
 * @param {{
 *   dirPath?: string,
 *   documentPath?: string,
 *   initialTab?: 'geometry' | 'tiles' | 'atlas' | 'sandbox',
 *   tileset?: Record<string, any>,
 *   tiles?: Record<string, any>,
 *   geometry?: Record<string, any>,
 *   inherited?: Record<string, any>,
 *   atlasSrc?: string | null,
 *   onSaveFiles?: (path: string, jsonText: string) => Promise<void>,
 *   onRegisterUndoHandler?: Function | null,
 * }} props
 * @returns {JSX.Element}
 */
export default function TilesetStudio({
  dirPath = '',
  documentPath = null,
  initialTab = 'atlas',
  tileset = {},
  tiles = {},
  geometry = {},
  inherited = {},
  atlasSrc = null,
  onSaveFiles = null,
  onReloadBundle = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState(initialTab || 'atlas');
  const [, bumpVersion] = useState(0);
  const [error, setError] = useState('');
  const [atlasImage, setAtlasImage] = useState(null);
  const savingSelfRef = useRef(false);
  const rootRef = useRef(null);

  const bundleRef = useRef(null);
  if (
    !bundleRef.current ||
    bundleRef.current.dirPath !== String(dirPath || '').replace(/\/+$/, '')
  ) {
    bundleRef.current = new TilesetBundle({
      dirPath,
      tileset,
      tiles,
      geometry,
      inherited,
    });
  }
  const bundle = bundleRef.current;

  useEffect(() => {
    const unsubBundle = bundle.subscribe(() => bumpVersion(v => v + 1));
    const unsubHistory = bundle.history.onChange(() => bumpVersion(v => v + 1));
    return () => {
      unsubBundle();
      unsubHistory();
    };
  }, [bundle]);

  useEffect(() => {
    if (!atlasSrc) {
      setAtlasImage(null);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setAtlasImage(img);
    };
    img.src = atlasSrc;
    return () => {
      cancelled = true;
    };
  }, [atlasSrc]);

  const [selectedGeometry, setSelectedGeometry] = useState(
    () => Object.keys(bundle.geometryShapes)[0] || Object.keys(bundle.resolvedGeometry)[0] || ''
  );
  const [selectedTile, setSelectedTile] = useState(
    () => Object.keys(bundle.tileDefs)[0] || Object.keys(bundle.resolvedTiles)[0] || ''
  );
  const [selectedTexture, setSelectedTexture] = useState(
    () =>
      Object.keys(bundle.tileset?.textures || {})[0] ||
      Object.keys(bundle.resolvedTileset?.textures || {})[0] ||
      ''
  );

  useEffect(() => {
    const onSwitchTab = e => {
      if (e.detail?.dirPath === bundle.dirPath && e.detail?.tab) {
        setActiveTab(e.detail.tab);
      }
    };
    document.addEventListener('px:tileset-studio-tab', onSwitchTab);
    return () => document.removeEventListener('px:tileset-studio-tab', onSwitchTab);
  }, [bundle.dirPath]);

  // Sync from authoritative package state when another tool saves a related tileset/parent file
  useEffect(() => {
    if (typeof onReloadBundle !== 'function') return undefined;
    let cancelled = false;
    const onExternalSave = async e => {
      if (savingSelfRef.current || bundleRef.current?.isDirty) return;
      const detail = e?.detail || {};
      const paths =
        Array.isArray(detail.paths) && detail.paths.length > 0
          ? detail.paths
          : detail.path
            ? [detail.path]
            : [];
      const touchesTileset = paths.some(p => {
        const lp = String(p || '').toLowerCase();
        return (
          lp.endsWith('/tileset.json') ||
          lp === 'tileset.json' ||
          lp.endsWith('/tiles.json') ||
          lp === 'tiles.json' ||
          lp.endsWith('/geometry.json') ||
          lp === 'geometry.json'
        );
      });
      if (!touchesTileset) return;
      try {
        const fresh = await onReloadBundle(detail.zip || null);
        if (cancelled || !fresh || bundleRef.current?.isDirty) return;
        bundleRef.current = new TilesetBundle({
          dirPath: bundle.dirPath,
          tileset: fresh.tileset,
          tiles: fresh.tiles,
          geometry: fresh.geometry,
          inherited: fresh.inherited,
        });
        bumpVersion(v => v + 1);
      } catch {
        // non-fatal: keep current state
      }
    };
    document.addEventListener('px:package-file-saved', onExternalSave);
    return () => {
      cancelled = true;
      document.removeEventListener('px:package-file-saved', onExternalSave);
    };
  }, [bundle, onReloadBundle]);

  const handleSave = useCallback(async () => {
    if (!onSaveFiles || !bundle.isDirty) return;
    setError('');
    savingSelfRef.current = true;
    try {
      const { savedPaths } = await bundle.saveDirtyFiles(onSaveFiles);
      toast.success(
        savedPaths.length === 1
          ? `Saved ${savedPaths[0]}`
          : `Saved ${savedPaths.length} tileset files`
      );
    } catch (err) {
      setError(`Failed to save tileset unit: ${err?.message || err}`);
    } finally {
      savingSelfRef.current = false;
    }
  }, [bundle, onSaveFiles, toast]);

  const saveId = documentPath || `tileset-studio::${bundle.dirPath}`;
  useEffect(() => {
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: saveId, dirty: bundle.isDirty } })
    );
  }, [saveId, bundle.isDirty]);

  useShellSave(saveId, () => (bundle.isDirty ? handleSave() : undefined), {
    dirty: bundle.isDirty,
  });

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Tileset Studio',
    canUndo: bundle.history.canUndo,
    canRedo: bundle.history.canRedo,
    undoLabel: bundle.history.canUndo ? 'Tileset Studio edit' : null,
    redoLabel: bundle.history.canRedo ? 'Tileset Studio edit' : null,
    undo: () => bundle.undo(),
    redo: () => bundle.redo(),
  });

  useEffect(() => {
    const isActive = () => {
      const el = rootRef.current;
      if (!el) return false;
      const panel = el.closest('[role="tabpanel"]');
      if (panel && panel.hidden) return false;
      return el.offsetParent !== null;
    };
    const offs = [
      keymap.register('tileset.tab-1', 'alt+1', () => setActiveTab('atlas'), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('tileset.tab-2', 'alt+2', () => setActiveTab('geometry'), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('tileset.tab-3', 'alt+3', () => setActiveTab('tiles'), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('tileset.tab-4', 'alt+4', () => setActiveTab('sandbox'), {
        when: isActive,
        priority: 10,
      }),
    ];
    if (typeof onRegisterUndoHandler !== 'function') {
      offs.push(
        keymap.register('tileset.undo', 'ctrl+z', () => bundleRef.current?.undo(), {
          when: isActive,
          priority: 10,
        }),
        keymap.register('tileset.redo', 'ctrl+shift+z', () => bundleRef.current?.redo(), {
          when: isActive,
          priority: 10,
        }),
        keymap.register('tileset.redo-alt', 'ctrl+y', () => bundleRef.current?.redo(), {
          when: isActive,
          priority: 10,
        })
      );
    }
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  const diagnostics = bundle.getDiagnostics();
  const geoCount = Object.keys(bundle.resolvedGeometry).length;
  const tileCount = Object.keys(bundle.resolvedTiles).length;
  const texCount = Object.keys(bundle.resolvedTileset?.textures || {}).length;
  const dirtyCount = Object.values(bundle.dirtyFiles).filter(Boolean).length;

  const tabItems = useMemo(
    () => [
      {
        key: 'atlas',
        label: `1. Atlas & Materials (${texCount})`,
        icon: <MapIcon size={13} aria-hidden="true" />,
      },
      {
        key: 'geometry',
        label: `2. Geometry Bricks (${geoCount})`,
        icon: <Box size={13} aria-hidden="true" />,
      },
      {
        key: 'tiles',
        label: `3. Tile Composer (${tileCount})`,
        icon: <Layers size={13} aria-hidden="true" />,
      },
      {
        key: 'sandbox',
        label:
          diagnostics.length > 0
            ? `4. 2.5HD Sandbox & Issues (${diagnostics.length})`
            : '4. 2.5HD Sandbox',
        icon: <Sparkles size={13} aria-hidden="true" />,
      },
    ],
    [geoCount, tileCount, texCount, diagnostics.length]
  );

  const handleCreateTileForBrick = geomName => {
    const tex =
      selectedTexture || Object.keys(bundle.resolvedTileset?.textures || {})[0] || 'FLOOR';
    const res = bundle.createTileFromSelection({
      name: geomName,
      geometry: geomName,
      texture: tex,
    });
    if (res.ok && res.tileName) {
      setSelectedTile(res.tileName);
      setActiveTab('tiles');
    }
  };

  const handleCreateTileForTexture = texName => {
    const geom =
      selectedGeometry ||
      Object.keys(bundle.resolvedGeometry).find(g => /flat/i.test(g)) ||
      Object.keys(bundle.resolvedGeometry)[0] ||
      'FLAT_ALL';
    const res = bundle.createTileFromSelection({ name: texName, geometry: geom, texture: texName });
    if (res.ok && res.tileName) {
      setSelectedTile(res.tileName);
      setActiveTab('tiles');
    }
  };

  const handleJumpToIssue = issue => {
    if (issue.scope === 'geometry') {
      setSelectedGeometry(issue.target);
      setActiveTab('geometry');
    } else if (issue.scope === 'tiles') {
      setSelectedTile(issue.target);
      setActiveTab('tiles');
    } else if (issue.scope === 'atlas') {
      setSelectedTexture(issue.target);
      setActiveTab('atlas');
    }
  };

  return (
    <main ref={rootRef} className="px-ts-studio" aria-label="Tileset Studio">
      <header className="px-ts-studio__header">
        <div className="px-ts-studio__title-group">
          <div className="px-ts-studio__title-row">
            <h2 className="px-ts-studio__title">
              {bundle.tileset?.name || bundle.dirPath || 'Tileset Studio'}
            </h2>
            {bundle.tileset?.extends && (
              <span className="px-ts-pill px-ts-pill--inherited">
                extends:{' '}
                {Array.isArray(bundle.tileset.extends)
                  ? bundle.tileset.extends.join(', ')
                  : bundle.tileset.extends}
              </span>
            )}
          </div>
          <p className="px-ts-studio__subtitle">
            {geoCount} bricks · {tileCount} tiles · {texCount} textures
            {bundle.dirPath ? ` · ${bundle.dirPath}` : ''}
          </p>
        </div>

        <div className="px-ts-studio__actions">
          <Button
            size="small"
            variant="ghost"
            disabled={!bundle.history.canUndo}
            onClick={() => bundle.undo()}
          >
            Undo
          </Button>
          <Button
            size="small"
            variant="ghost"
            disabled={!bundle.history.canRedo}
            onClick={() => bundle.redo()}
          >
            Redo
          </Button>
          <span
            className={`px-ts-studio__status${bundle.isDirty ? ' is-dirty' : ''}`}
            role="status"
            aria-live="polite"
          >
            {bundle.isDirty
              ? `● ${dirtyCount} file${dirtyCount === 1 ? '' : 's'} unsaved`
              : '✓ Saved'}
          </span>
          <Button variant="primary" size="small" disabled={!bundle.isDirty} onClick={handleSave}>
            Save Tileset
          </Button>
        </div>
      </header>

      <div className="px-ts-studio__tabbar">
        <Tabs
          items={tabItems}
          activeKey={activeTab}
          onChange={setActiveTab}
          ariaLabel="Tileset Studio workflow tabs"
        />
        <div className="px-ts-pipeline-context" aria-label="Active pipeline selection">
          <span>
            Brick: <strong>{selectedGeometry || '—'}</strong>
          </span>
          <span>→</span>
          <span>
            Tile: <strong>{selectedTile || '—'}</strong>
          </span>
          <span>→</span>
          <span>
            Texture: <strong>{selectedTexture || '—'}</strong>
          </span>
        </div>
      </div>

      {error && (
        <p role="alert" className="px-ts-studio__error">
          {error}
        </p>
      )}

      <div className="px-ts-studio__body">
        {activeTab === 'geometry' && (
          <GeometryBricksTab
            bundle={bundle}
            selectedGeometry={selectedGeometry}
            selectedTexture={selectedTexture}
            onSelectGeometry={setSelectedGeometry}
            atlasImage={atlasImage}
            onCreateTileForBrick={handleCreateTileForBrick}
            onError={setError}
          />
        )}

        {activeTab === 'tiles' && (
          <TileComposerTab
            bundle={bundle}
            selectedTile={selectedTile}
            onSelectTile={setSelectedTile}
            atlasImage={atlasImage}
            onJumpToGeometry={g => {
              setSelectedGeometry(g);
              setActiveTab('geometry');
            }}
            onJumpToTexture={t => {
              setSelectedTexture(t);
              setActiveTab('atlas');
            }}
            onTestInSandbox={t => {
              setSelectedTile(t);
              setActiveTab('sandbox');
            }}
            onError={setError}
          />
        )}

        {activeTab === 'atlas' && (
          <AtlasMaterialsTab
            bundle={bundle}
            selectedTexture={selectedTexture}
            onSelectTexture={setSelectedTexture}
            atlasImage={atlasImage}
            onCreateTileForTexture={handleCreateTileForTexture}
            onError={setError}
          />
        )}

        {activeTab === 'sandbox' && (
          <DioramaSandboxTab
            bundle={bundle}
            selectedTile={selectedTile}
            atlasSrc={atlasSrc}
            atlasImage={atlasImage}
            diagnostics={diagnostics}
            onJumpToIssue={handleJumpToIssue}
          />
        )}
      </div>
    </main>
  );
}
