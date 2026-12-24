/**
 * High level Zone Manager - handles zone management logic - handling transitions, events, and players.
 */
export default class ZoneHandler {
  /**
   * @param {ClientManager} clientManager - Client manager.
   * @param {{ authority?: any, maxUpdatesPerSec?: any, maxStepDistance?: any, maxStatePayloadBytes?: any, stateStore?: any }} [opts] - Opts.
   */
  constructor(clientManager, opts = {}) {
    /** @type {Map<string, Set<string>>} */
    this.zones = new Map();
    /** @type {Map<string, { version: number, entities: Map<string, object>, bounds?: number[] }>} */
    this.roomSnapshots = new Map();
    /** @type {Map<string, { count: number, windowStartMs: number }>} */
    this._rateState = new Map();
    /** @type {Map<string, string>} */
    this.zoneHosts = new Map();
    /** @type {Map<string, number>} */
    this._lastSnapshotPersistMs = new Map();
    /** @type {Map<string, number>} */
    this._lastPortalTeleportMs = new Map();
    /** @type {Map<string, { count: number, windowStartMs: number }>} */
    this._portalBudgetState = new Map();
    /** @type {Map<string, Set<string>>} */
    this.zonePortals = new Map();
    this.portalTeleportCooldownMs = opts.portalTeleportCooldownMs ?? 1500;
    this.maxPortalTeleportsPerMin = opts.maxPortalTeleportsPerMin ?? 10;
    this.snapshotPersistIntervalMs = opts.snapshotPersistIntervalMs ?? 1000;
    this.authority = opts.authority || 'server';
    this.maxUpdatesPerSec = opts.maxUpdatesPerSec ?? 30;
    this.maxStepDistance = opts.maxStepDistance ?? 12;
    this.maxStatePayloadBytes = opts.maxStatePayloadBytes ?? 64 * 1024;
    /** @type {import('../utils/stateStore.js').StateStore | null} */
    this.stateStore = opts.stateStore || null;

    /** @type {import('./clientManager.js').default} */
    this.clientManager = clientManager;
  }

  /**
   * Gets zone.
   * @param {string} id - ID.
   */
  getZone(id) {
    if (!this.zones.has(id)) return;
    return this.zones.get(id);
  }

  /**
   * Sets zone.
   * @param {string} id - ID.
   * @param {ZoneData} zoneData - Zone data.
   */
  setZone(id, zoneData) {
    return this.zones.set(id, zoneData);
  }

  /**
   * Builds zone sprites.
   * @param {string} zoneId - Zone ID.
   * @returns {Array<any>}
   */
  _buildZoneSprites(zoneId) {
    const zone = this.getZone(zoneId);
    if (!zone) return [];
    const sprites = [];
    for (const cid of zone) {
      const c = this.clientManager.getClient(cid);
      if (c && c.getAvatar()) {
        const avatar = c.getAvatar();
        const x =
          (avatar.pos && avatar.pos.x) != null ? avatar.pos.x : avatar.x != null ? avatar.x : 0;
        const y =
          (avatar.pos && avatar.pos.y) != null ? avatar.pos.y : avatar.y != null ? avatar.y : 0;
        const z =
          (avatar.pos && avatar.pos.z) != null ? avatar.pos.z : avatar.z != null ? avatar.z : 0;
        const id = avatar.id != null ? avatar.id : `avatar-${cid}`;
        sprites.push({
          clientId: cid,
          id,
          objId: avatar.objId || cid,
          x,
          y,
          z,
          avatar: { ...avatar, x, y, z, id, clientId: cid },
        });
      }
    }
    return sprites;
  }

  /**
   * Sends authoritative zone state.
   * @param {Client} client - Client.
   * @param {string} zoneId - Zone ID.
   */
  _sendAuthoritativeZoneState(client, zoneId) {
    if (!client || !client.isReady()) return;
    const snapshot = this.getRoomSnapshot(zoneId);
    const sprites = this._buildZoneSprites(zoneId);
    client.sendMessage('zone-state', { zoneId, version: snapshot.version, sprites });
  }

