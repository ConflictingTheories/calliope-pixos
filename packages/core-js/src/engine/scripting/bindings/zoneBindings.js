import { debug } from '@Engine/utils/debug-logger.js';
import Pathfinder from '@Engine/core/scene/Pathfinder.js';

/**
 * PixoScript bindings for zones, portals, tile overlays, pathfinding,
 * geo chains, procedural zones, and trigger volumes.
 * @param {{ engine: GLEngine, envScope: any, pixoscript: any, toPlainVal: any, [key: string]: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createZoneBindings({ engine, envScope, pixoscript, toPlainVal, toLuaVal, lib }) {
  const load_map = mapId => {
    try {
      const requested = toPlainVal(mapId);
      const zoneId = Array.isArray(requested) ? requested[0] : requested;
      if (typeof zoneId !== 'string' || !zoneId) {
        console.warn('load_map: invalid mapId', mapId);
        return;
      }
      const world = engine.world || engine.spritz?.world;
      if (!world) {
        console.warn('load_map: no world');
        return;
      }
      const zip = world.spritz?.zip || engine.spritz?.zip || world.spritz?.bundleZip;
      if (zip && world.loadZoneFromZip) {
        const p = world
          .loadZoneFromZip(zoneId, zip, false, null)
          .catch(e => console.warn('load_map failed', e))
          .finally(() => {
            if (world._pendingZoneLoad === p) world._pendingZoneLoad = null;
          });
        world._pendingZoneLoad = p;
      } else if (world.loadZone) {
        const p = world
          .loadZone(zoneId)
          .catch(e => console.warn('load_map failed', e))
          .finally(() => {
            if (world._pendingZoneLoad === p) world._pendingZoneLoad = null;
          });
        world._pendingZoneLoad = p;
      } else {
        console.warn('load_map: no zone loader available');
      }
    } catch (e) {
      console.warn('load_map failed', e);
    }
  };

  const highlight_tiles = (tiles, style) => {
    try {
      const world = engine.world || engine.spritz?.world;
      if (!world) return;
      const zone = world.getZoneById(world.currentZoneId);
      if (!zone) return;
      const arr = toPlainVal(tiles);
      const list = Array.isArray(arr) ? arr : Object.values(arr || {});
      zone._highlightedTiles = list;
      zone._highlightStyle = style || 'move';
      const colors = {
        move: [0.3, 0.8, 0.3, 0.5],
        targetable: [0.8, 0.3, 0.3, 0.5],
        targeted: [1.0, 0.2, 0.2, 0.7],
      };
      zone._highlight = colors[style] || colors.move;
      if (typeof zone.setTileOverlay === 'function') {
        const layer = style === 'targetable' || style === 'targeted' ? 2 : 1;
        const val = style === 'targeted' ? 240 : 180;
        zone.setTileOverlay(layer, list, val);
      }
    } catch (e) {
      console.warn('highlight_tiles failed', e);
    }
  };

  const clear_highlight = () => {
    try {
      const world = engine.world || engine.spritz?.world;
      if (!world) return;
      const zone = world.getZoneById(world.currentZoneId);
      if (!zone) return;
      zone._highlightedUnits = null;
      zone._highlightedTiles = null;
      zone.clearTileOverlay?.(1);
      zone.clearTileOverlay?.(2);
    } catch (e) {
      console.warn('clear_highlight failed', e);
    }
  };

  return {
    remove_all_zones: () => {
      debug('PixoScript', 'removing all zones via lua');
      return engine.spritz.world.removeAllZones();
    },
    load_zone_from_zip: (z, zip) => {
      debug('PixoScript', 'loading zone from zip via lua', {
        world: engine.spritz.world,
        z,
        zip,
      });
      return engine.spritz.world.loadZoneFromZip(z, zip, false);
    },
    load_zone: zone => {
      const requested = toPlainVal(zone);
      const zoneId = Array.isArray(requested) ? requested[0] : requested;
      if (typeof zoneId !== 'string' || !zoneId) {
        throw new TypeError('pixos.load_zone expects a zone ID or a non-empty list of zone IDs');
      }
      return engine.spritz.world.loadZoneFromZip(zoneId, engine.spritz.zip, false);
    },
    travel_portal: async portalIdOrUri => {
      const world = engine.world || engine.spritz?.world;
      if (!world) return null;
      const raw = toPlainVal(portalIdOrUri);
      let portal = null;
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (/^pxz:\/\//i.test(trimmed)) {
          portal = { id: 'script_portal', targetUri: trimmed };
        } else {
          const currentZoneId = world.currentZoneId || world.currentZone?.id;
          portal =
            world.portalManager?.findPortal?.(currentZoneId, trimmed) ||
            world.currentZone?.portals?.find?.(p => p.id === trimmed) ||
            null;
        }
      } else if (raw && typeof raw === 'object') {
        portal = raw;
      }
      if (!portal) {
        console.warn('[PixoScript] travel_portal: portal not found:', raw);
        return null;
      }
      if (world.avatarManager?.travelViaPortal) {
        return world.avatarManager.travelViaPortal(portal);
      }
      const dest = world.portalManager?.resolveDestination?.(portal);
      if (!dest) return null;
      if (dest.federated) {
        let avatarBytes = null;
        const bundleMgr = engine.avatarBundleManager;
        if (bundleMgr?.avatarDoc && typeof bundleMgr.exportToBytes === 'function') {
          try {
            avatarBytes = await bundleMgr.exportToBytes();
          } catch {
            avatarBytes = null;
          }
        }
        const payload = {
          ...dest,
          sourceMap: world.currentZoneId || null,
          sourcePortalId: portal.id || null,
          avatarBytes,
        };
        engine._callbackManager?.emit?.('portal:federated', payload);
        if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pixos:federated-portal', { detail: payload }));
        }
        return payload;
      }
      if (dest.targetMap) {
        const zip = world.spritz?.zip || engine.spritz?.zip || world.spritz?.bundleZip;
        if (zip && world.loadZoneFromZip) {
          await world.loadZoneFromZip(dest.targetMap, zip, false, dest.transition);
        } else if (world.loadZone) {
          await world.loadZone(dest.targetMap);
        }
      }
      return dest;
    },
    load_map,
    set_zone: mapId => load_map(mapId),
    transition_zone: (zoneId, effect = 'fade', duration = 450, targetPos = null) => {
      const world = engine.world || engine.spritz?.world;
      if (!world || !zoneId) return;
      const rm = engine.renderManager;
      const dur = Math.max(0, Number(duration) || 450);
      const run = async () => {
        try {
          if (rm?.startTransition && effect && effect !== 'none') {
            await rm.startTransition({ effect, direction: 'out', duration: Math.round(dur / 2) });
          }
          const zip = world.spritz?.zip || engine.spritz?.zip || world.spritz?.bundleZip;
          if (zip && world.loadZoneFromZip) {
            await world.loadZoneFromZip(zoneId, zip, false, null);
          } else if (world.loadZone) {
            await world.loadZone(zoneId);
          }
          const pos = toPlainVal(targetPos);
          if (pos && (pos.x !== undefined || Array.isArray(pos))) {
            const tx = Array.isArray(pos) ? pos[0] : pos.x;
            const ty = Array.isArray(pos) ? pos[1] : pos.y;
            const tz = Array.isArray(pos) ? pos[2] : pos.z;
            lib.set_sprite_pos('avatar', tx, ty, tz);
          }
          if (rm?.startTransition && effect && effect !== 'none') {
            await rm.startTransition({ effect, direction: 'in', duration: Math.round(dur / 2) });
          }
        } catch (e) {
          console.warn('pixos.transition_zone failed:', zoneId, e);
        }
      };
      return run();
    },
    load_scripts: scripts => {
      debug('PixoScript', 'loading scripts via lua', { scripts, envScope });
      return envScope.zone.loadScripts(scripts);
    },
    reload_scripts: () => {
      debug('PixoScript', 'reloading zone scripts via lua');
      if (envScope.zone && typeof envScope.zone.loadScripts === 'function') {
        return envScope.zone.loadScripts(true);
      }
    },
    can_walk: (x, y, ignoreSpriteId = 'avatar') => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (!zone) return false;
      if (typeof zone.canWalk === 'function') return zone.canWalk(x, y, ignoreSpriteId);
      if (typeof zone.isWalkable === 'function') {
        return Boolean(zone.isWalkable(x, y, undefined, ignoreSpriteId));
      }
      return true;
    },
    get_cell_height: (x, y, currentZ) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (!zone || typeof zone.getHeight !== 'function') return 0;
      let refZ = typeof currentZ === 'number' && !Number.isNaN(currentZ) ? currentZ : null;
      if (refZ === null) {
        const avatar =
          zone.avatar ||
          zone.getSpriteById?.('avatar') ||
          world?.spriteDict?.avatar ||
          zone.spriteList?.find?.(s => s?.bindCamera);
        const az = Array.isArray(avatar?.pos) ? avatar.pos[2] : avatar?.pos?.z;
        if (typeof az === 'number' && !Number.isNaN(az)) refZ = az;
      }
      const h = zone.getHeight(Number(x) + 0.5, Number(y) + 0.5, refZ);
      return typeof h === 'number' && !Number.isNaN(h) ? h : 0;
    },
    highlight_units: (units, style) => {
      try {
        const world = engine.world || engine.spritz?.world;
        if (!world) return;
        const zone = world.getZoneById(world.currentZoneId);
        if (!zone) return;
        zone._highlightedUnits = units;
        zone._highlightStyle = style || 'targetable';
      } catch (e) {
        console.warn('highlight_units failed', e);
      }
    },
    highlight_tiles,
    highlight_tile: (x, y, color) => highlight_tiles([{ x, y }], color),
    clear_highlight,
    clear_tile_highlights: () => clear_highlight(),
    set_tile_overlay: (layer, tiles, value = 255) => {
      const zone = engine.spritz?.world?.currentZone;
      if (!zone?.setTileOverlay) return;
      const arr = toPlainVal(tiles);
      const list = Array.isArray(arr) ? arr : Object.values(arr || {});
      const ch = layer === undefined || layer === null ? 1 : Number(layer);
      zone.setTileOverlay(ch, list, value);
    },
    clear_tile_overlay: layer => {
      const ch = layer === undefined || layer === null ? 1 : Number(layer);
      engine.spritz?.world?.currentZone?.clearTileOverlay?.(ch);
    },
    find_path: (startX, startY, endX, endY) => {
      try {
        const world = engine.world || engine.spritz?.world;
        const empty = () => new pixoscript.Table([]);
        if (!world) return empty();
        const zone = world.getZoneById(world.currentZoneId);
        if (!zone) return empty();
        const pathfinder = new Pathfinder(zone);
        const path = pathfinder.findPath(startX, startY, endX, endY, {
          allowDiagonal: false,
          smoothPath: false,
        });
        if (!path) return empty();
        return new pixoscript.Table(
          path.map(p => new pixoscript.Table({ x: Math.floor(p[0]), y: Math.floor(p[1]) }))
        );
      } catch (e) {
        console.warn('find_path failed', e);
        return new pixoscript.Table([]);
      }
    },
    get_hovered_tile: () => toLuaVal(engine.inputManager?.mouse?.hoveredTile || null),
    get_clicked_tile: () => toLuaVal(engine.inputManager?.mouse?.clickedTile || null),
    consume_clicked_tile: () => {
      const mouse = engine.inputManager?.mouse;
      const t = mouse?.clickedTile || null;
      if (mouse) mouse.clickedTile = null;
      return toLuaVal(t);
    },
    resolve_geo_chain: (symbolId, x, y, label = 'CHAIN') => {
      const zone = engine.spritz?.world?.currentZone;
      if (!zone?.geoSystem) return null;
      const res = zone.geoSystem.resolveGeoChain(symbolId, x, y);
      if (res.comboCount > 0) {
        engine.hud?.damagePopups?.showCombo(res.comboCount, label || 'CHAIN');
      }
      return toLuaVal(res);
    },
    get_geo_effects_at: (x, y) => {
      const zone = engine.spritz?.world?.currentZone;
      return toLuaVal(zone?.geoSystem ? zone.geoSystem.getActiveEffectsAt(x, y) : []);
    },
    build_procedural_zone: (zoneId, specTable) => {
      const spec = toPlainVal(specTable);
      const world = engine.spritz?.world;
      const baseZone = world?.currentZone;
      if (!world || !spec || !baseZone) return false;
      if (typeof baseZone.disposeChunks === 'function') {
        baseZone.disposeChunks();
      } else {
        const gl = engine.gl;
        if (gl && Array.isArray(baseZone.chunks)) {
          for (const ch of baseZone.chunks) {
            if (ch?.vPos) gl.deleteBuffer(ch.vPos.buffer || ch.vPos);
            if (ch?.vTex) gl.deleteBuffer(ch.vTex.buffer || ch.vTex);
            if (ch?.vNorm) gl.deleteBuffer(ch.vNorm.buffer || ch.vNorm);
            if (ch?.vAO) gl.deleteBuffer(ch.vAO.buffer || ch.vAO);
            if (ch?.vEmissive) gl.deleteBuffer(ch.vEmissive.buffer || ch.vEmissive);
          }
        }
        baseZone.chunks = [];
      }
      baseZone.id = zoneId || baseZone.id;
      if (world.zoneDict && baseZone.id) {
        world.zoneDict[baseZone.id] = baseZone;
      }
      if (Array.isArray(spec.cells)) baseZone.cells = spec.cells;
      if (Array.isArray(spec.heights)) baseZone.heights = spec.heights;
      if (spec.bounds) baseZone.bounds = spec.bounds;
      baseZone.size = [
        baseZone.bounds[2] - baseZone.bounds[0],
        baseZone.bounds[3] - baseZone.bounds[1],
      ];
      baseZone.onTilesetDefinitionLoaded?.();
      if (spec.attributes && baseZone.geoSystem) {
        baseZone.geoSystem.loadFromAttributes(spec.attributes);
      }
      return true;
    },
    add_trigger_volume: spec => {
      if (!engine.physicsManager?.addTriggerVolume) return null;
      return engine.physicsManager.addTriggerVolume(toPlainVal(spec) || {});
    },
    remove_trigger_volume: id => engine.physicsManager?.removeTriggerVolume?.(id) ?? false,
  };
}
