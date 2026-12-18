/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import {
  parsePortalUri as parseSpecPortalUri,
  formatPortalUri as formatSpecPortalUri,
} from 'pixospritz-specs/universe';

/**
 * Parses a federated cross-package portal URI:
 *   `pxz://<universe-id>/<world-id>#<portal-id>`
 * Delegates to the canonical `pixospritz-specs/universe` parser.
 * @param {string} uri
 * @returns {{ universeId: string, worldId: string, portalId: string|null }|null}
 */
export function parsePortalUri(uri) {
  const res = parseSpecPortalUri(uri);
  if (!res || !res.valid) return null;
  return {
    universeId: res.universeId,
    worldId: res.worldId,
    portalId: res.portalId || null,
  };
}

/**
 * Formats a canonical federated portal URI (`pxz://universe-id/world-id#portal-id`).
 * @param {{ universeId: string, worldId: string, portalId?: string }} options - Options object.
 * @returns {*|null}
 */
export function formatPortalUri({ universeId, worldId, portalId = null }) {
  if (!universeId || !worldId) return null;
  return formatSpecPortalUri({ universeId, worldId, portalId });
}

/**
 * Builds the SaveManager namespace for a federated universe/world (`universe:<id>/world:<id>`).
 * @param {string} universeId - Universe ID.
 * @param {string} worldId - World ID.
 * @returns {string}
 */
export function getUniverseSaveNamespace(universeId, worldId) {
  return `universe:${universeId}/world:${worldId}`;
}

/**
 * PortalManager: links doorways within a package and across federated `.pxz` worlds
 * via `universe.json` and `pxz://universe-id/world-id#portal-id` URIs.
 */
export default class PortalManager {
  /**
   * Creates a new PortalManager instance.
   * @param {World} world - World.
   */
  constructor(world) {
    this.world = world;
    this.portalsByMap = {}; // mapId -> [{id, x, y, targetMap, targetPortal, targetUri}]
    this.universe = null;
  }

  /**
   * Loads a `universe.json` federation manifest defining worlds and cross-boundary transfer rules.
   * Supports both `{ id, worlds, defaultTransfer }` and `{ universeId, linkedWorlds, portals }`.
   * @param {object} universeDoc
   */
  loadUniverse(universeDoc) {
    if (!universeDoc || typeof universeDoc !== 'object') {
      this.universe = null;
      return;
    }
    const worlds = {};
    if (Array.isArray(universeDoc.worlds)) {
      for (const entry of universeDoc.worlds) {
        const wid = entry?.id || entry?.worldId;
        if (!wid) continue;
        worlds[wid] = {
          ...(worlds[wid] || {}),
          ...entry,
        };
      }
    } else if (universeDoc.worlds && typeof universeDoc.worlds === 'object') {
      Object.assign(worlds, universeDoc.worlds);
    }
    if (Array.isArray(universeDoc.linkedWorlds)) {
      for (const entry of universeDoc.linkedWorlds) {
        if (!entry || !entry.worldId) continue;
        worlds[entry.worldId] = {
          ...(worlds[entry.worldId] || {}),
          ...entry,
        };
      }
    }
    const transferableKeys = Array.isArray(universeDoc.portals?.transferableKeys)
      ? [...universeDoc.portals.transferableKeys]
      : [];
    this.universe = {
      id: universeDoc.id || universeDoc.universeId || 'default-universe',
      name: universeDoc.name || 'Shared Universe',
      worlds,
      defaultTransfer: {
        inventory: false,
        stats: true,
        flags: transferableKeys.length > 0,
        allowedItems: [],
        transferableKeys,
        ...(universeDoc.defaultTransfer || {}),
      },
    };
  }

  /**
   * Resolves explicit state-transfer rules when crossing from one `.pxz` world into another.
   * @param {string} universeId - Universe ID.
   * @param {string} targetWorldId - Target world ID.
   * @returns {Record<string, any>}
   */
  getTransferRules(universeId, targetWorldId) {
    const base = this.universe?.defaultTransfer || {
      inventory: false,
      stats: true,
      flags: false,
      allowedItems: [],
    };
    const worldDef =
      this.universe && this.universe.id === universeId
        ? this.universe.worlds?.[targetWorldId]
        : null;
    return {
      ...base,
      ...(worldDef?.transfer || {}),
    };
  }

