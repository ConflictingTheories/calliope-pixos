/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * PortalManager: links doorways between maps.
 *
 * Each portal has:
 * - id: unique within its map (e.g. "village-north-door")
 * - x, y: tile position
 * - targetMap: which map it leads to
 * - targetPortal: which portal you arrive at (by id)
 *
 * When the avatar enters a portal, they're placed at the target
 * portal's position — not the map's default spawn.
 *
 * If targetPortal is missing or not found, falls back to default spawn.
 */

export default class PortalManager {
  constructor(world) {
    this.world = world;
    this.portalsByMap = {}; // mapId -> [{id, x, y, targetMap, targetPortal}]
  }

  /**
   * Register portals for a map (from map.json).
   */
  registerPortals(mapId, portals) {
    this.portalsByMap[mapId] = portals || [];
  }

  /**
   * Get all portals for a map.
   */
  getPortals(mapId) {
    return this.portalsByMap[mapId] || [];
  }

  /**
   * Find a portal by ID in a map.
   */
  findPortal(mapId, portalId) {
    return this.getPortals(mapId).find(p => p.id === portalId) || null;
  }

  /**
   * Find which portal the avatar is standing on (if any).
   */
  getPortalAt(mapId, x, y) {
    return (
      this.getPortals(mapId).find(p => {
        const px = p.x !== undefined ? p.x : p.pos?.[0];
        const py = p.y !== undefined ? p.y : p.pos?.[1];
        return (
          px !== undefined &&
          py !== undefined &&
          Math.round(px) === Math.round(x) &&
          Math.round(py) === Math.round(y)
        );
      }) || null
    );
  }

  /**
   * Resolve where the avatar should appear when entering via a portal,
   * including transition effect metadata and spawn overrides.
   * Returns {targetMap, x, y, z, facing, transition, cutscene, script} or null.
   */
  resolveDestination(portal) {
    if (!portal) return null;
    const targetMap = portal.targetMap || portal.zones?.[0] || null;
    if (!targetMap) return null;

    const transition = portal.transition
      ? {
          effect: portal.transition.effect || 'fade',
          duration: Number(portal.transition.duration) || 450,
        }
      : { effect: 'fade', duration: 450 };

    if (typeof portal.targetX === 'number' && typeof portal.targetY === 'number') {
      return {
        targetMap,
        x: portal.targetX,
        y: portal.targetY,
        z: typeof portal.targetZ === 'number' ? portal.targetZ : 0,
        facing: portal.targetFacing || portal.facing || 'S',
        transition,
        cutscene: portal.cutscene || null,
        script: portal.scripts?.onEnter || portal.scripts?.onInteract || null,
      };
    }

    if (!portal.targetPortal) {
      return {
        targetMap,
        x: null,
        y: null,
        z: null,
        facing: portal.targetFacing || 'S',
        transition,
        cutscene: portal.cutscene || null,
        script: portal.scripts?.onEnter || portal.scripts?.onInteract || null,
      };
    }

    const dest = this.findPortal(targetMap, portal.targetPortal);
    if (!dest) {
      console.warn(
        `PortalManager: target portal "${portal.targetPortal}" not found in "${targetMap}"`
      );
      return null;
    }
    const dx = dest.x !== undefined ? dest.x : (dest.pos?.[0] ?? 0);
    const dy = dest.y !== undefined ? dest.y : (dest.pos?.[1] ?? 0);
    const dz = dest.z !== undefined ? dest.z : (dest.pos?.[2] ?? 0);
    const offset = Array.isArray(portal.spawnOffset) ? portal.spawnOffset : [0, 1];
    return {
      targetMap,
      x: dx + (Number(offset[0]) || 0),
      y: dy + (Number(offset[1]) || 0),
      z: dz,
      facing: portal.targetFacing || dest.facing || 'N',
      transition,
      cutscene: portal.cutscene || null,
      script: portal.scripts?.onEnter || portal.scripts?.onInteract || null,
    };
  }

  /**
   * Validate all portal links. Returns list of broken links.
   */
  validate() {
    const broken = [];
    for (const [mapId, portals] of Object.entries(this.portalsByMap)) {
      for (const portal of portals) {
        const targetMap = portal.targetMap || portal.zones?.[0];
        if (!targetMap) {
          broken.push({ map: mapId, portal: portal.id, issue: 'missing targetMap' });
        } else if (portal.targetPortal) {
          const dest = this.findPortal(targetMap, portal.targetPortal);
          if (!dest) {
            broken.push({
              map: mapId,
              portal: portal.id,
              issue: `target portal "${portal.targetPortal}" not found in "${targetMap}"`,
            });
          }
        }
      }
    }
    return broken;
  }
}
