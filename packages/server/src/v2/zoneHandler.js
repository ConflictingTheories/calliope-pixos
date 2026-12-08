/**
 * High level Zone Manager - handles zone management logic - handling transitions, events, and players.
 */
export default class ZoneHandler {
  constructor(clientManager, opts = {}) {
    /** @type {Map<string, Set<string>>} */
    this.zones = new Map();
    /** @type {Map<string, { version: number, entities: Map<string, object>, bounds?: number[] }>} */
    this.roomSnapshots = new Map();
    /** @type {Map<string, { lastUpdateMs: number, count: number, windowStartMs: number }>} */
    this._rateState = new Map();
    this.maxUpdatesPerSec = opts.maxUpdatesPerSec ?? 30;
    this.maxStepDistance = opts.maxStepDistance ?? 12;

    /** @type {import('./clientManager.js').default} */
    this.clientManager = clientManager;
  }

  /**
   *
   * @param {string} id
   * @returns
   */
  getZone(id) {
    if (!this.zones.has(id)) return;
    return this.zones.get(id);
  }

  /**
   *
   * @param {string} id
   * @param {any} zoneData
   * @returns
   */
  setZone(id, zoneData) {
    return this.zones.set(id, zoneData);
  }

  /**
   *
   * @param {string} clientId
   * @param {object} payload
   * @returns
   */
  handleLoadZone(clientId, payload) {
    /** @type{import("./clientManager.js").Client} */
    const client = this.clientManager.getClient(clientId);
    if (!client) return;

    const { zoneId } = payload;

    // Add to new zone
    if (!this.zones.has(zoneId)) {
      this.setZone(zoneId, new Set());
    }

    const zone = this.zones.get(zoneId);
    zone.add(clientId);

    client.sendMessage('zone-loaded', { zoneId });
    console.info(`Client ${clientId} loaded zone ${zoneId}`);
  }

  /**
   *
   * @param {string} clientId
   * @param {any} payload
   * @returns
   */
  handleJoinZone(clientId, payload) {
    /** @type{import("./clientManager.js").Client} */
    const client = this.clientManager.getClient(clientId);
    if (!client) return;

    const { zoneId, avatar } = payload;
    client.setAvatar(avatar);

    // Remove from previous zone if any
    if (client.getZoneId() && client.getZoneId() !== zoneId) {
      const oldZone = this.getZone(client.getZoneId());
      if (oldZone) {
        oldZone.delete(clientId);
        this.broadcastToZone(client.getZoneId(), { type: 'player-left', payload: { clientId } });
      }
    }

    // Add to new zone
    if (!this.zones.has(zoneId)) {
      this.setZone(zoneId, new Set());
    }
    const zone = this.getZone(zoneId);
    zone.add(clientId);
    client.setZoneId(zoneId);

    const playersInZone = Array.from(zone)
      .filter(id => id !== clientId)
      .map(id => {
        const c = this.clientManager.getClient(id);
        return c ? { clientId: id, avatar: c.getAvatar() } : null;
      })
      .filter(Boolean);

    client.sendMessage('zone-joined', { zoneId, players: playersInZone });

    // Inform others a player joined and broadcast current players list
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

    console.info(`Client ${clientId} joined zone ${zoneId}`);

    // After joining, request zone state to sync all sprites
    setTimeout(() => {
      this.broadcastToZone(zoneId, { type: 'zone-state-request', payload: { zoneId } });
    }, 100); // Small delay to ensure join is processed
  }

  /**
   * Handle client disconnect with session preservation
   * @param {string} clientId
   */
  handleDisconnect(clientId) {
    /** @type{import("./clientManager.js").Client} */
    const client = this.clientManager.getClient(clientId);
    if (client && client.getZoneId()) {
      const zoneId = client.getZoneId();
      const zone = this.getZone(zoneId);
      if (zone) {
        zone.delete(clientId);
        // Notify others but don't immediately remove - session may reconnect
        this.broadcastToZone(zoneId, {
          type: 'player-disconnected',
          payload: { clientId, mayReconnect: true },
        });

        // Broadcast updated player list after disconnect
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
        }
      }
    }

    // Use ClientManager's disconnect handling (preserves session for reconnection)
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
      const zone = this.getZone(zoneId);

