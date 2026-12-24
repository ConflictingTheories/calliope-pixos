/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { AlertTriangle, ArrowRight, DoorOpen, Map as MapIcon, Plus, Star } from 'lucide-react';
import { Button } from '@pixospritz/ui';

/**
 * Zone cards grid (with portal validation and quick actions) for `ProjectOverview`.
 *
 * @param {{
 *   mapsData: Array<Record<string, any>>,
 *   initialZones: Array<string>,
 *   portalsByMap: Record<string, Array<any>>,
 *   onOpenMap?: Function,
 *   onInspectPortal?: Function,
 *   onTestScene?: Function,
 *   onAddAsset?: Function,
 * }} props
 * @returns {JSX.Element}
 */
export default function ProjectMapCardsGrid({
  mapsData,
  initialZones,
  portalsByMap,
  onOpenMap,
  onInspectPortal,
  onTestScene,
  onAddAsset,
}) {
  if (mapsData.length === 0) {
    return (
      <div className="project-overview__map-card">
        <p className="project-overview__muted-p">
          No maps found in this package yet. Create a map to start building your world.
        </p>
        {onAddAsset && (
          <Button variant="primary" size="sm" onClick={onAddAsset}>
            <Plus size={13} aria-hidden="true" />
            Create First Map
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="project-overview__map-grid">
      {mapsData.map(m => {
        const isInitial = initialZones.includes(m.id);
        const hasIncoming = mapsData.some(
          other => other.id !== m.id && (other.portals || []).some(p => p.targetMap === m.id)
        );
        const isOrphan = !isInitial && !hasIncoming;
        const portals = m.portals || [];
        const sprites = m.sprites || [];

        return (
          <div
            key={m.id}
            className={`project-overview__map-card${isInitial ? ' is-initial' : ''}${isOrphan ? ' is-orphan' : ''}`}
          >
            <div className="project-overview__map-header">
              <span className="project-overview__map-name">
                <MapIcon size={15} aria-hidden="true" />
                <span>{m.name || m.id}</span>
              </span>
              {isInitial && (
                <span className="project-overview__tag-initial">
                  <Star size={11} aria-hidden="true" /> START ZONE
                </span>
              )}
              {isOrphan && (
                <span
                  className="project-overview__tag-orphan"
                  title="No portal from another map leads to this zone"
                >
                  <AlertTriangle size={11} aria-hidden="true" /> UNREACHABLE
                </span>
              )}
            </div>

            <div className="project-overview__map-details">
              <div className="project-overview__map-detail-row">
                <span className="project-overview__detail-label">Map ID:</span>
                <code>{m.id}</code>
              </div>
              <div className="project-overview__map-detail-row">
                <span className="project-overview__detail-label">Tileset:</span>
                <span>{m.tileset || 'None'}</span>
              </div>
              {m.mode && (
                <div className="project-overview__map-detail-row">
                  <span className="project-overview__detail-label">Mode:</span>
                  <span>{m.mode}</span>
                </div>
              )}
              <div className="project-overview__map-detail-row">
                <span className="project-overview__detail-label">Placed Entities:</span>
                <span>{sprites.length} sprites / objects</span>
              </div>
            </div>

            <div>
              <div className="project-overview__subhead">Linked Doorways ({portals.length}):</div>
              {portals.length === 0 ? (
                <div className="project-overview__empty-italic">No outgoing portals</div>
              ) : (
                <div className="project-overview__portals-list">
                  {portals.map((p, idx) => {
                    const targetMapExists = !!portalsByMap[p.targetMap];
                    const targetPortalExists =
                      !p.targetPortal ||
                      (portalsByMap[p.targetMap] &&
                        portalsByMap[p.targetMap].some(tp => tp.id === p.targetPortal));
                    const isOk = targetMapExists && targetPortalExists;

                    return (
                      <div key={idx} className="project-overview__portal-item">
                        <span className="project-overview__portal-src">
                          {p.id} ({p.x ?? 0}, {p.y ?? 0})
                        </span>
                        <button
                          type="button"
                          className={`project-overview__portal-target${!isOk ? ' is-dangling' : ''}`}
                          disabled={!targetMapExists}
                          onClick={() =>
                            targetMapExists && onOpenMap(`maps/${p.targetMap}/map.json`)
                          }
                          title={
                            !targetMapExists
                              ? `Map "${p.targetMap}" does not exist`
                              : !targetPortalExists
                                ? `Portal "${p.targetPortal}" not found in "${p.targetMap}"`
                                : `Open ${p.targetMap}`
                          }
                        >
                          {isOk ? (
                            <ArrowRight size={11} aria-hidden="true" />
                          ) : (
                            <AlertTriangle size={11} aria-hidden="true" />
                          )}{' '}
                          {p.targetMap || 'None'}
                          {p.targetPortal ? `:${p.targetPortal}` : ''}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="project-overview__map-actions">
              <Button size="sm" variant="primary" onClick={() => onOpenMap(m.entry || m.path)}>
                Open in Editor
              </Button>
              {onInspectPortal && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onInspectPortal(m.path, null)}
                  title="Open this map in Portal placement mode to click a doorway tile"
                >
                  <DoorOpen size={12} aria-hidden="true" />
                  Place Portal
                </Button>
              )}
              {onTestScene && (
                <Button size="sm" variant="ghost" onClick={() => onTestScene(m.id)}>
                  Play Map
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
