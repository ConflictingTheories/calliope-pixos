import { debug, debugWarn } from '../../utils/debugLogger.js';
import Pathfinder from '@Engine/core/scene/pathfinding/Pathfinder.js';
import { dispatchEngineEvent } from '@Engine/core/utils/eventTarget.js';
import { openWorldZone } from '@Engine/core/scene/worldZoneStack.js';

/**
 * PixoScript bindings for zones, portals, tile overlays, pathfinding,
 * geo chains, procedural zones, and trigger volumes.
 * @param {{ engine: GLEngine, envScope: any, pixoscript: any, toPlainVal: any, [key: string]: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createZoneBindings({ engine, envScope, pixoscript, toPlainVal, toLuaVal, lib }) {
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
        cursor: [1.0, 0.85, 0.25, 0.65],
      };
      zone._highlight = colors[style] || colors.move;
      if (typeof zone.setTileOverlay === 'function') {
        const layer =
          style === 'targetable' || style === 'targeted' ? 2 : style === 'cursor' ? 3 : 1;
        const val = style === 'targeted' || style === 'cursor' ? 240 : 180;
        zone.setTileOverlay(layer, list, val);
      }
    } catch (e) {
      debugWarn('zoneBindings', 'highlight_tiles failed', e);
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
      debugWarn('zoneBindings', 'clear_highlight failed', e);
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
        debugWarn('zoneBindings', '[PixoScript] travel_portal: portal not found:', raw);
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
        dispatchEngineEvent(engine, 'pixos:federated-portal', payload);
        return payload;
      }
      if (dest.targetMap) {
        await openWorldZone(world, dest.targetMap, {
          skipCache: false,
          transition: dest.transition,
          zip: engine.spritz?.zip,
        });
      }
      return dest;
    },
    transition_zone: (zoneId, effect = 'fade', duration = 450, targetPos = null) => {
      const world = engine.world || engine.spritz?.world;
      const requested = toPlainVal(zoneId);
      const resolvedZone = Array.isArray(requested) ? requested[0] : requested;
      if (!world || typeof resolvedZone !== 'string' || !resolvedZone) return;
      const rm = engine.renderManager;
      const dur = Math.max(0, Number(duration) || 450);
      const run = async () => {
        try {
          if (rm?.startTransition && effect && effect !== 'none') {
            await rm.startTransition({ effect, direction: 'out', duration: Math.round(dur / 2) });
          }
          await openWorldZone(world, resolvedZone, {
            skipCache: false,
            transition: null,
            zip: engine.spritz?.zip,
          });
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
          debugWarn('zoneBindings', 'pixos.transition_zone failed:', zoneId, e);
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
    can_walk: (x, y, ignoreSpriteId = 'avatar', optsTable = null) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (!zone) return false;
      const rawOpts = optsTable ? toPlainVal(optsTable) : null;
      const opts = rawOpts && typeof rawOpts === 'object' ? { ...rawOpts } : {};
      if (typeof opts.z !== 'number') {
        const sp =
          zone.getSpriteById?.(ignoreSpriteId) ||
          world?.spriteDict?.[ignoreSpriteId] ||
          zone.avatar;
        const sz = Array.isArray(sp?.pos) ? sp.pos[2] : sp?.pos?.z;
        if (typeof sz === 'number' && !Number.isNaN(sz)) opts.z = sz;
      }
      if (typeof zone.canWalk === 'function') {
        return zone.canWalk(x, y, ignoreSpriteId, undefined, opts);
      }
      if (typeof zone.isWalkable === 'function') {
        return Boolean(zone.isWalkable(x, y, undefined, ignoreSpriteId, opts));
      }
      return true;
    },
    can_jump_to: (x, y, z = 0, ignoreSpriteId = 'avatar', optsTable = null) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope.zone || envScope.map;
      if (!zone) return false;
      const rawOpts = optsTable ? toPlainVal(optsTable) : null;
      const opts = {
        ...(rawOpts && typeof rawOpts === 'object' ? rawOpts : {}),
        z: Number(z) || 0,
        airborne: true,
      };
      if (typeof zone.canJumpTo === 'function') {
        return zone.canJumpTo(x, y, opts.z, ignoreSpriteId, opts);
      }
      if (typeof zone.isWalkable === 'function') {
        return Boolean(zone.isWalkable(x, y, undefined, ignoreSpriteId, opts));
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
      const nx = Number(x);
      const ny = Number(y);
      const sx = Number.isInteger(nx) ? nx + 0.5 : nx;
      const sy = Number.isInteger(ny) ? ny + 0.5 : ny;
      const h = zone.getHeight(sx, sy, refZ);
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
        debugWarn('zoneBindings', 'highlight_units failed', e);
      }
    },
    highlight_tiles,
    highlight_tile: (x, y, styleOrColor) => {
      try {
        const world = engine.world || engine.spritz?.world;
        const zone = world?.getZoneById?.(world.currentZoneId);
        if (!zone?.tileOverlay) return;
        const key = String(styleOrColor || 'move').toLowerCase();
        const isDanger =
          key === 'targeted' ||
          key === 'targetable' ||
          key === '#ef4444' ||
          key === '#dc2626' ||
          key === '#e11d48';
        const isAccent =
          key === 'cursor' || key === '#fbbf24' || key === '#fde047' || key === '#a78bfa';
        const layer = isDanger ? 2 : isAccent ? 3 : 1;
        const val = isDanger || isAccent ? 240 : 180;
        zone.tileOverlay.setCell(x - zone.bounds[0], y - zone.bounds[1], layer, val);
      } catch (e) {
        debugWarn('zoneBindings', 'highlight_tile failed', e);
      }
    },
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
    find_path: (startX, startY, endX, endY, optsTable = null) => {
      try {
        const world = engine.world || engine.spritz?.world;
        const empty = () => new pixoscript.Table([]);
        if (!world) return empty();
        const zone = world.getZoneById(world.currentZoneId);
        if (!zone) return empty();
        let sx = startX;
        let sy = startY;
        let ex = endX;
        let ey = endY;
        let rawOpts = optsTable;
        // Support both `find_path(sx, sy, ex, ey)` and documented `find_path({x,y}, {x,y}, opts)`
        const p0 = toPlainVal(startX);
        const p1 = toPlainVal(startY);
        if (p0 && typeof p0 === 'object' && p1 && typeof p1 === 'object') {
          sx = Array.isArray(p0) ? Number(p0[0]) : Number(p0.x);
          sy = Array.isArray(p0) ? Number(p0[1]) : Number(p0.y);
          ex = Array.isArray(p1) ? Number(p1[0]) : Number(p1.x);
          ey = Array.isArray(p1) ? Number(p1[1]) : Number(p1.y);
          rawOpts = endX;
        } else {
          sx = Number(sx);
          sy = Number(sy);
          ex = Number(ex);
          ey = Number(ey);
        }
        if (![sx, sy, ex, ey].every(Number.isFinite)) return empty();
        const opts = (rawOpts ? toPlainVal(rawOpts) : null) || {};
        const pathfinder = new Pathfinder(zone);
        const path = pathfinder.findPath(sx, sy, ex, ey, {
          allowDiagonal: opts.allowDiagonal ?? false,
          smoothPath: opts.smoothPath ?? false,
        });
        if (!path) return empty();
        return new pixoscript.Table(
          path.map(p => new pixoscript.Table({ x: Math.floor(p[0]), y: Math.floor(p[1]) }))
        );
      } catch (e) {
        debugWarn('zoneBindings', 'find_path failed', e);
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
    get_hovered_target: () => toLuaVal(engine.inputManager?.mouse?.hoveredTarget || null),
    get_clicked_target: () => toLuaVal(engine.inputManager?.mouse?.clickedTarget || null),
    consume_clicked_target: () => {
      const mouse = engine.inputManager?.mouse;
      const t = mouse?.clickedTarget || null;
      if (mouse) {
        mouse.clickedTarget = null;
        mouse.clickedTile = null;
      }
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
    set_layer_visible: (layerName, visible = true) => {
      const zone = engine.spritz?.world?.currentZone || envScope?.zone;
      if (!zone || typeof zone.setLayerVisible !== 'function') return false;
      zone.setLayerVisible(String(layerName), Boolean(visible));
      return true;
    },
    is_layer_visible: layerName => {
      const zone = engine.spritz?.world?.currentZone || envScope?.zone;
      if (!zone || typeof zone.isLayerVisible !== 'function') return true;
      return zone.isLayerVisible(String(layerName));
    },
    hide_object: id => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope?.zone;
      if (!zone) return false;
      const key = String(toPlainVal(id) ?? '');
      const obj =
        zone.getObjectById?.(key) ||
        zone.objectDict?.[key] ||
        zone.objectList?.find?.(o => o?.id === key) ||
        null;
      if (!obj) return false;
      obj.visible = false;
      return true;
    },
    show_object: id => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope?.zone;
      if (!zone) return false;
      const key = String(toPlainVal(id) ?? '');
      const obj =
        zone.getObjectById?.(key) ||
        zone.objectDict?.[key] ||
        zone.objectList?.find?.(o => o?.id === key) ||
        null;
      if (!obj || obj.removed) return false;
      obj.visible = true;
      return true;
    },
    destroy_object: id => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope?.zone;
      if (!zone) return false;
      const key = String(toPlainVal(id) ?? '');
      if (typeof zone.removeObject === 'function') {
        zone.removeObject(key);
        return true;
      }
      const obj =
        zone.getObjectById?.(key) ||
        zone.objectDict?.[key] ||
        zone.objectList?.find?.(o => o?.id === key) ||
        null;
      if (!obj) return false;
      obj.removed = true;
      obj.visible = false;
      obj.blocking = false;
      return true;
    },
    push_zone: async (zoneId, optsTable = null) => {
      const world = engine.world || engine.spritz?.world;
      const requested = toPlainVal(zoneId);
      const resolvedZone = Array.isArray(requested) ? requested[0] : requested;
      if (!world || typeof resolvedZone !== 'string' || !resolvedZone) return false;
      const opts = toPlainVal(optsTable) || {};
      if (typeof world.pushZone === 'function') {
        await world.pushZone(resolvedZone, opts);
        return true;
      }
      return false;
    },
    pop_zone: async (optsTable = null) => {
      const world = engine.world || engine.spritz?.world;
      if (!world || typeof world.popZone !== 'function') return false;
      const opts = toPlainVal(optsTable) || {};
      const restored = await world.popZone(opts);
      return Boolean(restored);
    },
    get_zone_stack_depth: () => {
      const world = engine.world || engine.spritz?.world;
      return Array.isArray(world?._zoneStack) ? world._zoneStack.length : 0;
    },
    get_current_zone_id: () => {
      const world = engine.world || engine.spritz?.world;
      return (
        world?.currentZoneId ||
        world?.currentZone?.id ||
        envScope?.zone?.id ||
        envScope?.map?.id ||
        null
      );
    },
    check_hit_cone: (originRef, targetRef, optsTable = null) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope?.zone;
      const opts = toPlainVal(optsTable) || {};

      const resolveEntity = ref => {
        const val = toPlainVal(ref);
        if (typeof val === 'string') {
          const sp =
            zone?.getSpriteById?.(val) ||
            world?.spriteDict?.[val] ||
            zone?.spriteList?.find?.(s => s?.id === val) ||
            null;
          if (!sp || sp.removed) return null;
          const p = sp.pos;
          const x = Array.isArray(p) ? Number(p[0]) || 0 : Number(p?.x) || 0;
          const y = Array.isArray(p) ? Number(p[1]) || 0 : Number(p?.y) || 0;
          const z = Array.isArray(p) ? Number(p[2]) || 0 : Number(p?.z) || 0;
          const wSize = Array.isArray(sp.worldSize) ? Number(sp.worldSize[0]) : Number(sp.radius);
          const radius = Number.isFinite(wSize) && wSize > 0 ? wSize * 0.42 : 0.35;
          return { x, y, z, radius, facing: sp.facing || null };
        }
        if (Array.isArray(val)) {
          return {
            x: Number(val[0]) || 0,
            y: Number(val[1]) || 0,
            z: Number(val[2]) || 0,
            radius: 0,
            facing: null,
          };
        }
        if (val && typeof val === 'object') {
          return {
            x: Number(val.x) || 0,
            y: Number(val.y) || 0,
            z: Number(val.z) || 0,
            radius: Number(val.radius) || 0,
            facing: val.facing || null,
          };
        }
        return null;
      };

      const facingToVec = facing => {
        const f = String(facing || 'S').toUpperCase();
        const diag = 0.70710678;
        const map = {
          N: [0, -1],
          S: [0, 1],
          E: [1, 0],
          W: [-1, 0],
          NE: [diag, -diag],
          NW: [-diag, -diag],
          SE: [diag, diag],
          SW: [-diag, diag],
        };
        return map[f] || [0, 1];
      };

      const a = resolveEntity(originRef);
      const b = resolveEntity(targetRef);
      if (!a || !b) {
        return toLuaVal({
          hit: false,
          distance: Infinity,
          effectiveDistance: Infinity,
          zDiff: Infinity,
          dot: -1,
        });
      }
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const dist = Math.hypot(vx, vy);
      const includeRadii = opts.includeRadii !== false;
      const effectiveDist = includeRadii ? Math.max(0, dist - a.radius - b.radius) : dist;
      const zDiff = Math.abs(b.z - a.z);

      let fx = Number(opts.dirX);
      let fy = Number(opts.dirY);
      if (!Number.isFinite(fx) || !Number.isFinite(fy) || Math.hypot(fx, fy) < 1e-6) {
        [fx, fy] = facingToVec(opts.facing || a.facing);
      } else {
        const fmag = Math.hypot(fx, fy);
        fx /= fmag;
        fy /= fmag;
      }
      const dot = dist > 1e-5 ? (vx / dist) * fx + (vy / dist) * fy : 1.0;

      const range = Number.isFinite(Number(opts.range)) ? Number(opts.range) : 1.6;
      const zTolerance = Number.isFinite(Number(opts.zTolerance)) ? Number(opts.zTolerance) : 1.0;
      const minDot = Number.isFinite(Number(opts.minDot)) ? Number(opts.minDot) : 0.25;
      const pointBlank = Number.isFinite(Number(opts.pointBlank)) ? Number(opts.pointBlank) : 0.75;
      const hit =
        effectiveDist <= range &&
        zDiff <= zTolerance &&
        (dot >= minDot || effectiveDist <= pointBlank);

      return toLuaVal({
        hit,
        distance: dist,
        effectiveDistance: effectiveDist,
        zDiff,
        dot,
      });
    },
    check_hit_radius: (originRef, targetRef, optsTable = null) => {
      const world = engine.world || engine.spritz?.world;
      const zone = world?.currentZone || envScope?.zone;
      const opts = toPlainVal(optsTable) || {};

      const resolveEntity = ref => {
        const val = toPlainVal(ref);
        if (typeof val === 'string') {
          const sp =
            zone?.getSpriteById?.(val) ||
            world?.spriteDict?.[val] ||
            zone?.spriteList?.find?.(s => s?.id === val) ||
            null;
          if (!sp || sp.removed) return null;
          const p = sp.pos;
          const x = Array.isArray(p) ? Number(p[0]) || 0 : Number(p?.x) || 0;
          const y = Array.isArray(p) ? Number(p[1]) || 0 : Number(p?.y) || 0;
          const z = Array.isArray(p) ? Number(p[2]) || 0 : Number(p?.z) || 0;
          const wSize = Array.isArray(sp.worldSize) ? Number(sp.worldSize[0]) : Number(sp.radius);
          const radius = Number.isFinite(wSize) && wSize > 0 ? wSize * 0.42 : 0.35;
          return { x, y, z, radius };
        }
        if (Array.isArray(val)) {
          return {
            x: Number(val[0]) || 0,
            y: Number(val[1]) || 0,
            z: Number(val[2]) || 0,
            radius: 0,
          };
        }
        if (val && typeof val === 'object') {
          return {
            x: Number(val.x) || 0,
            y: Number(val.y) || 0,
            z: Number(val.z) || 0,
            radius: Number(val.radius) || 0,
          };
        }
        return null;
      };

      const a = resolveEntity(originRef);
      const b = resolveEntity(targetRef);
      if (!a || !b) {
        return toLuaVal({
          hit: false,
          distance: Infinity,
          effectiveDistance: Infinity,
          zDiff: Infinity,
        });
      }
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const includeRadii = opts.includeRadii !== false;
      const effectiveDist = includeRadii ? Math.max(0, dist - a.radius - b.radius) : dist;
      const zDiff = Math.abs(b.z - a.z);
      const radius = Number.isFinite(Number(opts.radius)) ? Number(opts.radius) : 2.0;
      const zTolerance = Number.isFinite(Number(opts.zTolerance)) ? Number(opts.zTolerance) : 1.2;
      const hit = effectiveDist <= radius && zDiff <= zTolerance;

      return toLuaVal({
        hit,
        distance: dist,
        effectiveDistance: effectiveDist,
        zDiff,
      });
    },
  };
}
