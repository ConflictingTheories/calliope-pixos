/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Entity & Cell Inspector
 * ---------------------------------------------------------------
 * Contextual right-hand inspector for selected sprites, portals,
 * 3D/2D objects, lights, or map cells.
 */

import { Fragment } from 'react';
import PropTypes from 'prop-types';
import { ExternalLink } from 'lucide-react';
import { Button, Input, InputNumber, SelectPicker } from '@pixospritz/ui/studio';
import { AssetPicker } from '../../shared/components/AssetPicker.jsx';
import { resolveScriptAssetPath } from '../../shared/scriptPaths.js';
import { inBounds, rgbToHex, hexToRgb } from '../model/mapDocument.js';
import { FACINGS } from '../model/mapUi.js';
import {
  SURFACE_SNAP_PRESETS,
  ANIMATED_DECOR_KINDS,
  OBJECT_CONTACT_MODES,
  computeSnappedPlacement,
} from '../model/placementSnap.js';
import { BUILT_IN_BEHAVIORS, SCRIPT_HOOKS, isPortalSprite } from '../render/mapWebGLRenderer.js';

/**
 * Renders the MapEntityInspector component.
 * @param {{ editorMode: string, cells: Array<any>, heights: Array<any>, attributes: Array<any>, [key: string]: any }} props - Component props.
 * @returns {*}
 */