  /**
   * @param {string} zoneId - Zone ID.
   */
  _persistZoneSnapshot(zoneId) {
    if (!this.stateStore || typeof this.stateStore.saveZoneState !== 'function') return;
    const snap = this.roomSnapshots.get(zoneId);
    if (!snap) return;
    const entities = Object.fromEntries(snap.entities);
    this.stateStore
      .saveZoneState(zoneId, {
        version: snap.version,
        bounds: snap.bounds || null,
        hostId: this.zoneHosts.get(zoneId) || null,
        entities,
        players: entities,
      })
      .catch(() => {});
  }

  /**
   * @param {string} clientId - Client ID.
   * @param {Object} payload - Payload.
   */
  handleLoadZone(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client) return;

    const { zoneId } = payload || {};
    if (!zoneId || typeof zoneId !== 'string') return;

    const prevZoneId = client.getZoneId?.();
    if (prevZoneId && prevZoneId !== zoneId) {
      const oldZone = this.getZone(prevZoneId);
      if (oldZone) {
        oldZone.delete(clientId);
        if (oldZone.size === 0) {
          this.zones.delete(prevZoneId);
          this.roomSnapshots.delete(prevZoneId);
          this.zoneHosts.delete(prevZoneId);
          this.zonePortals.delete(prevZoneId);
        }
      }
    }

    if (!this.zones.has(zoneId)) {
      this.setZone(zoneId, new Set());
    }

    const zone = this.zones.get(zoneId);
    zone.add(clientId);
    client.setZoneId?.(zoneId);

