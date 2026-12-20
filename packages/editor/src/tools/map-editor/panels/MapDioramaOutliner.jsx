/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * MapDioramaOutliner — Scene hierarchy & visibility manager confined to the Map Editor.
 *
 * Modeled after the Studio Asset Manager tree:
 * - Logical layer folders (Tile Layer, 3D Objects, Sprites, Portals, Animated Decor,
 *   Lights, Effects & Volumes) with Eye/EyeOff visibility toggles and 1-click Solo.
 * - Expandable per-entity list for every non-tile layer with individual visibility
 *   toggles and click-to-select (auto-syncing the contextual inspector).
 * - Hiding a layer or individual item hides it from the viewport AND prevents
 *   accidental ray-picking / selection while painting tiles or fine-tuning placement.
 */

import { useMemo, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronRight,
  DoorOpen,
  Eye,
  EyeOff,
  Grid3x3,
  Layers,
  MapPin,
  Search,
  Sparkles,
  Sun,
  User,
  Wand2,
} from 'lucide-react';
import { isPortalSprite } from '../render/mapWebGLRenderer.js';
import {
  SCENE_LAYERS,
  DEFAULT_MARKER_VISIBILITY,
  makeEntityVisKey,
  countHiddenSceneItems,
} from '../model/sceneVisibility.js';

const LAYER_ICONS = {
  tiles: Grid3x3,
  objects: Box,
  sprites: User,
  portals: DoorOpen,
  animatedTiles: Sparkles,
  lights: Sun,
  effects: Wand2,
};

function formatPos(pos) {
  if (!Array.isArray(pos) || pos.length < 2) return '';
  const x = Math.round((Number(pos[0]) || 0) * 10) / 10;
  const y = Math.round((Number(pos[1]) || 0) * 10) / 10;
  const z = pos.length >= 3 ? Math.round((Number(pos[2]) || 0) * 10) / 10 : 0;
  return `${x}, ${y}${z !== 0 ? `, z${z}` : ''}`;
}

/**
 * @param {{
 *   cells: Array<Array<any>>,
 *   sprites: Array<any>,
 *   objects: Array<any>,
 *   animatedTiles: Array<any>,
 *   lights: Array<any>,
 *   map: Record<string, any>|null,
 *   layerVisibility: Record<string, boolean>,
 *   hiddenEntityKeys: Set<string>,
 *   onToggleLayer: Function,
 *   onSoloLayer: Function,
 *   onToggleEntity: Function,
 *   onShowAll: Function,
 *   selectedSprite: number|null,
 *   selectedObject: number|null,
 *   selectedAnimatedTile: number|null,
 *   selectedLight: number|null,
 *   onSelectEntity: Function,
 * }} props
 * @returns {JSX.Element}
 */