      if (zone) {
        zone.add(clientId);
        this.broadcastToZone(
          zoneId,
          {
            type: 'player-reconnected',
            payload: { clientId, avatar: client.getAvatar() },
          },
          clientId
        );

        console.info(`[ZoneHandler] Client ${clientId} reconnected to zone ${zoneId}`);
      }
    }
  }

  /**
   *
   * @param {*} zoneId
   * @param {*} message
   * @param {*} excludeClientId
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
              console.info(
                `Broadcast to ${clientId} in zone ${zoneId}: ${message.type || 'message'}`
              );
            } catch (e) {
              console.warn(`Failed to send to ${clientId}:`, e);
            }
          }
        }
      }
    }
  }

  handleZoneState(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client || !client.getZoneId()) return;

    // Broadcast zone state to all clients in the zone
    this.broadcastToZone(client.getZoneId(), { type: 'zone-state', payload: payload });
  }

  handleZoneStateRequest(clientId, payload) {
    /** @type{import("./clientManager.js").Client} */
    const client = this.clientManager.getClient(clientId);
    if (!client || !client.getZoneId()) return;

    const { zoneId } = payload;
    const zone = this.getZone(zoneId);
    if (!zone) return;

    // Collect all sprites in the zone from all clients
    const sprites = [];
    for (const cid of zone) {
      const c = this.clientManager.getClient(cid);
      if (c && c.getAvatar()) {
        const avatar = c.getAvatar();
        // Normalize avatar representation: some clients send pos under 'pos' or top-level x/y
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

    // Send zone state to the requesting client
    if (client && client.isReady()) {
      const snapshot = this.getRoomSnapshot(zoneId);
      client.sendMessage('zone-state', { zoneId, version: snapshot.version, sprites });
    }
  }

  /**
   * Returns (or initializes) the authoritative room state snapshot for `zoneId`.
   */
  getRoomSnapshot(zoneId) {
    if (!this.roomSnapshots.has(zoneId)) {
      this.roomSnapshots.set(zoneId, { version: 0, entities: new Map(), bounds: null });
    }
    return this.roomSnapshots.get(zoneId);
  }

  /**
   * Configures world coordinate bounds `[minX, minY, maxX, maxY]` for a zone room.
   */
  setZoneBounds(zoneId, bounds) {
    const snap = this.getRoomSnapshot(zoneId);
    snap.bounds = Array.isArray(bounds) && bounds.length >= 4 ? bounds : null;
  }

  /**
   * Computes a compact delta object containing only changed avatar fields.
   */
  computeAvatarDelta(prev, next) {
    if (!prev) return { ...next };
    const delta = {};
    for (const key of ['x', 'y', 'z', 'facing', 'anim', 'state']) {
      if (next[key] !== undefined && next[key] !== prev[key]) {
        delta[key] = next[key];
      }
    }
    return delta;
  }

  /**
   * Authoritative avatar-update handler with rate limiting, coordinate/speed bounds validation,
   * room snapshot versioning, and delta-compressed broadcast to peers in the same zone.
   */
  handleAvatarUpdate(clientId, payload = {}, nowMs = Date.now()) {
    const client = this.clientManager.getClient(clientId);
    if (!client || !client.getZoneId()) {
      return { accepted: false, reason: 'not-in-zone' };
    }

    let rate = this._rateState.get(clientId);
    if (!rate || nowMs - rate.windowStartMs >= 1000) {
      rate = { windowStartMs: nowMs, count: 0, lastUpdateMs: 0 };
      this._rateState.set(clientId, rate);
    }
    rate.count += 1;
    if (rate.count > this.maxUpdatesPerSec) {
      return { accepted: false, reason: 'rate-limited' };
    }
    rate.lastUpdateMs = nowMs;

    const zoneId = client.getZoneId();
    const snap = this.getRoomSnapshot(zoneId);
    const prev = snap.entities.get(clientId) || null;

    const next = {
      x: Number(payload.x ?? payload.pos?.x ?? prev?.x ?? 0),
      y: Number(payload.y ?? payload.pos?.y ?? prev?.y ?? 0),
      z: Number(payload.z ?? payload.pos?.z ?? prev?.z ?? 0),
      facing: payload.facing ?? prev?.facing ?? 'S',
      anim: payload.anim ?? prev?.anim ?? 'idle',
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
      if (stepDist > this.maxStepDistance) {
        return { accepted: false, reason: 'speed-exceeded' };
      }
    }

    const delta = this.computeAvatarDelta(prev, next);
    if (Object.keys(delta).length === 0) {
      return { accepted: true, version: snap.version, delta };
    }

    snap.entities.set(clientId, next);
    snap.version += 1;
    client.setAvatar({ ...(client.getAvatar() || {}), ...next });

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
}
