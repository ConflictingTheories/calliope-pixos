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
import { Button, Input, InputNumber, SelectPicker } from '../../ui';
import { AssetPicker } from '../../shared/components/AssetPicker.jsx';
import VfxPicker from '../../shared/components/VfxPicker.jsx';
import { setEditorMode } from '../mapEditorMachines.js';
import { rgbToHex } from '../model/mapDocument.js';
import { FACINGS } from '../model/mapUi.js';
import { SKYBOX_PRESETS, isPortalSprite } from '../render/mapWebGLRenderer.js';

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
    if (!raw || !onOpenAsset) return;
    const clean = raw.trim();
    if (!clean) return;
    const candidate =
      clean.endsWith('.pxs') || clean.endsWith('.pxc')
        ? clean
        : clean.startsWith('scripts/') || clean.startsWith('triggers/')
          ? `${clean}.pxs`
          : `scripts/${clean}.pxs`;
    onOpenAsset(candidate);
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
      resolveOpenPath={raw => {
        const clean = String(raw || '').trim();
        if (!clean) return '';
        return clean.endsWith('.pxs') || clean.endsWith('.pxc')
          ? clean
          : clean.startsWith('scripts/') || clean.startsWith('triggers/')
            ? `${clean}.pxs`
            : `scripts/${clean}.pxs`;
      }}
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
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Grid & View</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__row" style={{ flexWrap: 'wrap' }}>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={showGrid}
                            onChange={() => setShowGrid(v => !v)}
                          />
                          Show grid
                        </label>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={lightsEnabled}
                            onChange={() => setLightsEnabled(v => !v)}
                          />
                          Preview lights
                        </label>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={skyboxEnabled}
                            onChange={() => setSkyboxEnabled(v => !v)}
                          />
                          Preview skybox
                        </label>
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Grid size</label>
                        <div className="map-editor__row">
                          <InputNumber
                            min={1}
                            value={newMapWidth}
                            onChange={v => setNewMapWidth(Math.max(1, Math.round(v)))}
                            aria-label="Map width"
                          />
                          <span className="map-editor__hint">×</span>
                          <InputNumber
                            min={1}
                            value={newMapHeight}
                            onChange={v => setNewMapHeight(Math.max(1, Math.round(v)))}
                            aria-label="Map height"
                          />
                          <Button
                            size="sm"
                            appearance="default"
                            onClick={() => resizeMap(newMapWidth, newMapHeight)}
                          >
                            Resize
                          </Button>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        appearance="ghost"
                        onClick={async () => {
                          if (await confirm('Clear every tile on this map?')) clearMap();
                        }}
                      >
                        Clear all tiles
                      </Button>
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
                          Click an empty cell to place, or click an existing marker in the preview
                          to inspect its scripts & behaviors.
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
                            const chosenType =
                              spriteTypeInput || availableSprites[0] || 'characters/npc';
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
                                setObjectTypeInput(
                                  typeof v === 'string' ? v : (v?.target?.value ?? '')
                                )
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
                              setSpriteTypeInput(
                                typeof v === 'string' ? v : (v?.target?.value ?? '')
                              )
                            }
                            placeholder="e.g. characters/male"
                          />
                        )}
                      </div>

                      {editorMode === 'objects' &&
                        (() => {
                          const activeModel = availableModelAssets.find(
                            m => m.type === objectTypeInput
                          );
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
                                    <label
                                      className="map-editor__label"
                                      htmlFor="placement-gltf-anim"
                                    >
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
                                  No embedded animation clips in this{' '}
                                  {activeModel.format.toUpperCase()} model.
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

                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>
                            Placed {editorMode === 'sprites' ? 'sprites' : 'objects'} (
                            {placementList.length})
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
                              return `${item.id || ''} ${item.type || ''}`
                                .toLowerCase()
                                .includes(q);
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
                          Click a cell in the preview to place a portal, or click an existing purple
                          portal to link its destination.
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
                                  <span
                                    className="map-editor__swatch"
                                    style={{ background: '#38bdf8' }}
                                  />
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
                      <span>Animated tiles</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__info-banner">
                        <span>
                          Click a cell to place an animated sprite (fire, water, fixtures).
                        </span>
                      </div>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Sprite type</label>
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
                              setSpriteTypeInput(
                                typeof v === 'string' ? v : (v?.target?.value ?? '')
                              )
                            }
                            placeholder="e.g. effects/fire"
                          />
                        )}
                      </div>
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Placed ({animatedTiles.length})</span>
                        </div>
                        <div className="map-editor__scroll-list">
                          {animatedTiles.map((tile, idx) =>
                            renderPlacedItem(tile, idx, {
                              swatch: '#e8c65a',
                              title: tile.type,
                              meta: `Animated · [${(tile.pos || []).join(', ')}]`,
                              selected: -1,
                              onToggle: () => {},
                              onRemove: () => removeAnimatedTile(idx),
                            })
                          )}
                          {animatedTiles.length === 0 && (
                            <div className="map-editor__hint">No animated tiles placed yet.</div>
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
                        {lights.length === 0 && (
                          <div className="map-editor__hint">No lights yet.</div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {editorMode === 'attributes' && (
                  <div className="map-editor__panel">
                    <div className="map-editor__panel-header">
                      <span>Cell Attributes</span>
                    </div>
                    <div className="map-editor__panel-body">
                      <div className="map-editor__info-banner">
                        <span>
                          Click any cell in the preview to inspect & edit its walkability, geo
                          panel, and event script in the right inspector.
                        </span>
                      </div>
                    </div>
                  </div>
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
                                    const nextId =
                                      typeof v === 'string' ? v : (v?.target?.value ?? '');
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
                          if (s.selectTrigger)
                            links.push({ hook: 'selectTrigger', path: s.selectTrigger });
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
                          if (o.selectTrigger)
                            links.push({ hook: 'selectTrigger', path: o.selectTrigger });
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
                                  No sprite, portal, or object triggers wired yet. Select any entity
                                  to attach scripts or cutscenes.
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}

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
                            const active =
                              (map?.skyboxShader || map?.skybox || 'cosmic') === preset.id;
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

                      {/* Atmosphere & Sun/Fog Lighting */}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Atmosphere &amp; Fog</span>
                        </div>
                        <div className="map-editor__field">
                          <label className="map-editor__label">Sun Color &amp; Intensity</label>
                          <div className="map-editor__row">
                            <input
                              type="color"
                              aria-label="Sun color"
                              value={
                                Array.isArray(map?.atmosphere?.sunColor)
                                  ? `#${map.atmosphere.sunColor
                                      .map(c =>
                                        Math.round(Math.max(0, Math.min(1, c)) * 255)
                                          .toString(16)
                                          .padStart(2, '0')
                                      )
                                      .join('')}`
                                  : '#fff4db'
                              }
                              onChange={e => {
                                const hex = e.target.value.replace('#', '');
                                const rgb = [
                                  parseInt(hex.slice(0, 2), 16) / 255,
                                  parseInt(hex.slice(2, 4), 16) / 255,
                                  parseInt(hex.slice(4, 6), 16) / 255,
                                ];
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: { ...(prev?.atmosphere || {}), sunColor: rgb },
                                }));
                                setDirty(true);
                              }}
                            />
                            <InputNumber
                              min={0}
                              max={3}
                              step={0.1}
                              value={map?.atmosphere?.sunIntensity ?? 1.15}
                              onChange={v => {
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: {
                                    ...(prev?.atmosphere || {}),
                                    sunIntensity: Number(v) || 0,
                                  },
                                }));
                                setDirty(true);
                              }}
                              aria-label="Sun intensity"
                            />
                          </div>
                        </div>
                        <div className="map-editor__field">
                          <label className="map-editor__label">Sun Direction (X, Y, Z)</label>
                          <div className="map-editor__row">
                            {[0, 1, 2].map(axis => (
                              <InputNumber
                                key={axis}
                                step={0.1}
                                value={
                                  (Array.isArray(map?.atmosphere?.sunDirection)
                                    ? map.atmosphere.sunDirection[axis]
                                    : [0.45, -0.55, 0.7][axis]) ?? 0
                                }
                                onChange={v => {
                                  const cur = Array.isArray(map?.atmosphere?.sunDirection)
                                    ? [...map.atmosphere.sunDirection]
                                    : [0.45, -0.55, 0.7];
                                  cur[axis] = Number(v) || 0;
                                  setMap(prev => ({
                                    ...(prev || {}),
                                    atmosphere: { ...(prev?.atmosphere || {}), sunDirection: cur },
                                  }));
                                  setDirty(true);
                                }}
                                aria-label={`Sun direction axis ${axis}`}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="map-editor__field">
                          <label className="map-editor__label">Fog Color &amp; Density</label>
                          <div className="map-editor__row">
                            <input
                              type="color"
                              aria-label="Fog color"
                              value={
                                Array.isArray(map?.atmosphere?.fogColor)
                                  ? `#${map.atmosphere.fogColor
                                      .map(c =>
                                        Math.round(Math.max(0, Math.min(1, c)) * 255)
                                          .toString(16)
                                          .padStart(2, '0')
                                      )
                                      .join('')}`
                                  : '#1e2838'
                              }
                              onChange={e => {
                                const hex = e.target.value.replace('#', '');
                                const rgb = [
                                  parseInt(hex.slice(0, 2), 16) / 255,
                                  parseInt(hex.slice(2, 4), 16) / 255,
                                  parseInt(hex.slice(4, 6), 16) / 255,
                                ];
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: { ...(prev?.atmosphere || {}), fogColor: rgb },
                                }));
                                setDirty(true);
                              }}
                            />
                            <InputNumber
                              min={0}
                              max={1}
                              step={0.05}
                              value={map?.atmosphere?.fogDensity ?? 0.35}
                              onChange={v => {
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: {
                                    ...(prev?.atmosphere || {}),
                                    fogDensity: Number(v) || 0,
                                  },
                                }));
                                setDirty(true);
                              }}
                              aria-label="Fog density"
                            />
                            <InputNumber
                              min={0}
                              max={2}
                              step={0.05}
                              value={map?.atmosphere?.fogHeightFalloff ?? 0.25}
                              onChange={v => {
                                setMap(prev => ({
                                  ...(prev || {}),
                                  atmosphere: {
                                    ...(prev?.atmosphere || {}),
                                    fogHeightFalloff: Number(v) || 0,
                                  },
                                }));
                                setDirty(true);
                              }}
                              aria-label="Fog height falloff"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Post-Processing Stack Overrides */}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Post-Processing (Map Override)</span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                          {[
                            {
                              key: 'bloom',
                              label: 'Bloom',
                              defaults: { threshold: 0.78, intensity: 0.55 },
                            },
                            {
                              key: 'vignette',
                              label: 'Vignette',
                              defaults: { intensity: 0.35, radius: 0.65 },
                            },
                            {
                              key: 'chromaticAberration',
                              label: 'Chromatic',
                              defaults: { intensity: 0.004 },
                            },
                            {
                              key: 'crt',
                              label: 'CRT',
                              defaults: { curvature: 3.5, scanlineIntensity: 0.2 },
                            },
                          ].map(fx => (
                            <label key={fx.key} className="map-editor__toggle">
                              <input
                                type="checkbox"
                                checked={Boolean(map?.postProcessing?.[fx.key]?.enabled)}
                                onChange={e => {
                                  const checked = e.target.checked;
                                  setMap(prev => ({
                                    ...(prev || {}),
                                    postProcessing: {
                                      ...(prev?.postProcessing || {}),
                                      [fx.key]: {
                                        ...fx.defaults,
                                        ...(prev?.postProcessing?.[fx.key] || {}),
                                        enabled: checked,
                                      },
                                    },
                                  }));
                                  setDirty(true);
                                }}
                              />
                              {fx.label}
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* Looping Ambient Particle Emitters */}
                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Particle Emitters ({(map?.emitters || []).length})</span>
                          <Button
                            size="sm"
                            appearance="ghost"
                            onClick={() => {
                              const cx =
                                selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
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
                                          const cz =
                                            (heights[selectedCell.y]?.[selectedCell.x] ?? 0) + 1;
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
                                        const next = (map.emitters || []).filter(
                                          (_, i) => i !== idx
                                        );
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
