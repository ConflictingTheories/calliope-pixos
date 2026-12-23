/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { ExternalLink } from 'lucide-react';
import { Button, Input } from '@pixospritz/ui';
import { SURFACE_SNAP_PRESETS } from '../model/placementSnap.js';
import { GroupedEntityList } from './GroupedEntityList.jsx';

/**
 * Portals mode panel for MapLayerInspector.
 */
export function MapPortalsSection({
  portalEntries,
  onNewPortal,
  selectedCell,
  cells,
  heights,
  documentPath,
  entryName,
  map,
  spriteIdInput,
  setSpriteIdInput,
  portalTargetMapInput,
  setPortalTargetMapInput,
  portalTargetPortalInput,
  setPortalTargetPortalInput,
  availableTargetMaps,
  targetPortalsForNew,
  placementSnapPreset,
  setPlacementSnapPreset,
  setSpriteFacing,
  selectedSprite,
  setSelectedSprite,
  removeSprite,
  renderPlacedItem,
  portalsByMap,
  onOpenAsset,
}) {
  const currentMapId =
    String(documentPath || entryName || '').match(/^maps\/([^/]+)\//)?.[1] || map?.id || null;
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
            variant="primary"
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
            onChange={v => setSpriteIdInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))}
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
          <GroupedEntityList
            items={portalEntries}
            getOriginalIndex={entry => entry.index}
            getGroupKey={entry =>
              entry.sprite.zones?.[0] ? `→ ${entry.sprite.zones[0]}` : 'Unlinked'
            }
            getSearchText={entry =>
              `${entry.sprite.id || ''} ${entry.sprite.zones?.[0] || ''} ${entry.sprite.targetPortal || ''}`
            }
            filterPlaceholder="Filter portals…"
            emptyText="No portals on this map yet."
            selectedIndex={selectedSprite}
            renderItem={(entry, index) =>
              renderPlacedItem(entry.sprite, index, {
                swatch: '#c084fc',
                title: entry.sprite.id,
                meta: `[${(entry.sprite.pos || []).join(', ')}]${entry.sprite.transition?.effect ? ` · ${entry.sprite.transition.effect} ${entry.sprite.transition.duration ?? 450}ms` : ''}`,
                selected: selectedSprite,
                onToggle: setSelectedSprite,
                onRemove: () => removeSprite(index),
              })
            }
          />
        </div>

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Multi-Zone Connections ({incoming.length} incoming)</span>
          </div>
          <div className="map-editor__scroll-list ps-mt-sm">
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
                    variant="ghost"
                    title={`Open maps/${fromMap}/map.json`}
                    onClick={() => onOpenAsset(`maps/${fromMap}/map.json`)}
                  >
                    <ExternalLink size={12} />
                  </Button>
                )}
              </div>
            ))}
            {incoming.length === 0 && (
              <div className="map-editor__hint">No incoming portals from other zones yet.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
