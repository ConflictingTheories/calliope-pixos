/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Layer & Mode Inspector Panel
 * ---------------------------------------------------------------
 * Left-dock panel rendering all 9 map editor modes:
 * tiles, sprites, objects, portals, animatedTiles, lights,
 * attributes, triggers, and skybox.
 */

import PropTypes from 'prop-types';
import { ExternalLink } from 'lucide-react';
import { Button, Input, InputNumber, SelectPicker } from '@pixospritz/ui/studio';
import { AssetPicker } from '../../shared/components/AssetPicker.jsx';
import VfxPicker from '../../shared/components/VfxPicker.jsx';
import { resolveScriptAssetPath } from '../../shared/scriptPaths.js';
import { setEditorMode } from '../mapEditorMachines.js';
import { rgbToHex } from '../model/mapDocument.js';
import { FACINGS } from '../model/mapUi.js';
import {
  SURFACE_SNAP_PRESETS,
  ANIMATED_DECOR_KINDS,
  snapPresetLabel,
} from '../model/placementSnap.js';
import { SKYBOX_PRESETS, isPortalSprite } from '../render/mapWebGLRenderer.js';
import { AtmosphereAndLensPanel } from './AtmosphereAndLensPanel.jsx';
import { ProceduralZonePanel } from './ProceduralZonePanel.jsx';
import { CellAttributesPanel } from './CellAttributesPanel.jsx';