  /**
   * Register portals for a map (from map.json).
   * @param {string} mapId - Map ID.
   * @param {*} portals - Portals.
   */
  registerPortals(mapId, portals) {
    this.portalsByMap[mapId] = portals || [];
  }

  /**
   * Get all portals for a map.
   * @param {string} mapId - Map ID.
   * @returns {Array<any>}
   */
  getPortals(mapId) {
    return this.portalsByMap[mapId] || [];
  }

  /**
   * Find a portal by ID in a map.
   * @param {string} mapId - Map ID.
   * @param {string} portalId - Portal ID.
   * @returns {*|null}
   */
  findPortal(mapId, portalId) {
    return this.getPortals(mapId).find(p => p.id === portalId) || null;
  }

  /**
   * Find which portal the avatar is standing on (if any).
   * @param {string} mapId - Map ID.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @returns {*|null}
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
   * supporting both local map portals and federated `pxz://universe-id/world-id#portal-id` URIs.
   * @param {*} portal - Portal.
   * @returns {Object|null}
   */
  resolveDestination(portal) {
    if (!portal) return null;

    const transition = portal.transition
      ? {
          effect: portal.transition.effect || 'fade',
          duration: Number(portal.transition.duration) || 450,
        }
      : { effect: 'fade', duration: 450 };

    // Federated cross-package portal URI
    const uriStr =
      portal.targetUri ||
      portal.url ||
      (typeof portal.targetMap === 'string' && portal.targetMap.startsWith('pxz://')
        ? portal.targetMap
        : null);
    if (uriStr) {
      const parsed = parsePortalUri(uriStr);
      if (!parsed) return null;
      const worldMeta =
        this.universe && this.universe.id === parsed.universeId
          ? this.universe.worlds?.[parsed.worldId] || null
          : null;
      return {
        federated: true,
        uri: formatPortalUri(parsed),
        universeId: parsed.universeId,
        worldId: parsed.worldId,
        portalId: parsed.portalId,
        packageUrl: worldMeta?.packageUrl || portal.packageUrl || null,
        saveNamespace: getUniverseSaveNamespace(parsed.universeId, parsed.worldId),
        transferRules: this.getTransferRules(parsed.universeId, parsed.worldId),
        transition,
        cutscene: portal.cutscene || null,
        script: portal.scripts?.onEnter || portal.scripts?.onInteract || null,
      };
    }

    const targetMap = portal.targetMap || portal.zones?.[0] || null;
    if (!targetMap) return null;

    if (typeof portal.targetX === 'number' && typeof portal.targetY === 'number') {
      return {
        federated: false,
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
        federated: false,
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
        `PortalManager: target portal "${portal.targetPortal}" not found in "${targetMap}", falling back to defaultSpawn`
      );
      return {
        federated: false,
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
    const dx = dest.x !== undefined ? dest.x : (dest.pos?.[0] ?? 0);
    const dy = dest.y !== undefined ? dest.y : (dest.pos?.[1] ?? 0);
    const dz = dest.z !== undefined ? dest.z : (dest.pos?.[2] ?? 0);
    const offset = Array.isArray(portal.spawnOffset) ? portal.spawnOffset : [0, 1];
    return {
      federated: false,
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
   * Validate all portal links (local and federated). Returns list of broken links.
   * @returns {Array<any>}
   */
  validate() {
    const broken = [];
    for (const [mapId, portals] of Object.entries(this.portalsByMap)) {
      for (const portal of portals) {
        const uri = portal.targetUri || portal.url;
        if (uri) {
          if (!parsePortalUri(uri)) {
            broken.push({
              map: mapId,
              portal: portal.id,
              issue: `invalid targetUri "${uri}"`,
            });
          }
          continue;
        }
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
