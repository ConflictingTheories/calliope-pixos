/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useMemo, useState } from 'react';
import { Box, Copy, Layers, Play, Trash2 } from 'lucide-react';
import { Button, Input } from '@pixospritz/ui';
import {
  AtlasTextureThumb,
  GeometryShapeThumb,
  TilePreview,
  TileRowThumb,
  componentsToArray,
  parseTileComponents,
} from './lib/TileEditorPreviews.jsx';
import { normalizeIdentifier } from './tilesetBundle.js';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../../shared/components/ContextMenu.jsx';
import { useToast } from '../../shared/components/Toast.jsx';

const FOOTSTEP_SURFACES = [
  '',
  'stone',
  'grass',
  'wood',
  'water',
  'sand',
  'snow',
  'metal',
  'carpet',
];

/**
 * Stage 2 — Tile Composer (Resizable 3D Lego Assembly Workbench).
 * Allocates the center hero stage to a large, resizable 3D TilePreview,
 * and docks the Layer Stack + visual Brick/Texture Swatch Pickers cleanly on the right.
 * @param {{
 *   bundle: import('./tilesetBundle.js').TilesetBundle,
 *   selectedTile: string,
 *   onSelectTile: (name: string) => void,
 *   atlasImage: HTMLImageElement | null,
 *   onJumpToGeometry: (geomName: string) => void,
 *   onJumpToTexture: (texName: string) => void,
 *   onTestInSandbox: (tileName: string) => void,
 *   onError: (msg: string) => void,
 * }} props
 * @returns {JSX.Element}
 */