export function MapEntityInspector({
  editorMode,
  cells,
  heights,
  attributes,
  setAttributes,
  sprites,
  setSprites,
  objects,
  setObjects,
  animatedTiles = [],
  setAnimatedTiles,
  lights,
  setLights,
  selectedSprite,
  setSelectedSprite,
  selectedObject,
  setSelectedObject,
  selectedAnimatedTile,
  setSelectedAnimatedTile,
  selectedLight,
  setSelectedLight,
  selectedCell,
  setSelectedCell,
  updateSprite,
  removeSprite,
  updateObject,
  removeObject,
  updateAnimatedTile,
  removeAnimatedTile,
  updateLight,
  removeLight,
  availableSprites,
  availableObjects,
  availableModelAssets,
  gltfAnimationsByType,
  availableScripts,
  portalsByMap,
  manifest,
  pushHistory,
  onOpenAsset,
  onCreateAsset,
  toast,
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

  // Contextual Inspector for Sprite / Object / Portal / Light
  const renderEntityInspector = (item, idx, updateFn, removeFn, kind) => {
    const pos = Array.isArray(item.pos) ? item.pos : [0, 0, 0];
    const setPosAxis = (axis, value) => {
      const nextPos = [...pos];
      nextPos[axis] = value;
      updateFn(idx, { pos: nextPos });
    };
    const isPortal = kind === 'portals' || isPortalSprite(item);
    const behaviors = item.behaviors || {};
    const scripts = item.scripts || {};
    const targetMap = item.zones?.[0] || '';
    const targetPortals = targetMap ? portalsByMap[targetMap] || [] : [];
    const availableMaps = manifest?.maps || Object.keys(portalsByMap);

    const duplicateEntity = () => {
      const copy = JSON.parse(JSON.stringify(item));
      copy.id = `${item.id || kind}_copy`;
      copy.pos = [
        Math.min((cells[0]?.length || 1) - 1, (pos[0] ?? 0) + 1),
        pos[1] ?? 0,
        pos[2] ?? 0,
      ];
      if (kind === 'light') {
        const nextLights = [...lights, copy];
        setLights(nextLights);
        setSelectedLight(nextLights.length - 1);
        pushHistory(cells, heights, attributes, { lights: nextLights });
      } else if (kind === 'objects') {
        const nextObjects = [...objects, copy];
        setObjects(nextObjects);
        setSelectedObject(nextObjects.length - 1);
        pushHistory(cells, heights, attributes, { objects: nextObjects });
      } else if (kind === 'animatedTile' && setAnimatedTiles) {
        const nextAnimated = [...animatedTiles, copy];
        setAnimatedTiles(nextAnimated);
        setSelectedAnimatedTile?.(nextAnimated.length - 1);
        pushHistory(cells, heights, attributes, { animatedTiles: nextAnimated });
      } else {
        const nextSprites = [...sprites, copy];
        setSprites(nextSprites);
        setSelectedSprite(nextSprites.length - 1);
        pushHistory(cells, heights, attributes, { sprites: nextSprites });
      }
      toast.success(`Duplicated "${copy.id}"`);
    };

    const nudgePos = (dx, dy) => {
      const nx = Math.max(0, Math.min((cells[0]?.length || 1) - 1, (pos[0] ?? 0) + dx));
      const ny = Math.max(0, Math.min(cells.length - 1, (pos[1] ?? 0) + dy));
      updateFn(idx, { pos: [nx, ny, pos[2] ?? 0] });
    };

    const applySnapPreset = (presetId, customClearance) => {
      const cellX = Math.round(pos[0] ?? 0);
      const cellY = Math.round(pos[1] ?? 0);
      const groundZ = heights[cellY]?.[cellX] ?? 0;
      const cellAttr = attributes[cellY]?.[cellX];
      const upperZ = typeof cellAttr?.upperZ === 'number' ? cellAttr.upperZ : null;
      const snapped = computeSnappedPlacement({
        cellX,
        cellY,
        groundZ,
        upperZ,
        preset: presetId,
        facing: item.facing || 'Down',
        clearance: customClearance ?? item.depthBias ?? 0.06,
      });
      updateFn(idx, {
        pos: snapped.pos,
        facing: snapped.facing,
        mountSurface: snapped.mountSurface,
        snapPreset: snapped.snapPreset,
        depthBias: snapped.depthBias,
      });
    };

    return (
      <div className="map-editor__panel">
        <div className="map-editor__panel-header">
          <span>
            {isPortal
              ? 'Portal'
              : kind === 'light'
                ? 'Light'
                : kind === 'objects'
                  ? 'Object'
                  : kind === 'animatedTile'
                    ? 'Animated Decor'
                    : 'Sprite'}
            : {item.id || item.type}
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <Button size="sm" appearance="ghost" onClick={duplicateEntity} title="Duplicate entity">
              Duplicate
            </Button>
            <Button size="sm" appearance="primary" color="red" onClick={() => removeFn(idx)}>
              Remove
            </Button>
          </div>
        </div>
        <div className="map-editor__panel-body">
          <div className="map-editor__field">
            <label className="map-editor__label">ID</label>
            <Input
              value={item.id || ''}
              onChange={v =>
                updateFn(idx, { id: typeof v === 'string' ? v : (v?.target?.value ?? '') })
              }
            />
          </div>

          {kind === 'sprites' &&
            !isPortal &&
            (() => {
              const effectiveBinding =
                item.actorBinding ||
                (item.isAvatarSpawn || item.id === 'avatar'
                  ? 'player_avatar'
                  : item.characterId
                    ? 'character'
                    : 'prop');
              const manifestChars = Array.isArray(manifest?.characters)
                ? manifest.characters.map(c =>
                    String(c)
                      .replace(/^characters\//, '')
                      .replace(/\.json$/i, '')
                  )
                : [];
              const defaultAvatarId = manifest?.player?.defaultCharacterId || '';
              const byocOn = Boolean(manifest?.byoc?.enabled);

              return (
                <div className="map-editor__divider">
                  <div className="map-editor__section-title">
                    <span>Actor &amp; Avatar Binding</span>
                    {effectiveBinding === 'player_avatar' && (
                      <span className="map-editor__meta-pill">★ Player Avatar</span>
                    )}
                  </div>
                  <div className="map-editor__field" style={{ marginTop: 6 }}>
                    <label className="map-editor__label" htmlFor="inspector-actor-binding">
                      Actor Role on Map
                    </label>
                    <select
                      id="inspector-actor-binding"
                      className="ps-input"
                      value={effectiveBinding}
                      onChange={e => {
                        const nextRole = e.target.value;
                        if (nextRole === 'player_avatar') {
                          updateFn(idx, {
                            actorBinding: 'player_avatar',
                            isAvatarSpawn: true,
                            partySlot: undefined,
                            characterId: item.characterId || defaultAvatarId || undefined,
                          });
                        } else if (nextRole === 'party_follower') {
                          updateFn(idx, {
                            actorBinding: 'party_follower',
                            isAvatarSpawn: false,
                            partySlot: item.partySlot || 1,
                          });
                        } else if (nextRole === 'character') {
                          updateFn(idx, {
                            actorBinding: 'character',
                            isAvatarSpawn: false,
                            partySlot: undefined,
                            characterId: item.characterId || item.type || item.id || '',
                          });
                        } else {
                          updateFn(idx, {
                            actorBinding: 'prop',
                            isAvatarSpawn: false,
                            partySlot: undefined,
                            characterId: undefined,
                          });
                        }
                      }}
                    >
                      <option value="player_avatar">
                        ★ Player Avatar Spawn (Active Leader / .pxa)
                      </option>
                      <option value="party_follower">Party Follower Slot</option>
                      <option value="character">Character / NPC Sheet</option>
                      <option value="prop">World Prop / Generic Sprite</option>
                    </select>
                  </div>

                  {effectiveBinding === 'player_avatar' && (
                    <div className="map-editor__hint" style={{ marginTop: 4 }}>
                      Spawns the active player / party leader here
                      {defaultAvatarId ? ` (default: ${defaultAvatarId})` : ''}.
                      {byocOn
                        ? ` BYOC (${manifest.byoc.policy || 'base-only'}) active: .pxa avatar overrides default.`
                        : ''}
                    </div>
                  )}

                  {effectiveBinding === 'party_follower' && (
                    <div className="map-editor__field" style={{ marginTop: 6 }}>
                      <label className="map-editor__label">Follower Slot Index (1–11)</label>
                      <InputNumber
                        min={1}
                        max={11}
                        value={item.partySlot ?? 1}
                        onChange={v => updateFn(idx, { partySlot: Math.max(1, Number(v) || 1) })}
                        aria-label="Party follower slot"
                      />
                    </div>
                  )}

                  {(effectiveBinding === 'character' || effectiveBinding === 'player_avatar') && (
                    <div className="map-editor__field" style={{ marginTop: 6 }}>
                      <label className="map-editor__label">
                        {effectiveBinding === 'player_avatar'
                          ? 'Fallback Character Sheet (optional)'
                          : 'Linked Character Sheet ID'}
                      </label>
                      <div className="map-editor__script-row">
                        <input
                          type="text"
                          className="ps-input"
                          list="map-inspector-characters-list"
                          placeholder={defaultAvatarId || 'e.g. soraia'}
                          value={item.characterId || ''}
                          onChange={e =>
                            updateFn(idx, { characterId: e.target.value.trim() || undefined })
                          }
                        />
                        {onOpenAsset && (item.characterId || defaultAvatarId) && (
                          <Button
                            size="sm"
                            appearance="ghost"
                            title={`Open characters/${item.characterId || defaultAvatarId}.json`}
                            onClick={() =>
                              onOpenAsset(`characters/${item.characterId || defaultAvatarId}.json`)
                            }
                          >
                            <ExternalLink size={12} />
                          </Button>
                        )}
                      </div>
                      <datalist id="map-inspector-characters-list">
                        {manifestChars.map(cid => (
                          <option key={cid} value={cid} />
                        ))}
                      </datalist>
                    </div>
                  )}
                </div>
              );
            })()}

          {kind !== 'light' &&
            (() => {
              const matchedModel =
                kind === 'objects' ? availableModelAssets.find(m => m.type === item.type) : null;
              const openPath = matchedModel?.path || `sprites/${item.type}.json`;
              const isGltfModel =
                kind === 'objects' &&
                (matchedModel?.format === 'gltf' ||
                  matchedModel?.format === 'glb' ||
                  Boolean(item.animation));
              const modelClips = isGltfModel ? gltfAnimationsByType[item.type] || [] : [];
              const scaleArr = Array.isArray(item.scale)
                ? item.scale
                : typeof item.scale === 'number'
                  ? [item.scale, item.scale, item.scale]
                  : [1, 1, 1];
              const rotArr = Array.isArray(item.rotation) ? item.rotation : [0, 0, 0];

              return (
                <>
                  <div className="map-editor__field">
                    <label className="map-editor__label">
                      {kind === 'objects' ? 'Model / Object Asset' : 'Sprite / Asset Type'}
                    </label>
                    <div className="map-editor__script-row">
                      {kind === 'objects' && availableModelAssets.length > 0 ? (
                        <select
                          className="ps-input"
                          aria-label="Object model asset"
                          value={item.type || ''}
                          onChange={e => {
                            const nextType = e.target.value;
                            const nextModel = availableModelAssets.find(m => m.type === nextType);
                            const nextClips = gltfAnimationsByType[nextType] || [];
                            const patch = {
                              type: nextType,
                              mtl: nextModel?.mtl || undefined,
                            };
                            if (nextModel?.format === 'gltf' || nextModel?.format === 'glb') {
                              patch.animation = nextClips[0]?.name || '';
                              if (patch.animation) {
                                patch.animationAutoplay = item.animationAutoplay !== false;
                                patch.animationLoop = item.animationLoop !== false;
                                patch.animationSpeed = item.animationSpeed ?? 1;
                              }
                            } else {
                              patch.animation = undefined;
                            }
                            updateFn(idx, patch);
                          }}
                        >
                          {item.type && !availableModelAssets.some(m => m.type === item.type) && (
                            <option value={item.type}>{item.type}</option>
                          )}
                          {availableModelAssets.map(m => (
                            <option key={m.type} value={m.type}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          value={item.type || ''}
                          onChange={v =>
                            updateFn(idx, {
                              type: typeof v === 'string' ? v : (v?.target?.value ?? ''),
                            })
                          }
                        />
                      )}
                      {onOpenAsset && item.type && (
                        <Button
                          size="sm"
                          appearance="ghost"
                          title={`Open ${openPath}`}
                          onClick={() => onOpenAsset(openPath)}
                        >
                          <ExternalLink size={12} />
                        </Button>
                      )}
                    </div>
                    {kind === 'objects' && (matchedModel?.format === 'obj' || item.mtl) && (
                      <div className="map-editor__hint" style={{ marginTop: 4 }}>
                        Material (.mtl): <code>{item.mtl || matchedModel?.mtl || 'none'}</code>
                      </div>
                    )}
                  </div>

                  {kind === 'objects' && (
                    <>
                      <div className="map-editor__field">
                        <label className="map-editor__label">Scale X / Y / Z</label>
                        <div className="map-editor__row">
                          {['X', 'Y', 'Z'].map((axis, i) => (
                            <InputNumber
                              key={axis}
                              step={0.1}
                              min={0.05}
                              value={scaleArr[i] ?? 1}
                              onChange={v => {
                                const next = [...scaleArr];
                                next[i] = v;
                                updateFn(idx, { scale: next });
                              }}
                              aria-label={`${axis} scale`}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="map-editor__field">
                        <label className="map-editor__label">Rotation X / Y / Z (°)</label>
                        <div className="map-editor__row">
                          {['X', 'Y', 'Z'].map((axis, i) => (
                            <InputNumber
                              key={axis}
                              step={15}
                              value={rotArr[i] ?? 0}
                              onChange={v => {
                                const next = [...rotArr];
                                next[i] = v;
                                updateFn(idx, { rotation: next });
                              }}
                              aria-label={`${axis} rotation`}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="map-editor__divider">
                        <div className="map-editor__section-title">
                          <span>Contact &amp; Walkable Surface</span>
                        </div>
                        <div className="map-editor__field" style={{ marginTop: 6 }}>
                          <label className="map-editor__label" htmlFor="inspector-object-contact">
                            Collision / Walkability Mode
                          </label>
                          <select
                            id="inspector-object-contact"
                            className="ps-input"
                            value={item.contactMode || 'solid'}
                            onChange={e => {
                              const nextMode = e.target.value;
                              updateFn(idx, {
                                contactMode: nextMode,
                                ...(nextMode === 'walkable_top'
                                  ? {
                                      surfaceOffsetZ: item.surfaceOffsetZ ?? 0,
                                      underpassWalkable: item.underpassWalkable !== false,
                                    }
                                  : {}),
                              });
                            }}
                          >
                            {OBJECT_CONTACT_MODES.map(m => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                          <div className="map-editor__hint">
                            {
                              OBJECT_CONTACT_MODES.find(m => m.id === (item.contactMode || 'solid'))
                                ?.description
                            }
                          </div>
                        </div>
                        {(item.contactMode || 'solid') === 'walkable_top' && (
                          <>
                            <div className="map-editor__field" style={{ marginTop: 6 }}>
                              <label className="map-editor__label">
                                Deck Z Offset (relative to top of model)
                              </label>
                              <InputNumber
                                step={0.1}
                                value={item.surfaceOffsetZ ?? 0}
                                onChange={v => updateFn(idx, { surfaceOffsetZ: Number(v) || 0 })}
                                aria-label="Walkable surface Z offset"
                              />
                            </div>
                            <div className="map-editor__field" style={{ marginTop: 6 }}>
                              <label className="map-editor__label">
                                Walkable Footprint W × D (tiles, optional override)
                              </label>
                              <div className="map-editor__row">
                                <InputNumber
                                  min={0.5}
                                  step={0.5}
                                  value={item.contactFootprint?.[0] ?? 1}
                                  onChange={v =>
                                    updateFn(idx, {
                                      contactFootprint: [
                                        Math.max(0.5, Number(v) || 1),
                                        item.contactFootprint?.[1] ?? 1,
                                      ],
                                    })
                                  }
                                  aria-label="Walkable footprint width"
                                />
                                <span className="map-editor__hint">×</span>
                                <InputNumber
                                  min={0.5}
                                  step={0.5}
                                  value={item.contactFootprint?.[1] ?? 1}
                                  onChange={v =>
                                    updateFn(idx, {
                                      contactFootprint: [
                                        item.contactFootprint?.[0] ?? 1,
                                        Math.max(0.5, Number(v) || 1),
                                      ],
                                    })
                                  }
                                  aria-label="Walkable footprint depth"
                                />
                              </div>
                            </div>
                            <label className="map-editor__toggle" style={{ marginTop: 6 }}>
                              <input
                                type="checkbox"
                                checked={item.underpassWalkable !== false}
                                onChange={e =>
                                  updateFn(idx, { underpassWalkable: e.target.checked })
                                }
                              />
                              Allow passing underneath (bridge / arch)
                            </label>
                          </>
                        )}
                      </div>
                    </>
                  )}

                  {isGltfModel && (
                    <div className="map-editor__divider">
                      <div className="map-editor__section-title">
                        <span>GLTF Animation ({modelClips.length})</span>
                      </div>
                      <div className="map-editor__field" style={{ marginTop: 6 }}>
                        <label className="map-editor__label" htmlFor="inspector-gltf-anim">
                          Clip
                        </label>
                        <select
                          id="inspector-gltf-anim"
                          className="ps-input"
                          value={item.animation || ''}
                          onChange={e =>
                            updateFn(idx, {
                              animation: e.target.value || undefined,
                              ...(e.target.value
                                ? {
                                    animationAutoplay: item.animationAutoplay !== false,
                                    animationLoop: item.animationLoop !== false,
                                    animationSpeed: item.animationSpeed ?? 1,
                                  }
                                : {}),
                            })
                          }
                        >
                          <option value="">— None (static) —</option>
                          {item.animation && !modelClips.some(c => c.name === item.animation) && (
                            <option value={item.animation}>{item.animation}</option>
                          )}
                          {modelClips.map(c => (
                            <option key={c.index} value={c.name}>
                              {c.name}
                              {c.duration > 0 ? ` (${c.duration.toFixed(2)}s)` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div
                        className="map-editor__row"
                        style={{ flexWrap: 'wrap', gap: 10, marginTop: 6 }}
                      >
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={item.animationAutoplay !== false}
                            onChange={e => updateFn(idx, { animationAutoplay: e.target.checked })}
                          />
                          Autoplay
                        </label>
                        <label className="map-editor__toggle">
                          <input
                            type="checkbox"
                            checked={item.animationLoop !== false}
                            onChange={e => updateFn(idx, { animationLoop: e.target.checked })}
                          />
                          Loop
                        </label>
                      </div>
                      <div className="map-editor__field" style={{ marginTop: 6 }}>
                        <label className="map-editor__label">Playback Speed</label>
                        <InputNumber
                          min={0}
                          step={0.1}
                          value={item.animationSpeed ?? 1}
                          onChange={v => updateFn(idx, { animationSpeed: v })}
                          aria-label="GLTF animation speed"
                        />
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

          {kind === 'animatedTile' && (
            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="inspector-animated-kind">
                Decor Kind
              </label>
              <select
                id="inspector-animated-kind"
                className="ps-input"
                value={item.kind || 'tile'}
                onChange={e => updateFn(idx, { kind: e.target.value })}
              >
                {ANIMATED_DECOR_KINDS.map(k => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {kind !== 'light' && (
            <div className="map-editor__field">
              <label className="map-editor__label">Facing</label>
              <SelectPicker
                data={FACINGS}
                value={item.facing || 'Down'}
                onChange={v => updateFn(idx, { facing: v })}
                cleanable={false}
                block
              />
            </div>
          )}

          <div className="map-editor__field">
            <label className="map-editor__label">Position X / Y / Z</label>
            <div className="map-editor__row">
              {['X', 'Y', 'Z'].map((axis, i) => (
                <InputNumber
                  key={axis}
                  value={pos[i] ?? 0}
                  onChange={v => setPosAxis(i, v)}
                  aria-label={`${axis} position`}
                />
              ))}
            </div>
            <div className="map-editor__row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 4 }}>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(-1, 0)}
                title="Nudge West"
              >
                ←
              </Button>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(1, 0)}
                title="Nudge East"
              >
                →
              </Button>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(0, -1)}
                title="Nudge North"
              >
                ↑
              </Button>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => nudgePos(0, 1)}
                title="Nudge South"
              >
                ↓
              </Button>
              {selectedCell && (selectedCell.x !== pos[0] || selectedCell.y !== pos[1]) && (
                <Button
                  size="xs"
                  appearance="subtle"
                  onClick={() =>
                    updateFn(idx, {
                      pos: [
                        selectedCell.x,
                        selectedCell.y,
                        heights[selectedCell.y]?.[selectedCell.x] ?? pos[2] ?? 0,
                      ],
                    })
                  }
                  title={`Move to selected cell (${selectedCell.x}, ${selectedCell.y})`}
                >
                  Move to ({selectedCell.x}, {selectedCell.y})
                </Button>
              )}
            </div>
            {(kind === 'sprites' || kind === 'portals' || kind === 'animatedTile') && (
              <div className="map-editor__field" style={{ marginTop: 8 }}>
                <label className="map-editor__label">Surface &amp; Wall Snap</label>
                <div className="map-snap-chips" role="group" aria-label="Snap entity to surface">
                  {SURFACE_SNAP_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className={`map-chip${(item.snapPreset || 'floor_center') === p.id ? ' is-active' : ''}`}
                      onClick={() => applySnapPreset(p.id)}
                      title={p.description}
                    >
                      {p.shortLabel}
                    </button>
                  ))}
                </div>
                {(item.snapPreset?.startsWith('wall_') || item.snapPreset === 'floor_overlay') && (
                  <div className="map-editor__row" style={{ marginTop: 6, alignItems: 'center' }}>
                    <span className="map-editor__hint">Anti-clip offset</span>
                    <InputNumber
                      min={0.01}
                      max={0.25}
                      step={0.01}
                      value={item.depthBias ?? 0.06}
                      onChange={v => applySnapPreset(item.snapPreset, Number(v) || 0.06)}
                      aria-label="Anti-clipping clearance offset"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {isPortal && (
            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Portal Destination &amp; Transition</span>
              </div>
              <div className="map-editor__field" style={{ marginTop: 8 }}>
                <label className="map-editor__label">Target Map</label>
                <div className="map-editor__script-row">
                  <select
                    className="ps-input"
                    value={targetMap}
                    onChange={e =>
                      updateFn(idx, {
                        zones: e.target.value ? [e.target.value] : [],
                        targetPortal: null,
                      })
                    }
                  >
                    <option value="">— Unlinked —</option>
                    {availableMaps.map(m => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  {onOpenAsset && targetMap && (
                    <Button
                      size="sm"
                      appearance="ghost"
                      title={`Open maps/${targetMap}/map.json`}
                      onClick={() => onOpenAsset(`maps/${targetMap}/map.json`)}
                    >
                      <ExternalLink size={12} />
                    </Button>
                  )}
                </div>
              </div>
              {targetMap && (
                <div className="map-editor__field" style={{ marginTop: 8 }}>
                  <label className="map-editor__label">Target Portal</label>
                  <select
                    className="ps-input"
                    value={item.targetPortal || ''}
                    onChange={e => updateFn(idx, { targetPortal: e.target.value || null })}
                  >
                    <option value="">— Default spawn —</option>
                    {targetPortals.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.id} ({p.x}, {p.y})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="map-editor__field" style={{ marginTop: 8 }}>
                <label className="map-editor__label">Transition Effect &amp; Duration (ms)</label>
                <div className="map-editor__row">
                  <select
                    className="ps-input"
                    aria-label="Transition effect"
                    value={item.transition?.effect || 'fade'}
                    onChange={e =>
                      updateFn(idx, {
                        transition: {
                          ...(item.transition || {}),
                          effect: e.target.value,
                          duration: item.transition?.duration ?? 450,
                        },
                      })
                    }
                  >
                    <option value="fade">Fade</option>
                    <option value="cross">Crossfade</option>
                    <option value="swirl">Swirl</option>
                    <option value="wipe">Wipe</option>
                    <option value="none">Instant (None)</option>
                  </select>
                  <InputNumber
                    min={0}
                    max={5000}
                    step={50}
                    value={item.transition?.duration ?? 450}
                    onChange={v =>
                      updateFn(idx, {
                        transition: {
                          ...(item.transition || {}),
                          effect: item.transition?.effect || 'fade',
                          duration: Math.max(0, Number(v) || 0),
                        },
                      })
                    }
                    aria-label="Transition duration ms"
                  />
                </div>
              </div>
              <div className="map-editor__field" style={{ marginTop: 8 }}>
                <label className="map-editor__label">Arrival Facing</label>
                <SelectPicker
                  data={FACINGS}
                  value={item.targetFacing || 'Down'}
                  onChange={v => updateFn(idx, { targetFacing: v })}
                  cleanable={false}
                  block
                />
              </div>
            </div>
          )}

          {kind === 'light' && (
            <>
              <label className="map-editor__toggle">
                <input
                  type="checkbox"
                  checked={item.enabled !== false}
                  onChange={e => updateFn(idx, { enabled: e.target.checked })}
                />
                Enabled in preview
              </label>
              <div className="map-editor__field">
                <label className="map-editor__label" htmlFor="inspector-light-type">
                  Light Type
                </label>
                <select
                  id="inspector-light-type"
                  className="ps-input"
                  value={item.type || 'point'}
                  onChange={e => updateFn(idx, { type: e.target.value })}
                >
                  <option value="point">Point (Local Omni)</option>
                  <option value="directional">Directional (Sun / Moon)</option>
                  <option value="spot">Spot (Focused Cone)</option>
                  <option value="ambient">Ambient (Global Fill)</option>
                </select>
              </div>
              <div className="map-editor__field">
                <label className="map-editor__label">Color</label>
                <input
                  type="color"
                  value={rgbToHex(item.color)}
                  onChange={e => updateFn(idx, { color: hexToRgb(e.target.value) })}
                  aria-label="Light color"
                />
              </div>
              <div className="map-editor__field">
                <label className="map-editor__label">Intensity</label>
                <InputNumber
                  min={0}
                  step={0.1}
                  value={item.density ?? item.intensity ?? 1}
                  onChange={v => updateFn(idx, { density: v, intensity: v })}
                />
              </div>
              {(item.type || 'point') !== 'directional' && (item.type || 'point') !== 'ambient' && (
                <div className="map-editor__field">
                  <label className="map-editor__label">Range / Radius</label>
                  <InputNumber
                    min={0.5}
                    step={0.5}
                    value={item.range ?? item.radius ?? 8}
                    onChange={v => updateFn(idx, { range: v, radius: v })}
                    aria-label="Light range"
                  />
                </div>
              )}
              {(item.type === 'directional' || item.type === 'spot') && (
                <div className="map-editor__field">
                  <label className="map-editor__label">Direction X / Y / Z</label>
                  <div className="map-editor__row">
                    {['X', 'Y', 'Z'].map((axis, i) => {
                      const dir = Array.isArray(item.direction) ? item.direction : [0, 0, -1];
                      return (
                        <InputNumber
                          key={axis}
                          step={0.1}
                          value={dir[i] ?? (i === 2 ? -1 : 0)}
                          onChange={v => {
                            const nextDir = [...dir];
                            nextDir[i] = v;
                            updateFn(idx, { direction: nextDir });
                          }}
                          aria-label={`Direction ${axis}`}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
              {item.type === 'spot' && (
                <div className="map-editor__field">
                  <label className="map-editor__label">Spot Cone Angle (°)</label>
                  <InputNumber
                    min={5}
                    max={85}
                    step={5}
                    value={item.angle ?? 45}
                    onChange={v => updateFn(idx, { angle: v })}
                    aria-label="Spot cone angle"
                  />
                </div>
              )}
              <label className="map-editor__toggle">
                <input
                  type="checkbox"
                  checked={Boolean(item.flicker)}
                  onChange={e =>
                    updateFn(idx, {
                      flicker: e.target.checked ? { speed: 0.14, amount: 0.12 } : null,
                    })
                  }
                />
                Torch / Candle Flicker
              </label>
            </>
          )}

          {kind !== 'light' && (
            <>
              <div className="map-editor__divider">
                <div className="map-editor__section-title">
                  <span>Quick Links (Interact · VFX · Cutscene)</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                  {renderScriptConnector(
                    'Interact Trigger (selectTrigger)',
                    item.selectTrigger || '',
                    val => updateFn(idx, { selectTrigger: val.trim() || undefined }),
                    'sprite/npc_talk'
                  )}
                  {renderScriptConnector(
                    'Step / Particle Script (onStep)',
                    item.onStep || '',
                    val => updateFn(idx, { onStep: val.trim() || undefined }),
                    'sprite/fountain_particles'
                  )}
                  {renderScriptConnector(
                    'Cutscene (.pxc)',
                    item.cutscene || '',
                    val => updateFn(idx, { cutscene: val.trim() || undefined }),
                    'cutscenes/intro.pxc'
                  )}
                </div>
              </div>

              <details className="map-editor__divider" open={Object.keys(behaviors).length > 0}>
                <summary className="map-editor__section-title" style={{ cursor: 'pointer' }}>
                  <span>Behaviors ({Object.keys(behaviors).length})</span>
                </summary>
                <div className="map-editor__chips" style={{ marginTop: 6 }}>
                  {BUILT_IN_BEHAVIORS.map(b => {
                    const active = Boolean(behaviors[b.id]);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`map-editor__conn-chip${active ? '' : ' map-editor__conn-chip--warn'}`}
                        style={
                          active
                            ? undefined
                            : {
                                opacity: 0.6,
                                background: 'var(--color-bg-base)',
                                borderColor: 'var(--color-border-default)',
                                color: 'var(--color-text-secondary)',
                              }
                        }
                        onClick={() => {
                          const next = { ...behaviors };
                          if (active) delete next[b.id];
                          else next[b.id] = { ...b.defaults };
                          updateFn(idx, { behaviors: next });
                        }}
                      >
                        {active ? `✓ ${b.label}` : `+ ${b.label}`}
                      </button>
                    );
                  })}
                </div>
              </details>

              <details
                className="map-editor__divider"
                open={Object.values(scripts).some(v => Boolean(v))}
              >
                <summary className="map-editor__section-title" style={{ cursor: 'pointer' }}>
                  <span>Script Hooks ({Object.values(scripts).filter(Boolean).length})</span>
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                  {SCRIPT_HOOKS.map(hook => (
                    <Fragment key={hook}>
                      {renderScriptConnector(
                        hook,
                        scripts[hook] || '',
                        val => {
                          const nextScripts = { ...scripts };
                          if (val.trim()) nextScripts[hook] = val.trim();
                          else delete nextScripts[hook];
                          updateFn(idx, { scripts: nextScripts });
                        },
                        `scripts/${hook}.pxs`
                      )}
                    </Fragment>
                  ))}
                </div>
              </details>
            </>
          )}
        </div>
      </div>
    );
  };

  // Compact list row with visible connection chips

  // Determine what appears in the Right Contextual Inspector
  const activeInspectorNode = (() => {
    if (
      (editorMode === 'sprites' || editorMode === 'portals') &&
      selectedSprite != null &&
      sprites[selectedSprite]
    ) {
      return renderEntityInspector(
        sprites[selectedSprite],
        selectedSprite,
        updateSprite,
        removeSprite,
        editorMode === 'portals' ? 'portals' : 'sprites'
      );
    }
    if (editorMode === 'objects' && selectedObject != null && objects[selectedObject]) {
      return renderEntityInspector(
        objects[selectedObject],
        selectedObject,
        updateObject,
        removeObject,
        'objects'
      );
    }
    if (
      editorMode === 'animatedTiles' &&
      selectedAnimatedTile != null &&
      animatedTiles[selectedAnimatedTile]
    ) {
      return renderEntityInspector(
        animatedTiles[selectedAnimatedTile],
        selectedAnimatedTile,
        updateAnimatedTile,
        removeAnimatedTile,
        'animatedTile'
      );
    }
    if (editorMode === 'lights' && selectedLight != null && lights[selectedLight]) {
      return renderEntityInspector(
        lights[selectedLight],
        selectedLight,
        updateLight,
        removeLight,
        'light'
      );
    }
    if (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y)) {
      const cellAttr = attributes[selectedCell.y]?.[selectedCell.x] || {};
      return (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>
              Cell ({selectedCell.x}, {selectedCell.y})
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <Button
                size="sm"
                appearance="ghost"
                onClick={() => {
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) => (j === selectedCell.y && i === selectedCell.x ? {} : attr))
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
                title="Reset all attributes on this cell"
              >
                Clear attributes
              </Button>
              <Button size="sm" appearance="ghost" onClick={() => setSelectedCell(null)}>
                Close
              </Button>
            </div>
          </div>
          <div className="map-editor__panel-body">
            <div className="map-editor__hint">
              Tile: <strong>{cells[selectedCell.y]?.[selectedCell.x] || 'EMPTY'}</strong> · Z:{' '}
              <strong>{heights[selectedCell.y]?.[selectedCell.x] || 0}</strong>
            </div>
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={!!cellAttr.walkable}
                onChange={e => {
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, walkable: e.target.checked }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              />
              Walkable
            </label>
            {renderScriptConnector(
              'Event / Script',
              cellAttr.event || '',
              val => {
                const next = attributes.map((row, j) =>
                  row.map((attr, i) =>
                    j === selectedCell.y && i === selectedCell.x ? { ...attr, event: val } : attr
                  )
                );
                setAttributes(next);
                pushHistory(cells, heights, next);
              },
              'e.g. door_open'
            )}
            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="cell-geo-color">
                Tile Zone Color
              </label>
              <select
                id="cell-geo-color"
                className="ps-input"
                value={cellAttr.geoColor || 'none'}
                onChange={e => {
                  const val = e.target.value;
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, geoColor: val === 'none' ? null : val }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              >
                <option value="none">None</option>
                <option value="red">Red</option>
                <option value="blue">Blue</option>
                <option value="green">Green</option>
                <option value="yellow">Yellow</option>
                <option value="purple">Purple</option>
                <option value="aqua">Aqua</option>
                <option value="null">Clear</option>
              </select>
            </div>
            <div className="map-editor__field">
              <label className="map-editor__label" htmlFor="cell-geo-symbol">
                Tile Effect Tag
              </label>
              <input
                id="cell-geo-symbol"
                type="text"
                list="cell-tile-effect-presets"
                className="ps-input"
                placeholder="e.g. atk_up_50, regen, hazard, no_entry, null"
                value={cellAttr.geoSymbol || ''}
                onChange={e => {
                  const val = e.target.value.trim();
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, geoSymbol: val && val !== 'none' ? val : null }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              />
              <datalist id="cell-tile-effect-presets">
                <option value="atk_up_50" />
                <option value="def_up_50" />
                <option value="regen" />
                <option value="hazard" />
                <option value="no_entry" />
                <option value="null" />
              </datalist>
            </div>
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={!!cellAttr.basePanel}
                onChange={e => {
                  const next = attributes.map((row, j) =>
                    row.map((attr, i) =>
                      j === selectedCell.y && i === selectedCell.x
                        ? { ...attr, basePanel: e.target.checked }
                        : attr
                    )
                  );
                  setAttributes(next);
                  pushHistory(cells, heights, next);
                }}
              />
              Spawn / Deploy Point
            </label>

            <div className="map-editor__divider">
              <div className="map-editor__section-title">
                <span>Multi-Level Structure</span>
              </div>
              <div className="map-editor__field" style={{ marginTop: 6 }}>
                <label className="map-editor__label" htmlFor="cell-elevation-type">
                  Surface / Elevation Type
                </label>
                <select
                  id="cell-elevation-type"
                  className="ps-input"
                  value={cellAttr.elevationType || 'ground'}
                  onChange={e => {
                    const elevationType = e.target.value;
                    const baseZ = heights[selectedCell.y]?.[selectedCell.x] ?? 0;
                    const patchAttr =
                      elevationType === 'ground'
                        ? {
                            elevationType: undefined,
                            upperZ: undefined,
                            upperTile: undefined,
                            stairsDir: undefined,
                            underpassWalkable: undefined,
                          }
                        : elevationType === 'overpass' || elevationType === 'bridge'
                          ? {
                              elevationType,
                              upperZ: cellAttr.upperZ ?? baseZ + 1.5,
                              underpassWalkable: cellAttr.underpassWalkable !== false,
                            }
                          : elevationType === 'stairs'
                            ? { elevationType, stairsDir: cellAttr.stairsDir || 'N' }
                            : { elevationType, upperZ: cellAttr.upperZ ?? baseZ + 2 };
                    const next = attributes.map((row, j) =>
                      row.map((attr, i) =>
                        j === selectedCell.y && i === selectedCell.x
                          ? { ...attr, ...patchAttr }
                          : attr
                      )
                    );
                    setAttributes(next);
                    pushHistory(cells, heights, next);
                  }}
                >
                  <option value="ground">Ground (Single Level)</option>
                  <option value="stairs">Stairs (Smooth Ascent)</option>
                  <option value="ladder">Ladder (Vertical Climb)</option>
                  <option value="overpass">Overpass / Elevated Walkway</option>
                  <option value="bridge">Bridge (Walk Over &amp; Under)</option>
                </select>
              </div>

              {cellAttr.elevationType === 'stairs' && (
                <div className="map-editor__field" style={{ marginTop: 6 }}>
                  <label className="map-editor__label" htmlFor="cell-stairs-dir">
                    Stairs Ascent Direction
                  </label>
                  <select
                    id="cell-stairs-dir"
                    className="ps-input"
                    value={cellAttr.stairsDir || 'N'}
                    onChange={e => {
                      const next = attributes.map((row, j) =>
                        row.map((attr, i) =>
                          j === selectedCell.y && i === selectedCell.x
                            ? { ...attr, stairsDir: e.target.value }
                            : attr
                        )
                      );
                      setAttributes(next);
                      pushHistory(cells, heights, next);
                    }}
                  >
                    <option value="N">North (Up)</option>
                    <option value="S">South (Down)</option>
                    <option value="E">East (Right)</option>
                    <option value="W">West (Left)</option>
                  </select>
                </div>
              )}

              {(cellAttr.elevationType === 'overpass' ||
                cellAttr.elevationType === 'bridge' ||
                cellAttr.elevationType === 'ladder') && (
                <div className="map-editor__field" style={{ marginTop: 6 }}>
                  <label className="map-editor__label">Upper Deck / Top Z</label>
                  <InputNumber
                    step={0.5}
                    value={
                      cellAttr.upperZ ?? (heights[selectedCell.y]?.[selectedCell.x] ?? 0) + 1.5
                    }
                    onChange={v => {
                      const next = attributes.map((row, j) =>
                        row.map((attr, i) =>
                          j === selectedCell.y && i === selectedCell.x
                            ? { ...attr, upperZ: Number(v) || 0 }
                            : attr
                        )
                      );
                      setAttributes(next);
                      pushHistory(cells, heights, next);
                    }}
                    aria-label="Upper deck elevation Z"
                  />
                </div>
              )}

              {(cellAttr.elevationType === 'overpass' || cellAttr.elevationType === 'bridge') && (
                <>
                  <label className="map-editor__toggle" style={{ marginTop: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(cellAttr.invisible)}
                      onChange={e => {
                        const next = attributes.map((row, j) =>
                          row.map((attr, i) =>
                            j === selectedCell.y && i === selectedCell.x
                              ? { ...attr, invisible: e.target.checked }
                              : attr
                          )
                        );
                        setAttributes(next);
                        pushHistory(cells, heights, next);
                      }}
                    />
                    Invisible Walkway (No Deck Mesh — for 3D Bridges)
                  </label>
                  <label className="map-editor__toggle" style={{ marginTop: 6 }}>
                    <input
                      type="checkbox"
                      checked={cellAttr.underpassWalkable !== false}
                      onChange={e => {
                        const next = attributes.map((row, j) =>
                          row.map((attr, i) =>
                            j === selectedCell.y && i === selectedCell.x
                              ? { ...attr, underpassWalkable: e.target.checked }
                              : attr
                          )
                        );
                        setAttributes(next);
                        pushHistory(cells, heights, next);
                      }}
                    />
                    Underpass Walkable (Pass Underneath)
                  </label>
                </>
              )}
            </div>
          </div>
        </div>
      );
    }
    return null;
  })();

  return activeInspectorNode;
}

MapEntityInspector.propTypes = {
  editorMode: PropTypes.string.isRequired,
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  attributes: PropTypes.array.isRequired,
  setAttributes: PropTypes.func.isRequired,
  sprites: PropTypes.array.isRequired,
  setSprites: PropTypes.func.isRequired,
  objects: PropTypes.array.isRequired,
  setObjects: PropTypes.func.isRequired,
  animatedTiles: PropTypes.array,
  setAnimatedTiles: PropTypes.func,
  lights: PropTypes.array.isRequired,
  setLights: PropTypes.func.isRequired,
  selectedSprite: PropTypes.number,
  setSelectedSprite: PropTypes.func.isRequired,
  selectedObject: PropTypes.number,
  setSelectedObject: PropTypes.func.isRequired,
  selectedAnimatedTile: PropTypes.number,
  setSelectedAnimatedTile: PropTypes.func,
  selectedLight: PropTypes.number,
  setSelectedLight: PropTypes.func.isRequired,
  selectedCell: PropTypes.object,
  setSelectedCell: PropTypes.func.isRequired,
  updateSprite: PropTypes.func.isRequired,
  removeSprite: PropTypes.func.isRequired,
  updateObject: PropTypes.func.isRequired,
  removeObject: PropTypes.func.isRequired,
  updateAnimatedTile: PropTypes.func,
  removeAnimatedTile: PropTypes.func,
  updateLight: PropTypes.func.isRequired,
  removeLight: PropTypes.func.isRequired,
  availableSprites: PropTypes.array.isRequired,
  availableObjects: PropTypes.array.isRequired,
  availableModelAssets: PropTypes.array.isRequired,
  gltfAnimationsByType: PropTypes.object.isRequired,
  availableScripts: PropTypes.array.isRequired,
  portalsByMap: PropTypes.object.isRequired,
  manifest: PropTypes.object,
  pushHistory: PropTypes.func.isRequired,
  onOpenAsset: PropTypes.func,
  onCreateAsset: PropTypes.func,
  toast: PropTypes.oneOfType([PropTypes.func, PropTypes.object]).isRequired,
};