/**
 * Renders the MapLayerInspector component.
 * @param {{ editorMode: string, editorModeMachine: Record<string, any>, documentPath: string, entryName: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function MapLayerInspector({
  editorMode,
  editorModeMachine,
  documentPath,
  entryName,
  selectedCell,
  map,
  setMap,
  cells,
  heights,
  attributes,
  setAttributes,
  tileset,
  tiles,
  tileOptions,
  atlasImage,
  currentTool,
  toolMachine,
  selectedTile,
  setSelectedTile,
  currentHeight,
  setCurrentHeight,
  preserveHeight,
  setPreserveHeight,
  heightBrushOp,
  setHeightBrushOp,
  heightHeatmap,
  setHeightHeatmap,
  autotileEnabled,
  setAutotileEnabled,
  showGrid,
  setShowGrid,
  lightsEnabled,
  setLightsEnabled,
  skyboxEnabled,
  setSkyboxEnabled,
  newMapWidth,
  setNewMapWidth,
  newMapHeight,
  setNewMapHeight,
  resizeMap,
  clearMap,
  onGenerateProcedural = null,
  confirm,
  toast,
  sprites,
  setSprites,
  objects,
  animatedTiles,
  lights,
  triggers,
  setTriggers,
  portalEntries,
  selectedSprite,
  setSelectedSprite,
  selectedObject,
  setSelectedObject,
  selectedAnimatedTile,
  setSelectedAnimatedTile,
  selectedLight,
  setSelectedLight,
  setSelectedCell,
  spriteTypeInput,
  setSpriteTypeInput,
  objectTypeInput,
  setObjectTypeInput,
  objectAnimInput,
  setObjectAnimInput,
  objectAnimLoop,
  setObjectAnimLoop,
  objectAnimSpeed,
  setObjectAnimSpeed,
  spriteIdInput,
  setSpriteIdInput,
  spriteFacing,
  setSpriteFacing,
  placementSnapPreset = 'floor_center',
  setPlacementSnapPreset,
  animatedKindInput = 'tile',
  setAnimatedKindInput,
  portalTargetMapInput,
  setPortalTargetMapInput,
  portalTargetPortalInput,
  setPortalTargetPortalInput,
  entityFilter,
  setEntityFilter,
  removeSprite,
  removeObject,
  removeAnimatedTile,
  addLight,
  removeLight,
  availableSprites,
  availableObjects,
  availableModelAssets,
  gltfAnimationsByType,
  availableScripts,
  availableTilesets,
  availableAudio,
  availableModes,
  portalsByMap,
  manifest,
  reloadActiveTileset,
  pushHistory,
  setDirty,
  onOpenAsset,
  onCreateAsset,
  onNewNpc,
  onNewPortal,
}) {
  const openScriptPath = raw => {
    if (!onOpenAsset) return;
    const candidate = resolveScriptAssetPath(raw);
    if (candidate) onOpenAsset(candidate);
  };

  // Render script selector using unified AssetPicker (supports pick, open, and inline create)
  const renderScriptConnector = (label, value, onChange, placeholder = 'scripts/event.pxs') => (
    <AssetPicker
      label={label}
      value={value}
      onChange={onChange}
      options={availableScripts}
      placeholder={placeholder}
      onOpenAsset={onOpenAsset ? () => openScriptPath(value) : null}
      onCreateAsset={onCreateAsset}
      resolveOpenPath={resolveScriptAssetPath}
      createDefaultPath={`scripts/${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pxs`}
    />
  );

  const renderPlacedItem = (item, idx, opts) => {
    const selected = opts.selected === idx;
    const chips = [];
    const matchedModel = availableModelAssets.find(m => m.type === item.type);
    if (matchedModel && matchedModel.format !== 'sprite') {
      chips.push({ label: matchedModel.format.toUpperCase(), warn: false });
    }
    if (item.animation) {
      chips.push({ label: `▶ ${item.animation}`, warn: false });
    }
    if (isPortalSprite(item)) {
      const target = item.zones?.[0];
      chips.push({
        label: target
          ? `→ ${target}${item.targetPortal ? `:${item.targetPortal}` : ''}`
          : 'Unlinked portal',
        warn: !target,
      });
    }
    if (item.behaviors) {
      for (const b of Object.keys(item.behaviors)) {
        chips.push({ label: `⚙ ${b}`, warn: false });
      }
    }
    if (item.scripts && typeof item.scripts === 'object') {
      for (const [hook, file] of Object.entries(item.scripts)) {
        if (file) chips.push({ label: `⚡ ${hook}: ${file}`, warn: false, script: file });
      }
    }

    return (
      <div key={opts.key ?? idx}>
        <div
          className={`map-editor__item${selected ? ' is-selected' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => opts.onToggle(selected ? null : idx)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              opts.onToggle(selected ? null : idx);
            }
          }}
        >
          {opts.swatch && (
            <span className="map-editor__swatch" style={{ background: opts.swatch }} />
          )}
          <span className="map-editor__item-main">
            <span className="map-editor__list-item-title">{opts.title}</span>
            <span className="map-editor__list-item-meta">{opts.meta}</span>
            {chips.length > 0 && (
              <div className="map-editor__chips">
                {chips.map((c, cIdx) => (
                  <span
                    key={cIdx}
                    className={`map-editor__conn-chip${c.warn ? ' map-editor__conn-chip--warn' : ''}`}
                    onClick={e => {
                      if (c.script && onOpenAsset) {
                        e.stopPropagation();
                        openScriptPath(c.script);
                      }
                    }}
                  >
                    {c.label}
                  </span>
                ))}
              </div>
            )}
          </span>
          <button
            type="button"
            className="map-editor__icon-btn map-editor__icon-btn--danger"
            title="Remove"
            aria-label={`Remove ${opts.title}`}
            onClick={e => {
              e.stopPropagation();
              opts.onRemove();
            }}
          >
            ✕
          </button>
        </div>
      </div>
    );
  };

  const placementList = editorMode === 'sprites' ? sprites : objects;
  const placementSelected = editorMode === 'sprites' ? selectedSprite : selectedObject;
  const placementSetSelected = editorMode === 'sprites' ? setSelectedSprite : setSelectedObject;
  const placementRemove = editorMode === 'sprites' ? removeSprite : removeObject;

  const availableTargetMaps = manifest?.maps || Object.keys(portalsByMap);
  const targetPortalsForNew = portalTargetMapInput ? portalsByMap[portalTargetMapInput] || [] : [];

  return (
    <div id="map-mode-panel" role="tabpanel" aria-labelledby={`map-mode-${editorMode}`}>
      {editorMode === 'tiles' && (
        <div className="map-editor__panel map-tiles-panel">
          <div className="map-editor__panel-header">
            <span>Map Canvas &amp; Grid</span>
            <span className="map-editor__count-badge">
              {cells[0]?.length || 0}×{cells.length || 0}
            </span>
          </div>
          <div className="map-editor__panel-body map-tiles-panel__body">
            <div className="map-tiles-panel__card">
              <div className="map-tiles-panel__card-title">Viewport Overlays</div>
              <div className="map-tiles-panel__toggles">
                <button
                  type="button"
                  className={`map-chip${showGrid ? ' is-active' : ''}`}
                  onClick={() => setShowGrid(v => !v)}
                >
                  Grid
                </button>
                <button
                  type="button"
                  className={`map-chip${lightsEnabled ? ' is-active' : ''}`}
                  onClick={() => setLightsEnabled(v => !v)}
                >
                  Lights
                </button>
                <button
                  type="button"
                  className={`map-chip${skyboxEnabled ? ' is-active' : ''}`}
                  onClick={() => setSkyboxEnabled(v => !v)}
                >
                  Skybox
                </button>
                <button
                  type="button"
                  className={`map-chip${heightHeatmap ? ' is-active' : ''}`}
                  onClick={() => setHeightHeatmap(v => !v)}
                >
                  Height Map
                </button>
              </div>
            </div>

            <div className="map-tiles-panel__card">
              <div className="map-tiles-panel__card-title">Grid Dimensions</div>
              <div className="map-tiles-panel__size-grid">
                <label className="map-tiles-panel__dim">
                  <span>W</span>
                  <InputNumber
                    min={1}
                    value={newMapWidth}
                    onChange={v => setNewMapWidth(Math.max(1, Math.round(v)))}
                    aria-label="Map width"
                  />
                </label>
                <span className="map-tiles-panel__times">×</span>
                <label className="map-tiles-panel__dim">
                  <span>H</span>
                  <InputNumber
                    min={1}
                    value={newMapHeight}
                    onChange={v => setNewMapHeight(Math.max(1, Math.round(v)))}
                    aria-label="Map height"
                  />
                </label>
              </div>
              <div className="map-tiles-panel__actions">
                <Button
                  size="sm"
                  appearance="default"
                  onClick={() => resizeMap(newMapWidth, newMapHeight)}
                >
                  Apply Size
                </Button>
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={async () => {
                    if (await confirm('Clear every tile on this map?')) clearMap();
                  }}
                >
                  Clear Tiles
                </Button>
              </div>
            </div>

            {onGenerateProcedural && (
              <ProceduralZonePanel
                width={newMapWidth}
                height={newMapHeight}
                onGenerate={onGenerateProcedural}
                confirm={confirm}
              />
            )}
          </div>
        </div>
      )}

      {(editorMode === 'sprites' || editorMode === 'objects') && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>{editorMode === 'sprites' ? 'Place sprite' : 'Place object'}</span>
          </div>
          <div className="map-editor__panel-body">
            <div className="map-editor__info-banner">
              <span>
                Click an empty cell to place, or click an existing marker in the preview to inspect
                its scripts & behaviors.
              </span>
            </div>
            {editorMode === 'sprites' && (
              <Button
                size="sm"
                appearance="primary"
                onClick={async () => {
                  const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
                  const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
                  const cz = heights[cy]?.[cx] ?? 0;
                  if (onNewNpc) {
                    const mapIdMatch = String(documentPath || entryName || '').match(
                      /(?:^|\/)maps\/([^/]+)\//
                    );
                    onNewNpc({
                      mapId: mapIdMatch?.[1] || map?.id || '',
                      x: cx,
                      y: cy,
                      z: cz,
                      initialId: spriteIdInput.trim(),
                      initialSpriteType: spriteTypeInput,
                      initialFacing: spriteFacing || 'Down',
                    });
                    return;
                  }
                  const npcId = (spriteIdInput || `npc_${sprites.length + 1}`).trim();
                  const scriptPath = `scripts/${npcId}.pxs`;
                  const chosenType = spriteTypeInput || availableSprites[0] || 'characters/npc';
                  const newNpc = {
                    id: npcId,
                    type: chosenType,
                    pos: [cx, cy, cz],
                    facing: spriteFacing || 'Down',
                    scripts: { onInteract: scriptPath },
                  };
                  const nextSprites = [...sprites, newNpc];
                  setSprites(nextSprites);
                  setSelectedSprite(nextSprites.length - 1);
                  setSelectedCell({ x: cx, y: cy });
                  pushHistory(cells, heights, attributes, { sprites: nextSprites });
                  setSpriteIdInput('');
                  if (onCreateAsset) {
                    try {
                      if (!availableSprites.includes(chosenType)) {
                        await onCreateAsset(`sprites/${chosenType}.json`, {
                          open: false,
                        });
                      }
                      await onCreateAsset(scriptPath);
                    } catch {
                      /* ignore if cancelled */
                    }
                  }
                }}
                title="Create NPC script stub, place sprite on map, and open inspector"
              >
                + New NPC (Sprite + Script)
              </Button>
            )}

            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="placement-id">
                ID (auto-generated if blank)
              </label>
              <Input
                id="placement-id"
                value={spriteIdInput}
                onChange={v =>
                  setSpriteIdInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                }
                placeholder="e.g. avatar, chest1"
              />
            </div>

            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="placement-type">
                {editorMode === 'objects' ? 'Model / Object Asset' : 'Type'}
              </label>
              {editorMode === 'objects' ? (
                availableModelAssets.length > 0 ? (
                  <select
                    id="placement-type"
                    className="ps-input"
                    value={objectTypeInput}
                    onChange={e => {
                      const nextType = e.target.value;
                      setObjectTypeInput(nextType);
                      const clips = gltfAnimationsByType[nextType] || [];
                      setObjectAnimInput(clips[0]?.name || '');
                    }}
                  >
                    {availableModelAssets.map(m => (
                      <option key={m.type} value={m.type}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id="placement-type"
                    value={objectTypeInput}
                    onChange={v =>
                      setObjectTypeInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                    }
                    placeholder="e.g. furniture/chest or models/tree"
                  />
                )
              ) : availableSprites.length > 0 ? (
                <SelectPicker
                  data={availableSprites.map(type => ({ value: type, label: type }))}
                  value={spriteTypeInput}
                  onChange={v => setSpriteTypeInput(v)}
                  cleanable={false}
                  block
                />
              ) : (
                <Input
                  id="placement-type"
                  value={spriteTypeInput}
                  onChange={v =>
                    setSpriteTypeInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                  }
                  placeholder="e.g. characters/male"
                />
              )}
            </div>

            {editorMode === 'objects' &&
              (() => {
                const activeModel = availableModelAssets.find(m => m.type === objectTypeInput);
                if (
                  !activeModel ||
                  (activeModel.format !== 'gltf' && activeModel.format !== 'glb')
                ) {
                  return null;
                }
                const clips = gltfAnimationsByType[activeModel.type] || [];
                return (
                  <div className="map-editor__divider">
                    <div className="map-editor__section-title">
                      <span>GLTF Animation ({clips.length})</span>
                    </div>
                    {clips.length > 0 ? (
                      <>
                        <div className="map-editor__field" style={{ marginTop: 6 }}>
                          <label className="map-editor__label" htmlFor="placement-gltf-anim">
                            Default Clip
                          </label>
                          <select
                            id="placement-gltf-anim"
                            className="ps-input"
                            value={objectAnimInput}
                            onChange={e => setObjectAnimInput(e.target.value)}
                          >
                            <option value="">— None (static) —</option>
                            {clips.map(c => (
                              <option key={c.index} value={c.name}>
                                {c.name}
                                {c.duration > 0 ? ` (${c.duration.toFixed(2)}s)` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div
                          className="map-editor__row"
                          style={{ alignItems: 'center', marginTop: 6 }}
                        >
                          <label className="map-editor__toggle">
                            <input
                              type="checkbox"
                              checked={objectAnimLoop}
                              onChange={e => setObjectAnimLoop(e.target.checked)}
                            />
                            Loop
                          </label>
                          <InputNumber
                            min={0}
                            step={0.1}
                            value={objectAnimSpeed}
                            onChange={v => setObjectAnimSpeed(v)}
                            aria-label="Default GLTF animation speed"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="map-editor__hint" style={{ marginTop: 4 }}>
                        No embedded animation clips in this {activeModel.format.toUpperCase()}{' '}
                        model.
                      </div>
                    )}
                  </div>
                );
              })()}

            <div className="map-editor__field">
              <label className="map-editor__label">Facing</label>
              <SelectPicker
                data={FACINGS}
                value={spriteFacing}
                onChange={v => setSpriteFacing(v)}
                cleanable={false}
                block
              />
            </div>

            {editorMode === 'sprites' && setPlacementSnapPreset && (
              <div className="map-editor__field">
                <label className="map-editor__label">Placement Surface Snap</label>
                <div className="map-snap-chips" role="group" aria-label="Sprite placement snap">
                  {SURFACE_SNAP_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className={`map-chip${placementSnapPreset === p.id ? ' is-active' : ''}`}
                      onClick={() => {
                        setPlacementSnapPreset(p.id);
                        if (p.defaultFacing) setSpriteFacing(p.defaultFacing);
                      }}
                      title={p.description}
                    >
                      {p.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>
                  Placed {editorMode === 'sprites' ? 'sprites' : 'objects'} ({placementList.length})
                </span>
              </div>
              {placementList.length > 4 && (
                <input
                  type="search"
                  className="map-toolbar__filter"
                  value={entityFilter}
                  onChange={e => setEntityFilter(e.target.value)}
                  placeholder={`Filter ${editorMode}…`}
                  aria-label={`Filter placed ${editorMode}`}
                  style={{ marginTop: 6 }}
                />
              )}
              <div className="map-editor__scroll-list">
                {placementList
                  .map((item, idx) => ({ item, idx }))
                  .filter(({ item }) => {
                    const q = entityFilter.trim().toLowerCase();
                    if (!q) return true;
                    return `${item.id || ''} ${item.type || ''}`.toLowerCase().includes(q);
                  })
                  .map(({ item, idx }) =>
                    renderPlacedItem(item, idx, {
                      selected: placementSelected,
                      swatch:
                        editorMode === 'sprites'
                          ? isPortalSprite(item)
                            ? '#c084fc'
                            : '#5fd38d'
                          : '#6aa9ff',
                      title: item.id,
                      meta: `${item.type} · [${(item.pos || []).join(', ')}]`,
                      onToggle: placementSetSelected,
                      onRemove: () => placementRemove(idx),
                    })
                  )}
                {placementList.length === 0 && (
                  <div className="map-editor__hint">
                    Nothing placed yet — click the map to add one.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {editorMode === 'portals' && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>Portals ({portalEntries.length})</span>
          </div>
          <div className="map-editor__panel-body">
            <div className="map-editor__info-banner">
              <span>
                Click a cell in the preview to place a portal, or click an existing purple portal to
                link its destination.
              </span>
            </div>
            {onNewPortal && (
              <Button
                size="sm"
                appearance="primary"
                onClick={() => {
                  const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
                  const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
                  const cz = heights[cy]?.[cx] ?? 0;
                  const mapIdMatch = String(documentPath || entryName || '').match(
                    /(?:^|\/)maps\/([^/]+)\//
                  );
                  onNewPortal({
                    mapId: mapIdMatch?.[1] || map?.id || '',
                    x: cx,
                    y: cy,
                    z: cz,
                  });
                }}
                title="Create a one-way, two-way, or federated portal link"
              >
                + New Portal (Two-Way / Link)
              </Button>
            )}
            <div className="map-editor__field">
              <label className="map-editor__label">New Portal ID</label>
              <Input
                value={spriteIdInput}
                onChange={v =>
                  setSpriteIdInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                }
                placeholder="north-door"
              />
            </div>
            <div className="map-editor__field">
              <label className="map-editor__label">Default Target Map</label>
              <select
                className="ps-input"
                value={portalTargetMapInput}
                onChange={e => {
                  setPortalTargetMapInput(e.target.value);
                  setPortalTargetPortalInput('');
                }}
              >
                <option value="">— Select map —</option>
                {availableTargetMaps.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            {portalTargetMapInput && (
              <div className="map-editor__field">
                <label className="map-editor__label">Default Target Portal</label>
                <select
                  className="ps-input"
                  value={portalTargetPortalInput}
                  onChange={e => setPortalTargetPortalInput(e.target.value)}
                >
                  <option value="">— Default spawn —</option>
                  {targetPortalsForNew.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.id} ({p.x}, {p.y})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {setPlacementSnapPreset && (
              <div className="map-editor__field">
                <label className="map-editor__label">Door / Portal Surface Snap</label>
                <div className="map-snap-chips" role="group" aria-label="Portal surface snap">
                  {SURFACE_SNAP_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className={`map-chip${placementSnapPreset === p.id ? ' is-active' : ''}`}
                      onClick={() => {
                        setPlacementSnapPreset(p.id);
                        if (p.defaultFacing) setSpriteFacing(p.defaultFacing);
                      }}
                      title={p.description}
                    >
                      {p.shortLabel}
                    </button>
                  ))}
                </div>
                <div className="map-editor__hint">
                  Snap doors and wall portals cleanly off walls without clipping.
                </div>
              </div>
            )}
            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Map Portals ({portalEntries.length})</span>
              </div>
              <div className="map-editor__scroll-list">
                {portalEntries.map(({ sprite, index }) =>
                  renderPlacedItem(sprite, index, {
                    swatch: '#c084fc',
                    title: sprite.id,
                    meta: `[${(sprite.pos || []).join(', ')}]${sprite.transition?.effect ? ` · ${sprite.transition.effect} ${sprite.transition.duration ?? 450}ms` : ''}`,
                    selected: selectedSprite,
                    onToggle: setSelectedSprite,
                    onRemove: () => removeSprite(index),
                  })
                )}
                {portalEntries.length === 0 && (
                  <div className="map-editor__hint">No portals on this map yet.</div>
                )}
              </div>
            </div>

            {(() => {
              const currentMapId =
                String(documentPath || entryName || '').match(/^maps\/([^/]+)\//)?.[1] ||
                map?.id ||
                null;
              const incoming = [];
              for (const [mId, list] of Object.entries(portalsByMap || {})) {
                if (mId === currentMapId) continue;
                for (const p of list || []) {
                  if (currentMapId && p.targetMap === currentMapId) {
                    incoming.push({ fromMap: mId, portal: p });
                  }
                }
              }
              return (
                <div className="map-editor__divider">
                  <div className="map-editor__section-title">
                    <span>Multi-Zone Connections ({incoming.length} incoming)</span>
                  </div>
                  <div className="map-editor__scroll-list" style={{ marginTop: 6 }}>
                    {incoming.map(({ fromMap, portal }) => (
                      <div key={`${fromMap}:${portal.id}`} className="map-editor__item">
                        <span className="map-editor__swatch" style={{ background: '#38bdf8' }} />
                        <span className="map-editor__item-main">
                          <span className="map-editor__list-item-title">
                            {fromMap} → {portal.targetPortal || 'spawn'}
                          </span>
                          <span className="map-editor__list-item-meta">
                            via {portal.id} ({portal.x}, {portal.y})
                          </span>
                        </span>
                        {onOpenAsset && (
                          <Button
                            size="xs"
                            appearance="ghost"
                            title={`Open maps/${fromMap}/map.json`}
                            onClick={() => onOpenAsset(`maps/${fromMap}/map.json`)}
                          >
                            <ExternalLink size={12} />
                          </Button>
                        )}
                      </div>
                    ))}
                    {incoming.length === 0 && (
                      <div className="map-editor__hint">
                        No incoming portals from other zones yet.
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {editorMode === 'animatedTiles' && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>Animated Tiles &amp; Decor</span>
            <span className="map-editor__count-badge">{animatedTiles.length}</span>
          </div>
          <div className="map-editor__panel-body">
            <div className="map-editor__info-banner">
              <span>
                Place animated floor tiles, wall torches/banners, or ambient sprites. Pick a surface
                snap to align cleanly without wall clipping.
              </span>
            </div>
            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="animated-decor-kind">
                Placement Kind
              </label>
              <select
                id="animated-decor-kind"
                className="ps-input"
                value={animatedKindInput}
                onChange={e => {
                  const nextKind = e.target.value;
                  setAnimatedKindInput?.(nextKind);
                  const meta = ANIMATED_DECOR_KINDS.find(k => k.id === nextKind);
                  if (meta?.defaultSnap && setPlacementSnapPreset) {
                    setPlacementSnapPreset(meta.defaultSnap);
                    const snapMeta = SURFACE_SNAP_PRESETS.find(p => p.id === meta.defaultSnap);
                    if (snapMeta?.defaultFacing) setSpriteFacing(snapMeta.defaultFacing);
                  }
                }}
              >
                {ANIMATED_DECOR_KINDS.map(k => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="map-editor__field">
              <label className="map-editor__label">Sprite / Animation Asset</label>
              {availableSprites.length > 0 ? (
                <SelectPicker
                  data={availableSprites.map(type => ({ value: type, label: type }))}
                  value={spriteTypeInput}
                  onChange={v => setSpriteTypeInput(v)}
                  cleanable={false}
                  block
                />
              ) : (
                <Input
                  value={spriteTypeInput}
                  onChange={v =>
                    setSpriteTypeInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                  }
                  placeholder="e.g. effects/fire"
                />
              )}
            </div>
            {setPlacementSnapPreset && (
              <div className="map-editor__field">
                <label className="map-editor__label">Surface &amp; Wall Snap</label>
                <div className="map-snap-chips" role="group" aria-label="Animated decor snap">
                  {SURFACE_SNAP_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className={`map-chip${placementSnapPreset === p.id ? ' is-active' : ''}`}
                      onClick={() => {
                        setPlacementSnapPreset(p.id);
                        if (p.defaultFacing) setSpriteFacing(p.defaultFacing);
                      }}
                      title={p.description}
                    >
                      {p.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="map-editor__field">
              <label className="map-editor__label">Facing</label>
              <SelectPicker
                data={FACINGS}
                value={spriteFacing}
                onChange={v => setSpriteFacing(v)}
                cleanable={false}
                block
              />
            </div>
            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Placed ({animatedTiles.length})</span>
              </div>
              <div className="map-editor__scroll-list">
                {animatedTiles.map((tile, idx) =>
                  renderPlacedItem(tile, idx, {
                    swatch: tile.kind === 'wall_decor' ? '#38bdf8' : '#e8c65a',
                    title: tile.id || tile.type,
                    meta: `${snapPresetLabel(tile.snapPreset || tile.mountSurface)} · ${tile.type} · [${(tile.pos || []).join(', ')}]`,
                    selected: selectedAnimatedTile,
                    onToggle: next => setSelectedAnimatedTile?.(next),
                    onRemove: () => removeAnimatedTile(idx),
                  })
                )}
                {animatedTiles.length === 0 && (
                  <div className="map-editor__hint">
                    No animated tiles or decor placed yet — click the map to add one.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {editorMode === 'lights' && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>Lights ({lights.length})</span>
            <Button
              size="sm"
              appearance="primary"
              onClick={() => {
                const cx = Math.floor((cells[0]?.length || 0) / 2);
                const cy = Math.floor(cells.length / 2);
                addLight(cx, cy);
              }}
            >
              + Center
            </Button>
          </div>
          <div className="map-editor__panel-body">
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={lightsEnabled}
                onChange={() => setLightsEnabled(v => !v)}
              />
              Preview lights in viewport
            </label>
            <div className="map-editor__scroll-list">
              {lights.map((light, idx) =>
                renderPlacedItem(light, idx, {
                  swatch: rgbToHex(light.color),
                  title: light.id,
                  meta: `[${(light.pos || []).join(', ')}] · intensity ${light.density ?? 1}${light.enabled === false ? ' · off' : ''}`,
                  selected: selectedLight,
                  onToggle: setSelectedLight,
                  onRemove: () => removeLight(idx),
                })
              )}
              {lights.length === 0 && <div className="map-editor__hint">No lights yet.</div>}
            </div>
          </div>
        </div>
      )}

      {editorMode === 'attributes' && (
        <CellAttributesPanel
          cells={cells}
          heights={heights}
          attributes={attributes}
          setAttributes={setAttributes}
          selectedCell={selectedCell}
          setSelectedCell={setSelectedCell}
          pushHistory={pushHistory}
          toast={toast}
        />
      )}

      {editorMode === 'triggers' && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>Map logic</span>
            <Button
              size="sm"
              appearance="primary"
              onClick={() => {
                const newScript = { id: `script-${Date.now()}`, trigger: '' };
                const next = { ...triggers, scripts: [...triggers.scripts, newScript] };
                setTriggers(next);
                pushHistory(cells, heights, attributes, { triggers: next });
              }}
            >
              Add script
            </Button>
          </div>
          <div className="map-editor__panel-body">
            {renderScriptConnector(
              'Select trigger (tile click)',
              triggers.selectTrigger,
              val => {
                setTriggers({ ...triggers, selectTrigger: val });
                setDirty(true);
              },
              'e.g. tile/select_test'
            )}
            {renderScriptConnector(
              'On Load Script (map.onLoad)',
              typeof map?.onLoad === 'string' ? map.onLoad : '',
              val => {
                setMap(prev => ({ ...(prev || {}), onLoad: val || undefined }));
                setDirty(true);
              },
              'e.g. triggers/zone_intro'
            )}
            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Scripts on load ({triggers.scripts.length})</span>
              </div>
              <div className="map-editor__scroll-list">
                {triggers.scripts.map((script, idx) => (
                  <div key={script.id || idx} className="map-editor__item-editor">
                    <div className="map-editor__field">
                      <label className="map-editor__label">ID</label>
                      <Input
                        value={script.id}
                        onChange={v => {
                          const nextId = typeof v === 'string' ? v : (v?.target?.value ?? '');
                          const newScripts = triggers.scripts.map((s, i) =>
                            i === idx ? { ...s, id: nextId } : s
                          );
                          setTriggers({ ...triggers, scripts: newScripts });
                          setDirty(true);
                        }}
                      />
                    </div>
                    {renderScriptConnector(
                      'Trigger',
                      script.trigger,
                      val => {
                        const newScripts = triggers.scripts.map((s, i) =>
                          i === idx ? { ...s, trigger: val } : s
                        );
                        setTriggers({ ...triggers, scripts: newScripts });
                        setDirty(true);
                      },
                      'e.g. zone/room_clear_path'
                    )}
                    <Button
                      size="sm"
                      appearance="primary"
                      color="red"
                      onClick={() => {
                        const next = {
                          ...triggers,
                          scripts: triggers.scripts.filter((_, i) => i !== idx),
                        };
                        setTriggers(next);
                        pushHistory(cells, heights, attributes, { triggers: next });
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
                {triggers.scripts.length === 0 && (
                  <div className="map-editor__hint">No scripts configured.</div>
                )}
              </div>
            </div>

            {(() => {
              const wired = [];
              sprites.forEach((s, idx) => {
                const links = [];
                if (s.selectTrigger) links.push({ hook: 'selectTrigger', path: s.selectTrigger });
                if (s.onStep) links.push({ hook: 'onStep', path: s.onStep });
                if (s.cutscene) links.push({ hook: 'cutscene', path: s.cutscene });
                if (s.scripts && typeof s.scripts === 'object') {
                  for (const [k, v] of Object.entries(s.scripts)) {
                    if (v) links.push({ hook: k, path: v });
                  }
                }
                if (links.length > 0) {
                  wired.push({
                    kind: isPortalSprite(s) ? 'portals' : 'sprites',
                    index: idx,
                    id: s.id,
                    links,
                  });
                }
              });
              objects.forEach((o, idx) => {
                const links = [];
                if (o.selectTrigger) links.push({ hook: 'selectTrigger', path: o.selectTrigger });
                if (o.cutscene) links.push({ hook: 'cutscene', path: o.cutscene });
                if (o.scripts && typeof o.scripts === 'object') {
                  for (const [k, v] of Object.entries(o.scripts)) {
                    if (v) links.push({ hook: k, path: v });
                  }
                }
                if (links.length > 0) {
                  wired.push({ kind: 'objects', index: idx, id: o.id, links });
                }
              });
              return (
                <div className="map-editor__divider">
                  <div className="map-editor__section-title">
                    <span>Wired Entity Triggers ({wired.length})</span>
                  </div>
                  <div className="map-editor__scroll-list" style={{ marginTop: 6 }}>
                    {wired.map(entry => (
                      <div
                        key={`${entry.kind}:${entry.id}:${entry.index}`}
                        className="map-editor__item"
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (entry.kind === 'objects') {
                            setSelectedObject(entry.index);
                            setSelectedSprite(null);
                            setEditorMode(editorModeMachine, 'objects');
                          } else {
                            setSelectedSprite(entry.index);
                            setSelectedObject(null);
                            setEditorMode(editorModeMachine, entry.kind);
                          }
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (entry.kind === 'objects') {
                              setSelectedObject(entry.index);
                              setEditorMode(editorModeMachine, 'objects');
                            } else {
                              setSelectedSprite(entry.index);
                              setEditorMode(editorModeMachine, entry.kind);
                            }
                          }
                        }}
                      >
                        <span
                          className="map-editor__swatch"
                          style={{
                            background:
                              entry.kind === 'portals'
                                ? '#c084fc'
                                : entry.kind === 'objects'
                                  ? '#6aa9ff'
                                  : '#5fd38d',
                          }}
                        />
                        <span className="map-editor__item-main">
                          <span className="map-editor__list-item-title">{entry.id}</span>
                          <div className="map-editor__chips">
                            {entry.links.map((lk, i) => (
                              <span
                                key={i}
                                className="map-editor__conn-chip"
                                title={`Open ${lk.path}`}
                                onClick={e => {
                                  e.stopPropagation();
                                  openScriptPath(lk.path);
                                }}
                              >
                                ⚡ {lk.hook}: {lk.path}
                              </span>
                            ))}
                          </div>
                        </span>
                      </div>
                    ))}
                    {wired.length === 0 && (
                      <div className="map-editor__hint">
                        No sprite, portal, or object triggers wired yet. Select any entity to attach
                        scripts or cutscenes.
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Spatial Trigger Volumes ({(map?.triggerVolumes || []).length})</span>
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={() => {
                    const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
                    const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
                    const cz = heights[cy]?.[cx] ?? 0;
                    const nextVol = {
                      id: `volume_${Date.now()}`,
                      shape: 'aabb',
                      min: [cx, cy, cz],
                      max: [cx + 2, cy + 2, cz + 2],
                      onEnter: '',
                      onExit: '',
                      onlyAvatar: true,
                    };
                    setMap(prev => ({
                      ...(prev || {}),
                      triggerVolumes: [...(prev?.triggerVolumes || []), nextVol],
                    }));
                    setDirty(true);
                  }}
                >
                  + Add
                </Button>
              </div>
              {Array.isArray(map?.contactZones) && map.contactZones.length > 0 && (
                <div className="map-editor__info-banner" style={{ marginTop: 6 }}>
                  <span>
                    {map.contactZones.length} legacy <code>contactZones</code> entry(ies) detected.
                  </span>
                  <Button
                    size="xs"
                    appearance="ghost"
                    onClick={() => {
                      setMap(prev => ({
                        ...(prev || {}),
                        triggerVolumes: [
                          ...(prev?.triggerVolumes || []),
                          ...(prev?.contactZones || []),
                        ],
                        contactZones: undefined,
                      }));
                      setDirty(true);
                    }}
                  >
                    Migrate to triggerVolumes
                  </Button>
                </div>
              )}
              <div className="map-editor__scroll-list" style={{ marginTop: 6 }}>
                {(map?.triggerVolumes || []).map((vol, idx) => {
                  const shape = vol.shape === 'cylinder' ? 'cylinder' : 'aabb';
                  const min = Array.isArray(vol.min) ? vol.min : [0, 0, 0];
                  const max = Array.isArray(vol.max) ? vol.max : [2, 2, 2];
                  const center = Array.isArray(vol.center)
                    ? vol.center
                    : [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2] ?? 0];
                  const updateVol = patch => {
                    const next = (map.triggerVolumes || []).map((it, i) =>
                      i === idx ? { ...it, ...patch } : it
                    );
                    setMap(prev => ({ ...(prev || {}), triggerVolumes: next }));
                    setDirty(true);
                  };
                  return (
                    <div key={vol.id || idx} className="map-editor__item-editor">
                      <div className="map-editor__field">
                        <label className="map-editor__label">Volume ID</label>
                        <Input
                          value={vol.id || ''}
                          onChange={v =>
                            updateVol({
                              id: typeof v === 'string' ? v : (v?.target?.value ?? ''),
                            })
                          }
                        />
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Shape</label>
                        <select
                          className="ps-input"
                          value={shape}
                          onChange={e => {
                            const nextShape = e.target.value;
                            if (nextShape === 'cylinder') {
                              updateVol({
                                shape: 'cylinder',
                                center,
                                radius: vol.radius ?? 1.5,
                                zMin: vol.zMin ?? min[2] ?? -1,
                                zMax: vol.zMax ?? max[2] ?? 3,
                              });
                            } else {
                              updateVol({
                                shape: 'aabb',
                                min: Array.isArray(vol.min)
                                  ? vol.min
                                  : [
                                      center[0] - (vol.radius ?? 1),
                                      center[1] - (vol.radius ?? 1),
                                      vol.zMin ?? 0,
                                    ],
                                max: Array.isArray(vol.max)
                                  ? vol.max
                                  : [
                                      center[0] + (vol.radius ?? 1),
                                      center[1] + (vol.radius ?? 1),
                                      vol.zMax ?? 2,
                                    ],
                              });
                            }
                          }}
                        >
                          <option value="aabb">Box (AABB)</option>
                          <option value="cylinder">Cylinder</option>
                        </select>
                      </div>
                      {shape === 'aabb' ? (
                        <>
                          <div className="map-editor__row" style={{ alignItems: 'center' }}>
                            <span style={{ fontSize: 10 }}>Min</span>
                            {[0, 1, 2].map(axis => (
                              <InputNumber
                                key={axis}
                                step={0.5}
                                value={min[axis] ?? 0}
                                onChange={v => {
                                  const nextMin = [...min];
                                  nextMin[axis] = Number(v) || 0;
                                  updateVol({ min: nextMin });
                                }}
                                aria-label={`Volume min ${['X', 'Y', 'Z'][axis]}`}
                              />
                            ))}
                          </div>
                          <div className="map-editor__row" style={{ alignItems: 'center' }}>
                            <span style={{ fontSize: 10 }}>Max</span>
                            {[0, 1, 2].map(axis => (
                              <InputNumber
                                key={axis}
                                step={0.5}
                                value={max[axis] ?? 0}
                                onChange={v => {
                                  const nextMax = [...max];
                                  nextMax[axis] = Number(v) || 0;
                                  updateVol({ max: nextMax });
                                }}
                                aria-label={`Volume max ${['X', 'Y', 'Z'][axis]}`}
                              />
                            ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="map-editor__row" style={{ alignItems: 'center' }}>
                            <span style={{ fontSize: 10 }}>Ctr</span>
                            {[0, 1, 2].map(axis => (
                              <InputNumber
                                key={axis}
                                step={0.5}
                                value={center[axis] ?? 0}
                                onChange={v => {
                                  const nextCtr = [...center];
                                  nextCtr[axis] = Number(v) || 0;
                                  updateVol({ center: nextCtr });
                                }}
                                aria-label={`Volume center ${['X', 'Y', 'Z'][axis]}`}
                              />
                            ))}
                          </div>
                          <div className="map-editor__row" style={{ alignItems: 'center' }}>
                            <span style={{ fontSize: 10 }}>Rad</span>
                            <InputNumber
                              min={0.1}
                              step={0.25}
                              value={vol.radius ?? 1.5}
                              onChange={v => updateVol({ radius: Math.max(0.1, Number(v) || 1) })}
                              aria-label="Volume radius"
                            />
                            <span style={{ fontSize: 10 }}>Z</span>
                            <InputNumber
                              step={0.5}
                              value={vol.zMin ?? -1}
                              onChange={v => updateVol({ zMin: Number(v) || 0 })}
                              aria-label="Volume zMin"
                            />
                            <InputNumber
                              step={0.5}
                              value={vol.zMax ?? 3}
                              onChange={v => updateVol({ zMax: Number(v) || 0 })}
                              aria-label="Volume zMax"
                            />
                          </div>
                        </>
                      )}
                      {renderScriptConnector(
                        'On Enter',
                        vol.onEnter || vol.trigger || '',
                        val => updateVol({ onEnter: val || undefined }),
                        'scripts/on_enter.pxs'
                      )}
                      {renderScriptConnector(
                        'On Exit',
                        vol.onExit || '',
                        val => updateVol({ onExit: val || undefined }),
                        'scripts/on_exit.pxs'
                      )}
                      <div
                        className="map-editor__row"
                        style={{ alignItems: 'center', justifyContent: 'space-between' }}
                      >
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={vol.onlyAvatar !== false}
                            onChange={e => updateVol({ onlyAvatar: e.target.checked })}
                          />
                          Avatar only
                        </label>
                        <Button
                          size="sm"
                          appearance="primary"
                          color="red"
                          onClick={() => {
                            const next = (map.triggerVolumes || []).filter((_, i) => i !== idx);
                            setMap(prev => ({ ...(prev || {}), triggerVolumes: next }));
                            setDirty(true);
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {(map?.triggerVolumes || []).length === 0 && (
                  <div className="map-editor__hint">No spatial trigger volumes configured.</div>
                )}
              </div>
            </div>

            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Declarative Map VFX Hooks</span>
              </div>
              <div style={{ display: 'grid', gap: 8, marginTop: 6 }}>
                {[
                  { key: 'ambient', label: 'Ambient Zone VFX' },
                  { key: 'onEnter', label: 'On Zone Enter VFX' },
                  { key: 'onTrigger', label: 'On Tile Select / Trigger VFX' },
                ].map(hook => (
                  <div key={hook.key} className="map-editor__field">
                    <label className="map-editor__label">{hook.label}</label>
                    <VfxPicker
                      value={map?.vfxHooks?.[hook.key] || ''}
                      onChange={val => {
                        setMap(prev => ({
                          ...(prev || {}),
                          vfxHooks: { ...(prev?.vfxHooks || {}), [hook.key]: val },
                        }));
                        setDirty(true);
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {editorMode === 'skybox' && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>Sky, Mode & References</span>
          </div>
          <div className="map-editor__panel-body">
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={skyboxEnabled}
                onChange={() => setSkyboxEnabled(v => !v)}
              />
              Preview skybox in viewport
            </label>
            <div className="map-editor__field">
              <label className="map-editor__label">Skybox Shader</label>
              <div className="map-editor__skybox-grid">
                {SKYBOX_PRESETS.map(preset => {
                  const active = (map?.skyboxShader || map?.skybox || 'cosmic') === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`map-editor__skybox-card${active ? ' is-selected' : ''}`}
                      onClick={() => {
                        setMap(prev => ({
                          ...(prev || {}),
                          skyboxShader: preset.id,
                          skybox: preset.id,
                        }));
                        setDirty(true);
                      }}
                    >
                      <div
                        className="map-editor__skybox-swatch"
                        style={{ background: preset.bg }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="map-editor__field">
              <label className="map-editor__label">Tileset Reference</label>
              <div className="map-editor__script-row">
                {availableTilesets.length > 0 ? (
                  <select
                    className="ps-input"
                    value={map?.tileset || ''}
                    onChange={e => {
                      setMap(prev => ({ ...(prev || {}), tileset: e.target.value }));
                      setDirty(true);
                    }}
                  >
                    {!availableTilesets.includes(map?.tileset) && map?.tileset && (
                      <option value={map.tileset}>{map.tileset}</option>
                    )}
                    {availableTilesets.map(ts => (
                      <option key={ts} value={ts}>
                        {ts}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    value={map?.tileset || ''}
                    onChange={v => {
                      const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                      setMap(prev => ({ ...(prev || {}), tileset: val }));
                      setDirty(true);
                    }}
                  />
                )}
                {onOpenAsset && map?.tileset && (
                  <Button
                    size="sm"
                    appearance="ghost"
                    title={`Open tilesets/${map.tileset}/tileset.json`}
                    onClick={() => onOpenAsset(`tilesets/${map.tileset}/tileset.json`)}
                  >
                    <ExternalLink size={12} />
                  </Button>
                )}
              </div>
            </div>

            <div className="map-editor__field">
              <label className="map-editor__label">Default Game Mode</label>
              {availableModes.length > 0 ? (
                <select
                  className="ps-input"
                  value={map?.mode || ''}
                  onChange={e => {
                    setMap(prev => ({ ...(prev || {}), mode: e.target.value }));
                    setDirty(true);
                  }}
                >
                  <option value="">— Default —</option>
                  {availableModes.map(m => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={map?.mode || ''}
                  onChange={v => {
                    const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                    setMap(prev => ({ ...(prev || {}), mode: val }));
                    setDirty(true);
                  }}
                  placeholder="e.g. explore, battle"
                />
              )}
            </div>

            <div className="map-editor__field">
              <label className="map-editor__label">Background Music (BGM)</label>
              <div className="map-editor__script-row">
                {availableAudio.length > 0 ? (
                  <select
                    className="ps-input"
                    value={map?.audioSrc || ''}
                    onChange={e => {
                      setMap(prev => ({ ...(prev || {}), audioSrc: e.target.value }));
                      setDirty(true);
                    }}
                  >
                    <option value="">— None —</option>
                    {map?.audioSrc && !availableAudio.includes(map.audioSrc) && (
                      <option value={map.audioSrc}>{map.audioSrc}</option>
                    )}
                    {availableAudio.map(a => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    value={map?.audioSrc || ''}
                    onChange={v => {
                      const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                      setMap(prev => ({ ...(prev || {}), audioSrc: val }));
                      setDirty(true);
                    }}
                    placeholder="audio/bgm.mp3"
                  />
                )}
                {onOpenAsset && map?.audioSrc && (
                  <Button
                    size="sm"
                    appearance="ghost"
                    title={`Open ${map.audioSrc}`}
                    onClick={() => onOpenAsset(map.audioSrc)}
                  >
                    <ExternalLink size={12} />
                  </Button>
                )}
              </div>
            </div>

            <div className="map-editor__field">
              <label className="map-editor__label">Ambient Sound (Loop)</label>
              <div className="map-editor__script-row">
                {availableAudio.length > 0 ? (
                  <select
                    className="ps-input"
                    value={map?.ambientSound || ''}
                    onChange={e => {
                      setMap(prev => ({
                        ...(prev || {}),
                        ambientSound: e.target.value || undefined,
                      }));
                      setDirty(true);
                    }}
                  >
                    <option value="">— None —</option>
                    {map?.ambientSound && !availableAudio.includes(map.ambientSound) && (
                      <option value={map.ambientSound}>{map.ambientSound}</option>
                    )}
                    {availableAudio.map(a => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    value={map?.ambientSound || ''}
                    onChange={v => {
                      const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                      setMap(prev => ({ ...(prev || {}), ambientSound: val || undefined }));
                      setDirty(true);
                    }}
                    placeholder="audio/wind_loop.ogg"
                  />
                )}
                {onOpenAsset && map?.ambientSound && (
                  <Button
                    size="sm"
                    appearance="ghost"
                    title={`Open ${map.ambientSound}`}
                    onClick={() => onOpenAsset(map.ambientSound)}
                  >
                    <ExternalLink size={12} />
                  </Button>
                )}
              </div>
            </div>

            <AtmosphereAndLensPanel map={map} setMap={setMap} setDirty={setDirty} />

            {/* Looping Ambient Particle Emitters */}
            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Particle Emitters ({(map?.emitters || []).length})</span>
                <Button
                  size="sm"
                  appearance="ghost"
                  onClick={() => {
                    const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
                    const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
                    const cz = (heights[cy]?.[cx] ?? 0) + 1;
                    const nextEmitter = {
                      id: `emitter_${Date.now()}`,
                      preset: 'petals',
                      position: [cx, cy, cz],
                      pos: [cx, cy, cz],
                      rate: 4,
                      radius: 6,
                    };
                    setMap(prev => ({
                      ...(prev || {}),
                      emitters: [...(prev?.emitters || []), nextEmitter],
                    }));
                    setDirty(true);
                  }}
                >
                  + Add
                </Button>
              </div>
              <div className="map-editor__scroll-list">
                {(map?.emitters || []).map((em, idx) => {
                  const pos = Array.isArray(em.position)
                    ? em.position
                    : Array.isArray(em.pos)
                      ? em.pos
                      : [0, 0, 1];
                  const updateEm = patch => {
                    const next = (map.emitters || []).map((it, i) =>
                      i === idx ? { ...it, ...patch } : it
                    );
                    setMap(prev => ({ ...(prev || {}), emitters: next }));
                    setDirty(true);
                  };
                  return (
                    <div key={em.id || idx} className="map-editor__item-editor">
                      <div style={{ display: 'grid', gap: 6 }}>
                        <VfxPicker
                          value={em.preset || 'petals'}
                          onChange={val => updateEm({ preset: val || 'petals' })}
                        />
                        <div className="map-editor__row" style={{ alignItems: 'center' }}>
                          <span style={{ fontSize: 10 }}>XYZ</span>
                          {[0, 1, 2].map(axis => (
                            <InputNumber
                              key={axis}
                              step={0.5}
                              value={pos[axis] ?? 0}
                              onChange={v => {
                                const nextPos = [...pos];
                                nextPos[axis] = Number(v) || 0;
                                updateEm({ position: nextPos, pos: nextPos });
                              }}
                              aria-label={`Emitter ${['X', 'Y', 'Z'][axis]}`}
                            />
                          ))}
                          {selectedCell && (
                            <Button
                              size="xs"
                              appearance="ghost"
                              title={`Move emitter to selected cell (${selectedCell.x}, ${selectedCell.y})`}
                              onClick={() => {
                                const cz = (heights[selectedCell.y]?.[selectedCell.x] ?? 0) + 1;
                                const nextPos = [selectedCell.x, selectedCell.y, cz];
                                updateEm({ position: nextPos, pos: nextPos });
                              }}
                            >
                              Cell
                            </Button>
                          )}
                        </div>
                        <div className="map-editor__row" style={{ alignItems: 'center' }}>
                          <span style={{ fontSize: 10 }}>Rate</span>
                          <InputNumber
                            min={1}
                            max={60}
                            value={em.rate ?? 4}
                            onChange={v => updateEm({ rate: Number(v) || 1 })}
                            aria-label="Emitter rate"
                          />
                          <span style={{ fontSize: 10 }}>Radius</span>
                          <InputNumber
                            min={0}
                            max={30}
                            step={0.5}
                            value={em.radius ?? 6}
                            onChange={v => updateEm({ radius: Number(v) || 0 })}
                            aria-label="Emitter radius"
                          />
                          <Button
                            size="sm"
                            appearance="primary"
                            color="red"
                            onClick={() => {
                              const next = (map.emitters || []).filter((_, i) => i !== idx);
                              setMap(prev => ({ ...(prev || {}), emitters: next }));
                              setDirty(true);
                            }}
                          >
                            ×
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

MapLayerInspector.propTypes = {
  editorMode: PropTypes.string.isRequired,
  editorModeMachine: PropTypes.object.isRequired,
  documentPath: PropTypes.string,
  entryName: PropTypes.string,
  selectedCell: PropTypes.object,
  map: PropTypes.object,
  setMap: PropTypes.func.isRequired,
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  attributes: PropTypes.array.isRequired,
  setAttributes: PropTypes.func,
  tileset: PropTypes.object,
  tiles: PropTypes.object,
  tileOptions: PropTypes.array.isRequired,
  atlasImage: PropTypes.any,
  currentTool: PropTypes.string.isRequired,
  toolMachine: PropTypes.object.isRequired,
  selectedTile: PropTypes.string,
  setSelectedTile: PropTypes.func.isRequired,
  currentHeight: PropTypes.number.isRequired,
  setCurrentHeight: PropTypes.func.isRequired,
  preserveHeight: PropTypes.bool.isRequired,
  setPreserveHeight: PropTypes.func.isRequired,
  heightBrushOp: PropTypes.string.isRequired,
  setHeightBrushOp: PropTypes.func.isRequired,
  heightHeatmap: PropTypes.bool.isRequired,
  setHeightHeatmap: PropTypes.func.isRequired,
  autotileEnabled: PropTypes.bool.isRequired,
  setAutotileEnabled: PropTypes.func.isRequired,
  showGrid: PropTypes.bool.isRequired,
  setShowGrid: PropTypes.func.isRequired,
  lightsEnabled: PropTypes.bool.isRequired,
  setLightsEnabled: PropTypes.func.isRequired,
  skyboxEnabled: PropTypes.bool.isRequired,
  setSkyboxEnabled: PropTypes.func.isRequired,
  newMapWidth: PropTypes.number.isRequired,
  setNewMapWidth: PropTypes.func.isRequired,
  newMapHeight: PropTypes.number.isRequired,
  setNewMapHeight: PropTypes.func.isRequired,
  resizeMap: PropTypes.func.isRequired,
  clearMap: PropTypes.func.isRequired,
  onGenerateProcedural: PropTypes.func,
  confirm: PropTypes.func.isRequired,
  toast: PropTypes.oneOfType([PropTypes.func, PropTypes.object]).isRequired,
  sprites: PropTypes.array.isRequired,
  setSprites: PropTypes.func.isRequired,
  objects: PropTypes.array.isRequired,
  animatedTiles: PropTypes.array.isRequired,
  lights: PropTypes.array.isRequired,
  triggers: PropTypes.object.isRequired,
  setTriggers: PropTypes.func.isRequired,
  portalEntries: PropTypes.array.isRequired,
  selectedSprite: PropTypes.number,
  setSelectedSprite: PropTypes.func.isRequired,
  selectedObject: PropTypes.number,
  setSelectedObject: PropTypes.func.isRequired,
  selectedAnimatedTile: PropTypes.number,
  setSelectedAnimatedTile: PropTypes.func,
  selectedLight: PropTypes.number,
  setSelectedLight: PropTypes.func.isRequired,
  setSelectedCell: PropTypes.func.isRequired,
  spriteTypeInput: PropTypes.string.isRequired,
  setSpriteTypeInput: PropTypes.func.isRequired,
  objectTypeInput: PropTypes.string.isRequired,
  setObjectTypeInput: PropTypes.func.isRequired,
  objectAnimInput: PropTypes.string.isRequired,
  setObjectAnimInput: PropTypes.func.isRequired,
  objectAnimLoop: PropTypes.bool.isRequired,
  setObjectAnimLoop: PropTypes.func.isRequired,
  objectAnimSpeed: PropTypes.number.isRequired,
  setObjectAnimSpeed: PropTypes.func.isRequired,
  spriteIdInput: PropTypes.string.isRequired,
  setSpriteIdInput: PropTypes.func.isRequired,
  spriteFacing: PropTypes.string.isRequired,
  setSpriteFacing: PropTypes.func.isRequired,
  placementSnapPreset: PropTypes.string,
  setPlacementSnapPreset: PropTypes.func,
  animatedKindInput: PropTypes.string,
  setAnimatedKindInput: PropTypes.func,
  portalTargetMapInput: PropTypes.string.isRequired,
  setPortalTargetMapInput: PropTypes.func.isRequired,
  portalTargetPortalInput: PropTypes.string.isRequired,
  setPortalTargetPortalInput: PropTypes.func.isRequired,
  entityFilter: PropTypes.string.isRequired,
  setEntityFilter: PropTypes.func.isRequired,
  removeSprite: PropTypes.func.isRequired,
  removeObject: PropTypes.func.isRequired,
  removeAnimatedTile: PropTypes.func.isRequired,
  addLight: PropTypes.func.isRequired,
  removeLight: PropTypes.func.isRequired,
  availableSprites: PropTypes.array.isRequired,
  availableObjects: PropTypes.array.isRequired,
  availableModelAssets: PropTypes.array.isRequired,
  gltfAnimationsByType: PropTypes.object.isRequired,
  availableScripts: PropTypes.array.isRequired,
  availableTilesets: PropTypes.array.isRequired,
  availableAudio: PropTypes.array.isRequired,
  availableModes: PropTypes.array.isRequired,
  portalsByMap: PropTypes.object.isRequired,
  manifest: PropTypes.object,
  reloadActiveTileset: PropTypes.func.isRequired,
  pushHistory: PropTypes.func.isRequired,
  setDirty: PropTypes.func.isRequired,
  onOpenAsset: PropTypes.func,
  onCreateAsset: PropTypes.func,
  onNewNpc: PropTypes.func,
  onNewPortal: PropTypes.func,
};