export function TileComposerTab({
  bundle,
  selectedTile,
  onSelectTile,
  atlasImage,
  onJumpToGeometry,
  onJumpToTexture,
  onTestInSandbox,
  onError,
}) {
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
  const [filter, setFilter] = useState('');
  const [newTileName, setNewTileName] = useState('');
  const [renameDraft, setRenameDraft] = useState(selectedTile || '');
  const [isolatedLayerIdx, setIsolatedLayerIdx] = useState(null);
  const [previewSize, setPreviewSize] = useState(320);
  const [texSearch, setTexSearch] = useState('');

  const resolvedTiles = bundle.resolvedTiles;
  const resolvedGeometry = bundle.resolvedGeometry;
  const resolvedTileset = bundle.resolvedTileset;
  const tileNames = useMemo(() => Object.keys(resolvedTiles), [resolvedTiles]);
  const geometryNames = useMemo(() => Object.keys(resolvedGeometry), [resolvedGeometry]);
  const textureNames = useMemo(
    () => Object.keys(resolvedTileset?.textures || {}),
    [resolvedTileset]
  );

  const filteredNames = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? tileNames.filter(n => n.toLowerCase().includes(q)) : tileNames;
  }, [tileNames, filter]);

  const tileArr = selectedTile ? resolvedTiles[selectedTile] : null;
  const components = useMemo(() => (tileArr ? parseTileComponents(tileArr) : []), [tileArr]);
  const origin = selectedTile ? bundle.getOrigin('tile', selectedTile) : 'missing';
  const isInheritedOnly = origin === 'inherited';
  const tileProps = selectedTile ? bundle.tileMeta?.tileProperties?.[selectedTile] || {} : {};

  useEffect(() => {
    setRenameDraft(selectedTile || '');
    setIsolatedLayerIdx(null);
  }, [selectedTile]);

  const mutateLayers = (label, updater) => {
    if (!selectedTile || !tileArr) return;
    const nextList = updater(parseTileComponents(tileArr));
    const nextArr = componentsToArray(nextList);
    bundle.updateTiles(label, ({ defs, meta }) => ({
      defs: { ...defs, [selectedTile]: nextArr },
      meta,
    }));
  };

  const addTile = () => {
    const defaultGeom = geometryNames.find(g => /flat/i.test(g)) || geometryNames[0] || 'FLAT_ALL';
    const defaultTex = textureNames[0] || 'FLOOR';
    const res = bundle.createTileFromSelection({
      name: newTileName || 'NEW_TILE',
      geometry: defaultGeom,
      texture: defaultTex,
      zOffset: 0,
    });
    if (res.ok && res.tileName) {
      onSelectTile(res.tileName);
      setNewTileName('');
      onError('');
    }
  };

  const generateMissingFromAtlas = () => {
    const missing = textureNames.filter(tex => !(tex in resolvedTiles));
    if (missing.length === 0) return;
    const defaultGeom = geometryNames.find(g => /flat/i.test(g)) || geometryNames[0] || 'FLAT_ALL';
    bundle.updateTiles(`Generate ${missing.length} tiles from atlas`, ({ defs, meta }) => {
      const next = { ...defs };
      for (const tex of missing) next[tex] = [defaultGeom, tex, 0];
      return { defs: next, meta };
    });
    onSelectTile(missing[0]);
  };

  const updateTileProperty = (field, value) => {
    if (!selectedTile) return;
    bundle.updateTiles(`Update ${selectedTile} ${field}`, ({ defs, meta }) => {
      const nextMeta = structuredClone(meta || {});
      nextMeta.tileProperties = { ...(nextMeta.tileProperties || {}) };
      const entry = { ...(nextMeta.tileProperties[selectedTile] || {}) };
      const clean = typeof value === 'string' ? value.trim() : value;
      if (!clean) delete entry[field];
      else entry[field] = clean;
      if (Object.keys(entry).length === 0) delete nextMeta.tileProperties[selectedTile];
      else nextMeta.tileProperties[selectedTile] = entry;
      return { defs, meta: nextMeta };
    });
  };

  const missingAtlasCount = textureNames.filter(t => !(t in resolvedTiles)).length;

  return (
    <section className="px-ts-pane px-ts-pane--composer" aria-label="Tile composer workbench">
      {/* Left Sidebar: Visual Tile List */}
      <aside className="px-ts-sidebar">
        <div className="px-ts-row">
          <Input
            placeholder="NEW_TILE"
            value={newTileName}
            onChange={e => setNewTileName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addTile()}
            aria-label="New tile name"
          />
          <Button size="small" variant="primary" onClick={addTile}>
            + Add
          </Button>
        </div>

        {missingAtlasCount > 0 && (
          <Button size="small" variant="secondary" onClick={generateMissingFromAtlas}>
            Auto-create {missingAtlasCount} from Atlas
          </Button>
        )}

        <Input
          placeholder="Filter tiles…"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          aria-label="Filter composite tiles"
        />

        <div className="px-ts-list">
          {filteredNames.map(name => {
            const itemOrigin = bundle.getOrigin('tile', name);
            const firstTex = resolvedTiles[name]?.[1];
            const layers = Math.floor((resolvedTiles[name]?.length || 0) / 3);
            return (
              <button
                key={name}
                type="button"
                className={`px-ts-list-item${name === selectedTile ? ' is-selected' : ''}`}
                onClick={() => onSelectTile(name)}
                onContextMenu={e => openContextMenu(e, { name, itemOrigin, firstTex, layers })}
              >
                <span className="px-ts-row">
                  <TileRowThumb
                    atlasImage={atlasImage}
                    tilesetData={resolvedTileset}
                    textureName={firstTex}
                  />
                  <span>{name}</span>
                </span>
                <span className="px-ts-list-item__meta">
                  {itemOrigin === 'inherited' && (
                    <span className="px-ts-pill px-ts-pill--inherited">base</span>
                  )}
                  {itemOrigin === 'override' && (
                    <span className="px-ts-pill px-ts-pill--override">override</span>
                  )}
                  <span>{layers}L</span>
                </span>
              </button>
            );
          })}
          {filteredNames.length === 0 && <p className="px-ts-empty">No composite tiles yet.</p>}
        </div>
      </aside>

      {/* Center Hero Stage: Large, Resizable 3D Composite Preview */}
      <div className="px-ts-stage">
        {selectedTile && tileArr ? (
          <>
            <div className="px-ts-row px-ts-row--between">
              <div className="px-ts-row">
                <strong>{selectedTile}</strong>
                {origin === 'inherited' && (
                  <span className="px-ts-pill px-ts-pill--inherited">Inherited</span>
                )}
                {origin === 'override' && (
                  <span className="px-ts-pill px-ts-pill--override">Local Override</span>
                )}
              </div>
              <div className="px-ts-row">
                <label className="px-ts-row">
                  <span className="px-ts-studio__subtitle">Preview {previewSize}px</span>
                  <input
                    type="range"
                    min={200}
                    max={440}
                    step={20}
                    value={previewSize}
                    aria-label="Tile preview size"
                    onChange={e => setPreviewSize(Number(e.target.value))}
                  />
                </label>
                <Button
                  size="small"
                  variant="primary"
                  onClick={() => onTestInSandbox(selectedTile)}
                >
                  Test in 2.5HD Sandbox →
                </Button>
              </div>
            </div>

            <div className="px-ts-hero-stage">
              <TilePreview
                components={components}
                geometryData={resolvedGeometry}
                tilesetData={resolvedTileset}
                atlasImage={atlasImage}
                activeLayerIndex={isolatedLayerIdx}
                size={previewSize}
              />
              <div className="px-ts-row">
                {components.map((comp, idx) => (
                  <Button
                    key={idx}
                    size="small"
                    variant={isolatedLayerIdx === idx ? 'primary' : 'ghost'}
                    onClick={() => setIsolatedLayerIdx(isolatedLayerIdx === idx ? null : idx)}
                  >
                    L{idx + 1}: {comp.geometry} (Z {comp.zOffset})
                  </Button>
                ))}
                {isolatedLayerIdx !== null && (
                  <Button size="small" variant="ghost" onClick={() => setIsolatedLayerIdx(null)}>
                    Show All
                  </Button>
                )}
              </div>
            </div>

            <div className="px-ts-card">
              <div className="px-ts-row px-ts-row--between">
                <h4 className="px-ts-card__title">Tile Identity &amp; Acoustics</h4>
                <div className="px-ts-row">
                  {origin === 'inherited' && (
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() => bundle.overrideInherited('tile', selectedTile)}
                    >
                      Override Locally
                    </Button>
                  )}
                  {origin === 'override' && (
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() => bundle.revertLocalOverride('tile', selectedTile)}
                    >
                      Revert
                    </Button>
                  )}
                  {!isInheritedOnly && (
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() => {
                        bundle.updateTiles(`Delete tile "${selectedTile}"`, ({ defs, meta }) => {
                          const next = { ...defs };
                          delete next[selectedTile];
                          return { defs: next, meta };
                        });
                        const remaining = tileNames.filter(n => n !== selectedTile);
                        onSelectTile(remaining[0] || '');
                      }}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </div>
              <div className="px-ts-row">
                <Input
                  value={renameDraft}
                  disabled={isInheritedOnly}
                  onChange={e => setRenameDraft(e.target.value)}
                  aria-label="Tile name"
                />
                <Button
                  size="small"
                  variant="secondary"
                  disabled={isInheritedOnly || normalizeIdentifier(renameDraft) === selectedTile}
                  onClick={() => {
                    const res = bundle.renameTile(selectedTile, renameDraft);
                    if (res.ok) {
                      onSelectTile(normalizeIdentifier(renameDraft));
                      onError('');
                    } else {
                      onError(res.error || 'Rename failed.');
                    }
                  }}
                >
                  Rename
                </Button>
                <select
                  className="ps-input"
                  aria-label="Footstep surface"
                  value={tileProps.footstepSurface || ''}
                  onChange={e => updateTileProperty('footstepSurface', e.target.value)}
                >
                  {FOOTSTEP_SURFACES.map(s => (
                    <option key={s || 'default'} value={s}>
                      {s ? `Footstep: ${s}` : 'Footstep: default'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        ) : (
          <p className="px-ts-empty">Select or create a composite tile to assemble layers.</p>
        )}
      </div>

      {/* Right Dock: Graphical Lego Layer Stack + Visual Swatch Pickers */}
      <aside className="px-ts-inspector">
        {selectedTile && tileArr ? (
          <>
            <div className="px-ts-row px-ts-row--between">
              <h4 className="px-ts-card__title">Brick Layers ({components.length})</h4>
              <Button
                size="small"
                variant="primary"
                onClick={() =>
                  mutateLayers(`Add layer to ${selectedTile}`, list => [
                    ...list,
                    {
                      geometry: geometryNames[0] || 'FLAT_ALL',
                      texture: textureNames[0] || 'FLOOR',
                      zOffset: list.length,
                      flags: null,
                    },
                  ])
                }
              >
                + Glue Brick Layer
              </Button>
            </div>

            {components.map((comp, idx) => (
              <div
                key={idx}
                className={`px-ts-layer-card${isolatedLayerIdx === idx ? ' is-isolated' : ''}`}
              >
                <div className="px-ts-row px-ts-row--between">
                  <span className="px-ts-row">
                    <GeometryShapeThumb
                      geometryData={resolvedGeometry}
                      geometryName={comp.geometry}
                    />
                    <strong>Layer {idx + 1}</strong>
                  </span>
                  <div className="px-ts-row">
                    <Button
                      size="small"
                      variant="ghost"
                      disabled={idx === 0}
                      onClick={() =>
                        mutateLayers(`Move layer ${idx + 1} up`, list => {
                          const next = [...list];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        })
                      }
                    >
                      ↑
                    </Button>
                    <Button
                      size="small"
                      variant="ghost"
                      disabled={idx === components.length - 1}
                      onClick={() =>
                        mutateLayers(`Move layer ${idx + 1} down`, list => {
                          const next = [...list];
                          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                          return next;
                        })
                      }
                    >
                      ↓
                    </Button>
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() =>
                        mutateLayers(`Remove layer ${idx + 1}`, list =>
                          list.filter((_, i) => i !== idx)
                        )
                      }
                    >
                      ×
                    </Button>
                  </div>
                </div>

                <div className="px-ts-row">
                  <select
                    className="ps-input"
                    value={comp.geometry || ''}
                    aria-label={`Layer ${idx + 1} geometry`}
                    onChange={e =>
                      mutateLayers(`Change layer ${idx + 1} geometry`, list =>
                        list.map((c, i) => (i === idx ? { ...c, geometry: e.target.value } : c))
                      )
                    }
                  >
                    {geometryNames.map(g => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => comp.geometry && onJumpToGeometry(comp.geometry)}
                  >
                    Edit Brick →
                  </Button>
                </div>

                <label className="px-ts-field">
                  <span>Z Offset: {comp.zOffset ?? 0}</span>
                  <input
                    type="range"
                    min={-2}
                    max={6}
                    step={0.25}
                    value={comp.zOffset ?? 0}
                    onChange={e =>
                      mutateLayers(`Adjust layer ${idx + 1} Z`, list =>
                        list.map((c, i) =>
                          i === idx ? { ...c, zOffset: Number(e.target.value) } : c
                        )
                      )
                    }
                  />
                </label>

                <div className="px-ts-row px-ts-row--between">
                  <span className="px-ts-studio__subtitle">Texture: {comp.texture}</span>
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => comp.texture && onJumpToTexture(comp.texture)}
                  >
                    Atlas →
                  </Button>
                </div>
                {textureNames.length > 12 && (
                  <Input
                    size="small"
                    placeholder="Filter layer textures…"
                    value={texSearch}
                    onChange={e => setTexSearch(e.target.value)}
                    aria-label="Filter layer textures"
                  />
                )}
                <div className="px-ts-swatch-strip">
                  {(texSearch.trim()
                    ? textureNames.filter(tex =>
                        tex.toLowerCase().includes(texSearch.trim().toLowerCase())
                      )
                    : textureNames
                  ).map(tex => (
                    <AtlasTextureThumb
                      key={tex}
                      atlasImage={atlasImage}
                      tilesetData={resolvedTileset}
                      textureName={tex}
                      selected={comp.texture === tex}
                      onClick={() =>
                        mutateLayers(`Change layer ${idx + 1} texture`, list =>
                          list.map((c, i) => (i === idx ? { ...c, texture: tex } : c))
                        )
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
          </>
        ) : null}
      </aside>

      {ctxMenu?.data?.name &&
        (() => {
          const { name, itemOrigin, firstTex, layers } = ctxMenu.data;
          const rawTile = resolvedTiles[name] || [];
          const firstGeom = rawTile[0] || '';
          return (
            <ContextMenu
              x={ctxMenu.x}
              y={ctxMenu.y}
              ariaLabel={`Tile actions for ${name}`}
              header={{
                title: name,
                subtitle: `${layers} layer${layers === 1 ? '' : 's'}`,
                badge: itemOrigin || 'local',
                icon: <Layers size={13} />,
              }}
              info={[
                { label: 'Geometry', value: firstGeom || '—' },
                { label: 'Texture', value: firstTex || '—' },
              ]}
              items={[
                {
                  id: 'select-tile',
                  label: 'Select Tile',
                  icon: <Layers size={13} />,
                  onClick: () => onSelectTile(name),
                },
                {
                  id: 'sandbox-tile',
                  label: 'Test in 3D Sandbox',
                  icon: <Play size={13} />,
                  hidden: !onTestInSandbox,
                  onClick: () => onTestInSandbox?.(name),
                },
                {
                  id: 'dup-tile',
                  label: 'Duplicate Tile',
                  icon: <Copy size={13} />,
                  shortcut: 'Ctrl+D',
                  onClick: () => {
                    let copyName = `${name}_COPY`;
                    let n = 2;
                    while (resolvedTiles[copyName]) copyName = `${name}_COPY_${n++}`;
                    bundle.updateTiles(`Duplicate tile ${name}`, prev => ({
                      ...prev,
                      [copyName]: structuredClone(rawTile),
                    }));
                    onSelectTile(copyName);
                  },
                },
                { type: 'separator' },
                {
                  id: 'jump-geom',
                  label: `Inspect Geometry (${firstGeom})`,
                  icon: <Box size={13} />,
                  hidden: !firstGeom || !onJumpToGeometry,
                  onClick: () => onJumpToGeometry?.(firstGeom),
                },
                {
                  id: 'copy-tile-id',
                  label: `Copy Tile ID (${name})`,
                  icon: <Copy size={13} />,
                  onClick: () => copyTextToClipboard(name, toast, `Copied ${name}`),
                },
                { type: 'separator' },
                {
                  id: 'del-tile',
                  label: 'Delete Tile',
                  icon: <Trash2 size={13} />,
                  shortcut: 'Del',
                  danger: true,
                  disabled: itemOrigin === 'inherited',
                  onClick: () => {
                    bundle.updateTiles(`Delete tile ${name}`, prev => {
                      const next = { ...prev };
                      delete next[name];
                      return next;
                    });
                  },
                },
              ]}
              onClose={closeContextMenu}
            />
          );
        })()}
    </section>
  );
}
