/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Entity & Cell Inspector
 * ---------------------------------------------------------------
 * Contextual right-hand inspector for selected sprites, portals,
 * 3D/2D objects, lights, or map cells.
 */

import { Fragment, memo } from 'react';
import { useMapEditorContext } from '../MapEditorContext.jsx';
import { ExternalLink } from 'lucide-react';
import { Button, Input, InputNumber, SelectPicker } from '@pixospritz/ui';
import { AssetPicker } from '../../../shared/components/AssetPicker.jsx';
import { resolveScriptAssetPath } from '../../../shared/scriptPaths.js';
import { inBounds } from '../model/mapDocument.js';
import { FACINGS } from '../model/mapUi.js';
import {
  SURFACE_SNAP_PRESETS,
  ANIMATED_DECOR_KINDS,
  computeSnappedPlacement,
} from '../model/placementSnap.js';
import { BUILT_IN_BEHAVIORS, SCRIPT_HOOKS, isPortalSprite } from '../render/mapWebGLRenderer.js';
import { BEHAVIOR_PRESETS } from '../../../shared/behaviorPresets.js';
import MapCellInspector from './MapCellInspector.jsx';
import { MapEntityLightFields } from './MapEntityLightFields.jsx';
import { MapEntityPortalFields } from './MapEntityPortalFields.jsx';
import { MapEntityObjectFields } from './MapEntityObjectFields.jsx';

/**
 * @param {{ editorMode: string, cells: Array<any>, heights: Array<any>, attributes: Array<any>, [key: string]: any }} props - Component props.
 */
function MapEntityInspectorImpl(propOverrides = {}) {
  const ctx = useMapEditorContext();
  const {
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
    availableModelAssets,
    gltfAnimationsByType,
    availableScripts,
    portalsByMap,
    manifest,
    pushHistory,
    onOpenAsset,
    onCreateAsset,
    toast,
  } = { ...ctx, ...propOverrides };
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
      const copy = structuredClone(item);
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
          <div className="ps-row-tight">
            <Button size="sm" variant="ghost" onClick={duplicateEntity} title="Duplicate entity">
              Duplicate
            </Button>
            <Button size="sm" variant="danger" onClick={() => removeFn(idx)}>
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
                  <div className="map-editor__field ps-mt-sm">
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
                    <div className="map-editor__hint ps-mt-xs">
                      Spawns the active player / party leader here
                      {defaultAvatarId ? ` (default: ${defaultAvatarId})` : ''}.
                      {byocOn
                        ? ` BYOC (${manifest.byoc.policy || 'base-only'}) active: .pxa avatar overrides default.`
                        : ''}
                    </div>
                  )}

                  {effectiveBinding === 'party_follower' && (
                    <div className="map-editor__field ps-mt-sm">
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
                    <div className="map-editor__field ps-mt-sm">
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
                            variant="ghost"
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

          {kind !== 'light' && (
            <MapEntityObjectFields
              item={item}
              idx={idx}
              kind={kind}
              updateFn={updateFn}
              availableModelAssets={availableModelAssets}
              gltfAnimationsByType={gltfAnimationsByType}
              onOpenAsset={onOpenAsset}
            />
          )}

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
            <div className="map-editor__row map-editor__row--wrap-xs">
              <Button size="xs" variant="ghost" onClick={() => nudgePos(-1, 0)} title="Nudge West">
                ←
              </Button>
              <Button size="xs" variant="ghost" onClick={() => nudgePos(1, 0)} title="Nudge East">
                →
              </Button>
              <Button size="xs" variant="ghost" onClick={() => nudgePos(0, -1)} title="Nudge North">
                ↑
              </Button>
              <Button size="xs" variant="ghost" onClick={() => nudgePos(0, 1)} title="Nudge South">
                ↓
              </Button>
              {selectedCell && (selectedCell.x !== pos[0] || selectedCell.y !== pos[1]) && (
                <Button
                  size="xs"
                  variant="ghost"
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
              <div className="map-editor__field ps-mt-md">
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
                  <div className="map-editor__row map-editor__row--mt-center">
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
            <MapEntityPortalFields
              item={item}
              idx={idx}
              updateFn={updateFn}
              targetMap={targetMap}
              targetPortals={targetPortals}
              availableMaps={availableMaps}
              onOpenAsset={onOpenAsset}
            />
          )}

          {kind === 'light' && <MapEntityLightFields item={item} idx={idx} updateFn={updateFn} />}

          {kind !== 'light' && (
            <>
              <div className="map-editor__divider">
                <div className="map-editor__section-title">
                  <span>Quick Links (Interact · VFX · Cutscene)</span>
                </div>
                <div className="map-editor__stack-md">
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
                <summary className="map-editor__section-title map-editor__section-title--clickable">
                  <span>Behaviors ({Object.keys(behaviors).length})</span>
                </summary>
                <div className="map-editor__chips ps-mt-sm">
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

              <div className="map-editor__divider">
                <div className="map-editor__section-title">
                  <span>Attach Behavior Preset (.pxs)</span>
                </div>
                <select
                  aria-label="Attach built-in PixoScript behavior preset"
                  className="ps-input ps-mt-xs"
                  value=""
                  onChange={async e => {
                    const preset = BEHAVIOR_PRESETS.find(p => p.id === e.target.value);
                    if (!preset) return;
                    const entitySlug = String(item.id || preset.id)
                      .replace(/[^a-z0-9_-]/gi, '_')
                      .toLowerCase();
                    const scriptPath = `scripts/behaviors/${entitySlug}_${preset.id}.pxs`;
                    const source = preset.buildSource({
                      id: item.id || entitySlug,
                      x: Math.round(pos[0] ?? 0),
                      y: Math.round(pos[1] ?? 0),
                    });
                    if (onCreateAsset) {
                      try {
                        await onCreateAsset(scriptPath, { content: source, open: false });
                      } catch {
                        // Ignore if already exists or cancelled
                      }
                    }
                    const hookName = preset.hook || 'onInteract';
                    updateFn(idx, {
                      scripts: { ...scripts, [hookName]: scriptPath },
                      ...(hookName === 'onInteract' ? { selectTrigger: scriptPath } : {}),
                      ...(hookName === 'onStep' ? { onStep: scriptPath } : {}),
                    });
                    toast?.success?.(`Attached ${preset.label} to ${scriptPath}`);
                  }}
                >
                  <option value="">+ Attach native .pxs preset…</option>
                  {BEHAVIOR_PRESETS.map(p => (
                    <option key={p.id} value={p.id}>
                      [{p.category}] {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <details
                className="map-editor__divider"
                open={Object.values(scripts).some(v => Boolean(v))}
              >
                <summary className="map-editor__section-title map-editor__section-title--clickable">
                  <span>Script Hooks ({Object.values(scripts).filter(Boolean).length})</span>
                </summary>
                <div className="map-editor__stack-md">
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
      return (
        <MapCellInspector
          cells={cells}
          heights={heights}
          attributes={attributes}
          setAttributes={setAttributes}
          selectedCell={selectedCell}
          setSelectedCell={setSelectedCell}
          pushHistory={pushHistory}
          renderScriptConnector={renderScriptConnector}
        />
      );
    }
    return null;
  })();

  return activeInspectorNode;
}

export const MapEntityInspector = memo(MapEntityInspectorImpl);
MapEntityInspector.displayName = 'MapEntityInspector';