export function MapDioramaOutliner({
  cells = [],
  sprites = [],
  objects = [],
  animatedTiles = [],
  lights = [],
  map = null,
  layerVisibility,
  markerVisibility = DEFAULT_MARKER_VISIBILITY,
  hiddenEntityKeys,
  onToggleLayer,
  onToggleLayerMarkers = () => {},
  onSoloLayer,
  onToggleEntity,
  onShowAll,
  selectedSprite = null,
  selectedObject = null,
  selectedAnimatedTile = null,
  selectedLight = null,
  onSelectEntity,
}) {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState({
    objects: true,
    sprites: true,
    portals: false,
    animatedTiles: false,
    lights: false,
  });

  const query = search.trim().toLowerCase();

  const itemsByLayer = useMemo(() => {
    const spriteItems = [];
    const portalItems = [];
    sprites.forEach((sp, index) => {
      if (!sp) return;
      const entry = {
        item: sp,
        index,
        label: sp.id || sp.type || `sprite_${index + 1}`,
        meta: sp.type || '',
        pos: sp.pos,
        selected: selectedSprite === index,
      };
      if (isPortalSprite(sp)) {
        portalItems.push({ ...entry, layerId: 'portals', kind: 'portals' });
      } else {
        spriteItems.push({ ...entry, layerId: 'sprites', kind: 'sprites' });
      }
    });

    const objectItems = objects
      .map((obj, index) =>
        obj
          ? {
              item: obj,
              index,
              layerId: 'objects',
              kind: 'objects',
              label: obj.id || obj.type || `object_${index + 1}`,
              meta: obj.type || '',
              pos: obj.pos,
              selected: selectedObject === index,
            }
          : null
      )
      .filter(Boolean);

    const animItems = animatedTiles
      .map((tile, index) =>
        tile
          ? {
              item: tile,
              index,
              layerId: 'animatedTiles',
              kind: 'animatedTiles',
              label: tile.id || tile.type || `anim_${index + 1}`,
              meta: tile.type || tile.kind || '',
              pos: tile.pos,
              selected: selectedAnimatedTile === index,
            }
          : null
      )
      .filter(Boolean);

    const lightItems = lights
      .map((lt, index) =>
        lt
          ? {
              item: lt,
              index,
              layerId: 'lights',
              kind: 'lights',
              label: lt.id || `light-${index + 1}`,
              meta: lt.enabled === false ? 'disabled' : `intensity ${lt.density ?? 1}`,
              pos: lt.pos,
              selected: selectedLight === index,
            }
          : null
      )
      .filter(Boolean);

    return {
      objects: objectItems,
      sprites: spriteItems,
      portals: portalItems,
      animatedTiles: animItems,
      lights: lightItems,
    };
  }, [
    sprites,
    objects,
    animatedTiles,
    lights,
    selectedSprite,
    selectedObject,
    selectedAnimatedTile,
    selectedLight,
  ]);

  const effectsCount =
    (Array.isArray(map?.emitters) ? map.emitters.length : 0) +
    (Array.isArray(map?.decals) ? map.decals.length : 0) +
    (Array.isArray(map?.triggerVolumes) ? map.triggerVolumes.length : 0) +
    (Array.isArray(map?.reverbZones) ? map.reverbZones.length : 0);

  const { totalHidden } = countHiddenSceneItems(layerVisibility, hiddenEntityKeys);

  const toggleExpand = layerId => {
    setExpanded(prev => ({ ...prev, [layerId]: !prev[layerId] }));
  };

  return (
    <div className="map-editor__panel map-diorama" aria-label="Diorama Scene & Layers">
      <div className="map-editor__panel-header">
        <span className="map-diorama__title">
          <Layers size={13} aria-hidden="true" /> Scene &amp; Layers
        </span>
        {totalHidden > 0 && (
          <button
            type="button"
            className="map-diorama__show-all"
            onClick={onShowAll}
            title="Restore visibility for all layers and objects"
          >
            Show All ({totalHidden} hidden)
          </button>
        )}
      </div>

      <div className="map-editor__panel-body map-diorama__body">
        <div className="map-diorama__search">
          <Search size={12} aria-hidden="true" className="map-diorama__search-icon" />
          <input
            type="text"
            className="map-diorama__search-input"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter scene objects…"
            aria-label="Filter scene objects"
          />
        </div>

        <div className="map-diorama__tree" role="tree" aria-label="Scene layers">
          {SCENE_LAYERS.map(layer => {
            const Icon = LAYER_ICONS[layer.id] || Layers;
            const isLayerVisible = layerVisibility?.[layer.id] !== false;
            const allItems = layer.supportsItems ? itemsByLayer[layer.id] || [] : [];
            const filteredItems = query
              ? allItems.filter(
                  entry =>
                    entry.label.toLowerCase().includes(query) ||
                    entry.meta.toLowerCase().includes(query)
                )
              : allItems;

            if (
              query &&
              layer.supportsItems &&
              filteredItems.length === 0 &&
              !layer.label.toLowerCase().includes(query)
            ) {
              return null;
            }

            const hiddenInLayer = allItems.filter(entry =>
              hiddenEntityKeys?.has(makeEntityVisKey(layer.id, entry.index, entry.item))
            ).length;
            const visibleInLayer = isLayerVisible ? allItems.length - hiddenInLayer : 0;

            const isExpanded =
              layer.supportsItems && (Boolean(query) || Boolean(expanded[layer.id]));

            const badgeText =
              layer.id === 'tiles'
                ? `${cells[0]?.length || 0}×${cells.length || 0}`
                : layer.id === 'effects'
                  ? String(effectsCount)
                  : hiddenInLayer > 0 && isLayerVisible
                    ? `${visibleInLayer}/${allItems.length}`
                    : String(allItems.length);

            const soloActive =
              isLayerVisible &&
              SCENE_LAYERS.every(l => l.id === layer.id || layerVisibility?.[l.id] === false);

            return (
              <div
                key={layer.id}
                className={`map-diorama__layer${!isLayerVisible ? ' is-hidden' : ''}`}
                role="treeitem"
                aria-expanded={layer.supportsItems ? isExpanded : undefined}
              >
                <div className="map-diorama__layer-row">
                  {layer.supportsItems ? (
                    <button
                      type="button"
                      className="map-diorama__chevron"
                      onClick={() => toggleExpand(layer.id)}
                      aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${layer.label}`}
                    >
                      {isExpanded ? (
                        <ChevronDown size={12} aria-hidden="true" />
                      ) : (
                        <ChevronRight size={12} aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <span className="map-diorama__chevron-spacer" aria-hidden="true" />
                  )}

                  <span
                    className="map-diorama__dot"
                    style={{ background: layer.color }}
                    aria-hidden="true"
                  />
                  <Icon size={12} aria-hidden="true" className="map-diorama__layer-icon" />

                  <button
                    type="button"
                    className="map-diorama__layer-label"
                    onClick={() => {
                      if (layer.supportsItems) toggleExpand(layer.id);
                    }}
                    title={
                      layer.id === 'tiles'
                        ? 'Toggle entire tile terrain visibility (individual tiles not toggled)'
                        : `${layer.label} (${allItems.length} placed)`
                    }
                  >
                    <span>{layer.label}</span>
                  </button>

                  <span className="map-editor__count-badge">{badgeText}</span>

                  <button
                    type="button"
                    className={`map-diorama__solo-btn${soloActive ? ' is-active' : ''}`}
                    onClick={() => onSoloLayer(layer.id)}
                    aria-pressed={soloActive}
                    aria-label={`Solo ${layer.label}`}
                    title={
                      soloActive ? `Unsolo ${layer.label}` : `Solo ${layer.label} (hide others)`
                    }
                  >
                    S
                  </button>

                  {layer.supportsMarkers ? (
                    (() => {
                      const isMarkerVisible = markerVisibility?.[layer.id] !== false;
                      return (
                        <button
                          type="button"
                          className={`map-diorama__marker-btn${isMarkerVisible ? ' is-on' : ' is-off'}`}
                          style={{ '--layer-color': layer.color }}
                          onClick={() => onToggleLayerMarkers(layer.id)}
                          aria-pressed={isMarkerVisible}
                          aria-label={`${isMarkerVisible ? 'Hide' : 'Show'} ${layer.label} markers`}
                          title={
                            isMarkerVisible
                              ? `Hide ${layer.label} markers`
                              : `Show ${layer.label} markers`
                          }
                        >
                          <MapPin size={12} aria-hidden="true" />
                        </button>
                      );
                    })()
                  ) : (
                    <span className="map-diorama__marker-spacer" aria-hidden="true" />
                  )}

                  <button
                    type="button"
                    className={`map-diorama__eye-btn${!isLayerVisible ? ' is-off' : ''}`}
                    onClick={() => onToggleLayer(layer.id)}
                    aria-pressed={isLayerVisible}
                    aria-label={`${isLayerVisible ? 'Hide' : 'Show'} ${layer.label}`}
                    title={isLayerVisible ? `Hide ${layer.label}` : `Show ${layer.label}`}
                  >
                    {isLayerVisible ? (
                      <Eye size={13} aria-hidden="true" />
                    ) : (
                      <EyeOff size={13} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {layer.supportsItems && isExpanded && (
                  <div className="map-diorama__children" role="group">
                    {filteredItems.length === 0 ? (
                      <div className="map-diorama__empty">
                        {allItems.length === 0
                          ? `No ${layer.label.toLowerCase()} placed`
                          : 'No matches'}
                      </div>
                    ) : (
                      filteredItems.map(entry => {
                        const visKey = makeEntityVisKey(layer.id, entry.index, entry.item);
                        const isItemHidden = hiddenEntityKeys?.has(visKey);
                        const isEffectiveVisible = isLayerVisible && !isItemHidden;
                        return (
                          <div
                            key={visKey}
                            className={`map-diorama__item${entry.selected ? ' is-selected' : ''}${!isEffectiveVisible ? ' is-hidden' : ''}`}
                          >
                            <button
                              type="button"
                              className="map-diorama__item-btn"
                              onClick={() =>
                                onSelectEntity(
                                  { kind: entry.kind, index: entry.index },
                                  Math.round(entry.pos?.[0] ?? 0),
                                  Math.round(entry.pos?.[1] ?? 0)
                                )
                              }
                              title={`${entry.label}${entry.meta ? ` · ${entry.meta}` : ''}`}
                            >
                              <span className="map-diorama__item-name">{entry.label}</span>
                              {entry.pos && (
                                <span className="map-diorama__item-pos">
                                  ({formatPos(entry.pos)})
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              className={`map-diorama__eye-btn${isItemHidden ? ' is-off' : ''}`}
                              onClick={() => onToggleEntity(visKey)}
                              aria-pressed={!isItemHidden}
                              aria-label={`${isItemHidden ? 'Show' : 'Hide'} ${entry.label}`}
                              title={
                                isItemHidden
                                  ? `Show ${entry.label}`
                                  : isLayerVisible
                                    ? `Hide ${entry.label}`
                                    : `${layer.label} is hidden`
                              }
                            >
                              {isEffectiveVisible ? (
                                <Eye size={12} aria-hidden="true" />
                              ) : (
                                <EyeOff size={12} aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="map-diorama__hint">
          Hidden layers &amp; objects cannot be accidentally clicked or selected while editing.
        </div>
      </div>
    </div>
  );
}

export default MapDioramaOutliner;