    client.sendMessage('zone-loaded', { zoneId });
    console.info(`Client ${clientId} loaded zone ${zoneId}`);
  }

  /**
   * @param {string} clientId - Client ID.
   * @param {Object} payload - Payload.
   */
  handleJoinZone(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client) return;

    const { zoneId, avatar } = payload || {};
    if (!zoneId || typeof zoneId !== 'string') return;
    client.setAvatar(avatar);

    // Remove from previous zone if any
    const prevZoneId = client.getZoneId();
    if (prevZoneId && prevZoneId !== zoneId) {
      const oldZone = this.getZone(prevZoneId);
      if (oldZone) {
        oldZone.delete(clientId);
        const oldSnap = this.roomSnapshots.get(prevZoneId);
        oldSnap?.entities?.delete(clientId);
        this.stateStore?.removePlayerFromZone?.(prevZoneId, clientId).catch(() => {});
        this.broadcastToZone(prevZoneId, { type: 'player-left', payload: { clientId } });
        if (oldZone.size === 0) {
          this.zones.delete(prevZoneId);
          this.roomSnapshots.delete(prevZoneId);
          this.zoneHosts.delete(prevZoneId);
          this.stateStore?.deleteZoneState?.(prevZoneId).catch(() => {});
        } else if (this.zoneHosts.get(prevZoneId) === clientId) {
          this.zoneHosts.set(prevZoneId, oldZone.values().next().value);
        }
      }
    }

    // Add to new zone
    if (!this.zones.has(zoneId)) {
      this.setZone(zoneId, new Set());
    }
    const zone = this.getZone(zoneId);
    zone.add(clientId);
    client.setZoneId(zoneId);

    if (!this.zoneHosts.has(zoneId)) {
      this.zoneHosts.set(zoneId, clientId);
    }

    if (avatar && typeof avatar === 'object') {
      const snap = this.getRoomSnapshot(zoneId);
      const x = Number(avatar.pos?.x ?? avatar.x ?? 0);
      const y = Number(avatar.pos?.y ?? avatar.y ?? 0);
      const z = Number(avatar.pos?.z ?? avatar.z ?? 0);
      if ([x, y, z].every(Number.isFinite)) {
        const entry = {
          x,
          y,
          z,
          facing: avatar.facing ?? 'S',
          anim: avatar.anim ?? 'idle',
          state: avatar.state ?? 'active',
        };
        snap.entities.set(clientId, entry);
        this.stateStore?.savePlayerPosition?.(zoneId, clientId, entry).catch(() => {});
      }
    }

    const playersInZone = Array.from(zone)
      .filter(id => id !== clientId)
      .map(id => {
        const c = this.clientManager.getClient(id);
        return c ? { clientId: id, avatar: c.getAvatar() } : null;
      })
      .filter(Boolean);

    client.sendMessage('zone-joined', {
      zoneId,
      players: playersInZone,
      hostId: this.zoneHosts.get(zoneId) || null,
    });

    this.broadcastToZone(
      zoneId,
      { type: 'player-joined', payload: { client: { clientId, avatar } } },
      clientId
    );

    const updatedPlayers = Array.from(zone)
      .map(id => {
        const c = this.clientManager.getClient(id);
        return c ? { clientId: id, avatar: c.getAvatar() } : null;
      })
      .filter(Boolean);

    this.broadcastToZone(zoneId, { type: 'players-update', payload: { players: updatedPlayers } });

    // Send the server's authoritative snapshot directly to the joining client
    this._sendAuthoritativeZoneState(client, zoneId);
    this._persistZoneSnapshot(zoneId);

    console.info(`Client ${clientId} joined zone ${zoneId}`);
  }

  /**
   * Handle client disconnect with session preservation and map cleanup
   * @param {string} clientId
   */
  handleDisconnect(clientId) {
    this._rateState.delete(clientId);
    this._lastPortalTeleportMs.delete(clientId);
    this._portalBudgetState.delete(clientId);

    const client = this.clientManager.getClient(clientId);
    if (client && client.getZoneId()) {
      const zoneId = client.getZoneId();
      const zone = this.getZone(zoneId);
      if (zone) {
        zone.delete(clientId);
        const snap = this.roomSnapshots.get(zoneId);
        snap?.entities?.delete(clientId);

        this.broadcastToZone(zoneId, {
          type: 'player-disconnected',
          payload: { clientId, mayReconnect: true },
        });

        const updatedPlayers = Array.from(zone)
          .map(id => {
            const c = this.clientManager.getClient(id);
            return c ? { clientId: id, avatar: c.getAvatar() } : null;
          })
          .filter(Boolean);
        this.broadcastToZone(zoneId, {
          type: 'players-update',
          payload: { players: updatedPlayers },
        });

        if (zone.size === 0) {
          this.zones.delete(zoneId);
          this.roomSnapshots.delete(zoneId);
          this.zoneHosts.delete(zoneId);
          this.stateStore?.deleteZoneState?.(zoneId).catch(() => {});
        } else {
          if (this.zoneHosts.get(zoneId) === clientId) {
            this.zoneHosts.set(zoneId, zone.values().next().value);
          }
          this.stateStore?.removePlayerFromZone?.(zoneId, clientId).catch(() => {});
          this._persistZoneSnapshot(zoneId);
        }
      }
    }

    this.clientManager.handleDisconnect(clientId);
    console.info(`[ZoneHandler] Client ${clientId} disconnected`);
  }

  /**
   * Handle client reconnection to a zone
   * @param {string} clientId
   */
  handleReconnect(clientId) {
    const client = this.clientManager.getClient(clientId);
    if (client && client.getZoneId()) {
      const zoneId = client.getZoneId();
      let zone = this.getZone(zoneId);
      if (!zone) {
        zone = new Set();
        this.setZone(zoneId, zone);
      }
      zone.add(clientId);
      if (!this.zoneHosts.has(zoneId)) {
        this.zoneHosts.set(zoneId, clientId);
      }

      this.broadcastToZone(
        zoneId,
        {
          type: 'player-reconnected',
          payload: { clientId, avatar: client.getAvatar() },
        },
        clientId
      );

      this._sendAuthoritativeZoneState(client, zoneId);
      console.info(`[ZoneHandler] Client ${clientId} reconnected to zone ${zoneId}`);
    }
  }

  /**
   * @param {string} zoneId - Zone ID.
   * @param {string} message - Message.
   * @param {string} [excludeClientId] - Exclude client ID.
   */
  broadcastToZone(zoneId, message, excludeClientId = null) {
    const zone = this.getZone(zoneId);
    if (zone) {
      for (const clientId of zone) {
        if (clientId !== excludeClientId) {
          const client = this.clientManager.getClient(clientId);
          if (client && client.isReady()) {
            try {
              client.sendMessage(message.type, message.payload);
            } catch (e) {
              console.warn(`Failed to send to ${clientId}:`, e);
            }
          }
        }
      }
    }
  }

  /**
   * Validates zone state payload.
   * @param {Object} payload - Payload.
   * @param {string} zoneId - Zone ID.
   * @returns {{ valid: boolean, reason: string }|{ valid: boolean }}
   */
  _validateZoneStatePayload(payload, zoneId) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { valid: false, reason: 'invalid-payload' };
    }
    if (payload.zoneId && payload.zoneId !== zoneId) {
      return { valid: false, reason: 'zone-mismatch' };
    }
    try {
      if (JSON.stringify(payload).length > this.maxStatePayloadBytes) {
        return { valid: false, reason: 'payload-too-large' };
      }
    } catch {
      return { valid: false, reason: 'unserializable-payload' };
    }
    for (const listKey of ['sprites', 'entities']) {
      if (payload[listKey] !== undefined) {
        if (!Array.isArray(payload[listKey])) {
          return { valid: false, reason: `invalid-${listKey}` };
        }
        for (const item of payload[listKey]) {
          if (!item || typeof item !== 'object') {
            return { valid: false, reason: 'invalid-entity' };
          }
          const x = item.x ?? item.pos?.x;
          const y = item.y ?? item.pos?.y;
          const z = item.z ?? item.pos?.z ?? 0;
          if (![Number(x), Number(y), Number(z)].every(Number.isFinite)) {
            return { valid: false, reason: 'invalid-entity-coords' };
          }
        }
      }
    }
    return { valid: true };
  }

  /**
   * @param {string} clientId - Client ID.
   * @param {Object} payload - Payload.
   * @returns {{ accepted: boolean, reason: string }|{ accepted: boolean, reason: any }|{ accepted: boolean, version: any }}
   */
  handleZoneState(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client || !client.getZoneId()) {
      return { accepted: false, reason: 'not-in-zone' };
    }
    const zoneId = client.getZoneId();

    const isAuthorized =
      (this.authority === 'host' && this.zoneHosts.get(zoneId) === clientId) ||
      client.role === 'admin';
    if (!isAuthorized) {
      return { accepted: false, reason: 'unauthorized-zone-state' };
    }

    const check = this._validateZoneStatePayload(payload, zoneId);
    if (!check.valid) {
      return { accepted: false, reason: check.reason };
    }

    const snap = this.getRoomSnapshot(zoneId);
    const incomingList = Array.isArray(payload.entities)
      ? payload.entities
      : Array.isArray(payload.sprites)
        ? payload.sprites
        : null;
    if (incomingList) {
      snap.entities.clear();
      for (let i = 0; i < incomingList.length; i++) {
        const item = incomingList[i];
        const entityId = String(item.clientId ?? item.id ?? `entity-${i}`);
        snap.entities.set(entityId, {
          ...item,
          x: Number(item.x ?? item.pos?.x ?? 0),
          y: Number(item.y ?? item.pos?.y ?? 0),
          z: Number(item.z ?? item.pos?.z ?? 0),
        });
      }
    }
    snap.version += 1;
    const normalizedPayload = {
      ...payload,
      zoneId,
      version: snap.version,
    };

    this.broadcastToZone(zoneId, { type: 'zone-state', payload: normalizedPayload }, clientId);
    this._persistZoneSnapshot(zoneId);
    return { accepted: true, version: snap.version };
  }

  /**
   * @param {string} clientId - Client ID.
   * @param {Object} payload - Payload.
   */
  handleZoneStateRequest(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client || !client.getZoneId()) return;

    const zoneId = payload?.zoneId || client.getZoneId();
    if (zoneId !== client.getZoneId()) return;
    const zone = this.getZone(zoneId);
    if (!zone) return;

    this._sendAuthoritativeZoneState(client, zoneId);
  }

  /**
   * Gets room snapshot.
   * @param {string} zoneId - Zone ID.
   */
  getRoomSnapshot(zoneId) {
    if (!this.roomSnapshots.has(zoneId)) {
      this.roomSnapshots.set(zoneId, { version: 0, entities: new Map(), bounds: null });
    }
    return this.roomSnapshots.get(zoneId);
  }

  /**
   * Sets zone bounds.
   * @param {string} zoneId - Zone ID.
   * @param {number[]|null} bounds - Bounds.
   */
  setZoneBounds(zoneId, bounds) {
    const snap = this.getRoomSnapshot(zoneId);
    snap.bounds = Array.isArray(bounds) && bounds.length >= 4 ? bounds : null;
  }

  /**
   * Registers authoritative portal IDs for a zone (matching Edge ZoneRoomDO).
   * @param {string} zoneId
   * @param {string[]} portals
   * @returns {number}
   */
  registerZonePortals(zoneId, portals = []) {
    const valid = new Set();
    const rx = /^[a-zA-Z0-9_:-]{1,64}$/;
    for (const p of Array.isArray(portals) ? portals.slice(0, 128) : []) {
      const pid = String(p || '').trim();
      if (rx.test(pid)) valid.add(pid);
    }
    this.zonePortals.set(zoneId, valid);
    return valid.size;
  }

  /**
   * Computes avatar delta.
   * @param {*} prev - Prev.
   * @param {Record<string, any>} next - Next.
   * @returns {Record<string, any>}
   */
  computeAvatarDelta(prev, next) {
    if (!prev) return { ...next };
    const delta = {};
    for (const key of ['x', 'y', 'z', 'facing', 'anim', 'animFrame', 'state']) {
      if (next[key] !== undefined && next[key] !== prev[key]) {
        delta[key] = next[key];
      }
    }
    return delta;
  }

  /**
   * @param {string} clientId - Client ID.
   * @param {{ x?: number, pos?: { x: number, y: number, z?: number }, y?: number, z?: number, [key: string]: any }} [payload] - Payload.
   * @param {number} [nowMs] - Now ms.
   * @returns {{ accepted: boolean, reason: string }|{ accepted: boolean, version: any, delta: any }}
   */
  handleAvatarUpdate(clientId, payload = {}, nowMs = Date.now()) {
    const client = this.clientManager.getClient(clientId);
    if (!client || !client.getZoneId()) {
      return { accepted: false, reason: 'not-in-zone' };
    }

    let rate = this._rateState.get(clientId);
    if (!rate || nowMs - rate.windowStartMs >= 1000) {
      rate = { windowStartMs: nowMs, count: 0 };
      this._rateState.set(clientId, rate);
    }
    rate.count += 1;
    if (rate.count > this.maxUpdatesPerSec) {
      return { accepted: false, reason: 'rate-limited' };
    }

    const zoneId = client.getZoneId();
    const snap = this.getRoomSnapshot(zoneId);
    const prev = snap.entities.get(clientId) || null;

    const next = {
      x: Number(payload.x ?? payload.pos?.x ?? prev?.x ?? 0),
      y: Number(payload.y ?? payload.pos?.y ?? prev?.y ?? 0),
      z: Number(payload.z ?? payload.pos?.z ?? prev?.z ?? 0),
      facing: payload.facing ?? prev?.facing ?? 'S',
      anim: payload.anim ?? prev?.anim ?? 'idle',
      ...(payload.animFrame !== undefined
        ? { animFrame: payload.animFrame }
        : prev?.animFrame !== undefined
          ? { animFrame: prev.animFrame }
          : {}),
      state: payload.state ?? prev?.state ?? 'active',
    };

    if (![next.x, next.y, next.z].every(Number.isFinite)) {
      return { accepted: false, reason: 'invalid-coords' };
    }

    if (snap.bounds) {
      const [minX, minY, maxX, maxY] = snap.bounds;
      if (next.x < minX || next.x > maxX || next.y < minY || next.y > maxY) {
        return { accepted: false, reason: 'out-of-bounds' };
      }
    }

    if (prev) {
      const stepDist = Math.hypot(next.x - prev.x, next.y - prev.y, next.z - prev.z);
      const isPrivilegedTeleport =
        Boolean(payload.teleport) &&
        (client.role === 'director' ||
          client.role === 'admin' ||
          this.zoneHosts.get(zoneId) === clientId);
      const lastPortalMs = this._lastPortalTeleportMs.get(clientId) || 0;
      const rawPortalId = typeof payload.portalId === 'string' ? payload.portalId.trim() : '';
      const validPortalSyntax = /^[a-zA-Z0-9_:-]{1,64}$/.test(rawPortalId);
      const registered = this.zonePortals.get(zoneId);
      const portalKnown = !registered || registered.size === 0 || registered.has(rawPortalId);
      let pBudget = this._portalBudgetState.get(clientId);
      if (!pBudget || nowMs - pBudget.windowStartMs >= 60_000) {
        pBudget = { windowStartMs: nowMs, count: 0 };
        this._portalBudgetState.set(clientId, pBudget);
      }
      const withinPortalBudget =
        nowMs - lastPortalMs >= this.portalTeleportCooldownMs &&
        pBudget.count < this.maxPortalTeleportsPerMin;
      const isPortalTeleport =
        Boolean(payload.teleport) && validPortalSyntax && portalKnown && withinPortalBudget;
      const allowTeleport = isPrivilegedTeleport || isPortalTeleport;
      if (!allowTeleport && stepDist > this.maxStepDistance) {
        const reason =
          Boolean(payload.teleport) && validPortalSyntax && !portalKnown
            ? 'unknown-portal'
            : 'speed-exceeded';
        return { accepted: false, reason };
      }
      if (isPortalTeleport && stepDist > this.maxStepDistance) {
        this._lastPortalTeleportMs.set(clientId, nowMs);
        pBudget.count += 1;
      }
    }

    const delta = this.computeAvatarDelta(prev, next);
    if (Object.keys(delta).length === 0) {
      return { accepted: true, version: snap.version, delta };
    }

    snap.entities.set(clientId, next);
    snap.version += 1;
    client.setAvatar({
      ...(client.getAvatar() || {}),
      ...next,
      pos: { x: next.x, y: next.y, z: next.z },
    });

    this.stateStore?.savePlayerPosition?.(zoneId, clientId, next).catch(() => {});
    const lastPersist = this._lastSnapshotPersistMs.get(zoneId) || 0;
    if (nowMs - lastPersist >= this.snapshotPersistIntervalMs) {
      this._lastSnapshotPersistMs.set(zoneId, nowMs);
      this._persistZoneSnapshot(zoneId);
    }

    this.broadcastToZone(
      zoneId,
      {
        type: 'avatar-delta',
        payload: { clientId, version: snap.version, delta },
      },
      clientId
    );

    return { accepted: true, version: snap.version, delta };
  }

  /**
   * Releases resources and cleans up state.
   */
  destroy() {
    this.zones?.clear?.();
    this.roomSnapshots?.clear?.();
    this.zoneHosts?.clear?.();
    this._rateState?.clear?.();
    this._lastSnapshotPersistMs?.clear?.();
    this._lastPortalTeleportMs?.clear?.();
    this._portalBudgetState?.clear?.();
    this.zonePortals?.clear?.();
  }
}
