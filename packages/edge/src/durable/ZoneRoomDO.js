/**
 * Cloudflare Durable Object: ZoneRoomDO
 * Global low-latency WebSocket multiplayer room & Live Premiere session relay for PixoSpritz.
 *
 * One Durable Object instance per `zoneId` provides:
 * - True Hibernatable WebSocket API (`state.acceptWebSocket` + `webSocketMessage`/`webSocketClose`)
 *   with transparent fallback for non-hibernating/mock sockets in tests
 * - Optional JWT authentication on upgrade (`Authorization: Bearer` or `?token=`) preventing
 *   identity spoofing and gating director-only Live Premiere cues
 * - Authoritative 30Hz rate-limited avatar updates with speed-hack rejection (`avatar-update-rejected` + `ackSeq`)
 * - Per-client rate limiting & 4 KB frame caps on chat, speech bubbles, actions, and custom events
 * - Compact `avatar-delta` broadcasts and automatic host failover
 */

import { verifyJwt } from '../lib/crypto.js';

const MAX_UPDATES_PER_SEC = 30;
const MAX_ACTIONS_PER_SEC = 20;
const MAX_CHAT_PER_WINDOW = 6;
const CHAT_WINDOW_MS = 5000;
const MAX_STEP_DISTANCE = 12;
const PORTAL_TELEPORT_COOLDOWN_MS = 1500;
const MAX_FRAME_BYTES = 4096;
const MAX_ROOM_PLAYERS = 64;
const MAX_SHARED_COLLECTIONS = 20;
const MAX_SHARED_ITEMS_PER_COLLECTION = 50;
const ROOM_CAPABILITIES = Object.freeze([
  'zone-sync',
  'avatar-delta',
  'chat',
  'speech-bubble',
  'session-cues',
  'session-roles',
  'turn-lockstep',
  'shared-data',
  'custom-events',
]);

export class ZoneRoomDO {
  /**
   * @param {any} state - DurableObjectState
   * @param {any} env
   */
  constructor(state, env) {
    this.state = state;
    this.env = env;
    /** @type {Map<string, { ws: WebSocket, avatar: object, role: string, userId: string|null, username: string|null, rateCount: number, rateWindowMs: number, actionCount: number, actionWindowMs: number, chatCount: number, chatWindowMs: number }>} */
    this.clients = new Map();
    /** @type {Map<WebSocket, string>} */
    this.socketToClientId = new Map();
    /** @type {string|null} */
    this.hostId = null;
    /** @type {number} */
    this.version = 0;
    /** @type {string} */
    this.zoneId = 'default';
    /** @type {{ lastCue: object|null, lastCommentary: object|null }} */
    this.roomMeta = { lastCue: null, lastCommentary: null };
    this._metaLoaded = false;
    /** @type {Map<string, Array<object>>} */
    this.sharedCollections = new Map();
    this._sharedLoaded = false;

    // Rehydrate hibernated WebSockets if the DO woke from hibernation
    if (typeof this.state?.getWebSockets === 'function') {
      for (const ws of this.state.getWebSockets()) {
        const meta =
          typeof ws.deserializeAttachment === 'function' ? ws.deserializeAttachment() : null;
        if (meta?.clientId) {
          if (meta.zoneId) this.zoneId = meta.zoneId;
          if (Number.isFinite(Number(meta.version))) {
            this.version = Math.max(this.version, Number(meta.version));
          }
          this._registerClientEntry(meta.clientId, ws, meta);
          if (meta.isHost) this.hostId = meta.clientId;
        }
      }
    }
  }

  /**
   * Handles HTTP room status probes and WebSocket upgrade requests.
   * @param {Request} request
   * @returns {Promise<Response>}
   */
  async fetch(request) {
    const url = new URL(request.url);
    const zoneParam = url.searchParams.get('zoneId');
    if (zoneParam) this.zoneId = zoneParam;

    if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const WsPair = globalThis.WebSocketPair;
      if (typeof WsPair === 'undefined') {
        return Response.json(
          { error: 'WebSocketPair unavailable outside Cloudflare Workers runtime.' },
          { status: 501 }
        );
      }

      // Verify optional/required JWT session token on upgrade
      const authHeader = request.headers.get('authorization') || '';
      const bearer = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : url.searchParams.get('token') || '';
      let identity = { userId: null, username: null, role: 'player' };
      if (bearer && this.env?.JWT_SECRET) {
        const verified = await verifyJwt(bearer, this.env.JWT_SECRET).catch(() => null);
        if (!verified?.valid || !verified.payload?.sub) {
          return Response.json({ error: 'Invalid or expired room token.' }, { status: 401 });
        }
        const claims = verified.payload;
        if (claims.jti && this.env?.DB) {
          const revoked = await this.env.DB.prepare(
            'SELECT jti FROM revoked_tokens WHERE jti = ? LIMIT 1'
          )
            .bind(claims.jti)
            .first()
            .catch(() => null);
          if (revoked) {
            return Response.json({ error: 'Room token has been revoked.' }, { status: 401 });
          }
        }
        identity = {
          userId: claims.sub || null,
          username: claims.username || claims.email || null,
          role: claims.role === 'director' || claims.role === 'admin' ? 'director' : 'player',
        };
      } else if (this.env?.REQUIRE_WS_AUTH === '1') {
        return Response.json({ error: 'Authentication required to join zone.' }, { status: 401 });
      }

      if (this.clients.size >= MAX_ROOM_PLAYERS) {
        return Response.json({ error: 'Zone room is at maximum capacity.' }, { status: 503 });
      }

      const pair = new WsPair();
      const [clientSock, serverSock] = Object.values(pair);
      const clientId = `c_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      this.attachSocket(clientId, serverSock, identity);
      return new Response(null, { status: 101, webSocket: clientSock });
    }

    if (url.pathname.endsWith('/status')) {
      await this._ensureRoomMetaLoaded();
      return Response.json({
        zoneId: this.zoneId,
        playerCount: this.clients.size,
        maxPlayers: MAX_ROOM_PLAYERS,
        hostId: this.hostId,
        version: this.version,
        sessionActive: Boolean(this.roomMeta.lastCue || this.roomMeta.lastCommentary),
        lastCue: this.roomMeta.lastCue,
      });
    }

    return Response.json({ error: 'Not found.' }, { status: 404 });
  }

  /**
   * Cloudflare Hibernatable WebSocket message handler.
   * @param {WebSocket} ws
   * @param {string|ArrayBuffer} message
   */
  webSocketMessage(ws, message) {
    const clientId = this.socketToClientId.get(ws);
    if (!clientId) return;
    const raw =
      typeof message === 'string' ? message : new TextDecoder().decode(new Uint8Array(message));
    this.handleClientMessage(clientId, raw);
  }

  /**
   * Cloudflare Hibernatable WebSocket close handler.
   * @param {WebSocket} ws
   */
  webSocketClose(ws) {
    const clientId = this.socketToClientId.get(ws);
    if (clientId) {
      this.socketToClientId.delete(ws);
      this.handleClientClose(clientId);
    }
  }

  /**
   * Cloudflare Hibernatable WebSocket error handler.
   * @param {WebSocket} ws
   */
  webSocketError(ws) {
    this.webSocketClose(ws);
  }

  /**
   * Attaches a server WebSocket (uses Cloudflare Hibernation API when available,
   * falling back cleanly to standard `ws.accept()` for unit tests/mocks).
   * @param {string} clientId
   * @param {any} ws
   * @param {{ userId?: string|null, username?: string|null, role?: string }} [identity]
   */
  attachSocket(clientId, ws, identity = {}) {
    const useHibernation = typeof this.state?.acceptWebSocket === 'function';
    if (useHibernation) {
      this.state.acceptWebSocket(ws, [clientId]);
    } else if (typeof ws.accept === 'function') {
      ws.accept();
    }

    const entry = this._registerClientEntry(clientId, ws, identity);
    this._persistAttachment(clientId);

    this._send(ws, 'connected', {
      clientId,
      zoneId: this.zoneId,
      hostId: this.hostId,
      role: entry.role,
      capabilities: ROOM_CAPABILITIES,
    });

    if (!useHibernation && typeof ws.addEventListener === 'function') {
      ws.addEventListener('message', evt => {
        this.handleClientMessage(clientId, evt.data);
      });
      ws.addEventListener('close', () => {
        this.socketToClientId.delete(ws);
        this.handleClientClose(clientId);
      });
    }
  }

  /**
   * @private
   */
  _registerClientEntry(clientId, ws, meta = {}) {
    const now = Date.now();
    const entry = {
      ws,
      avatar: meta.avatar || {
        id: `avatar-${clientId}`,
        x: 0,
        y: 0,
        z: 0,
        facing: 'S',
        animFrame: 0,
      },
      role: meta.role || 'player',
      userId: meta.userId || null,
      username: meta.username || null,
      rateCount: 0,
      rateWindowMs: now,
      actionCount: 0,
      actionWindowMs: now,
      chatCount: 0,
      chatWindowMs: now,
      lastPortalTeleportMs: 0,
    };
    this.clients.set(clientId, entry);
    this.socketToClientId.set(ws, clientId);
    if (!this.hostId) this.hostId = clientId;
    return entry;
  }

  /**
   * Persists avatar, host flag, zoneId, and room version on the WebSocket attachment
   * so Cloudflare Durable Object hibernation wakes restore exact live room state.
   * @private
   */
  _persistAttachment(clientId) {
    const entry = this.clients.get(clientId);
    if (!entry?.ws || typeof entry.ws.serializeAttachment !== 'function') return;
    try {
      entry.ws.serializeAttachment({
        clientId,
        zoneId: this.zoneId,
        userId: entry.userId,
        username: entry.username,
        role: entry.role,
        avatar: entry.avatar,
        isHost: this.hostId === clientId,
        version: this.version,
      });
    } catch {
      // Ignore attachment serialization errors on mock/closed sockets
    }
  }

  /**
   * Processes an incoming JSON message from a connected client.
   * @param {string} clientId
   * @param {string} raw
   * @param {number} [nowMs]
   */
  handleClientMessage(clientId, raw, nowMs = Date.now()) {
    const client = this.clients.get(clientId);
    if (!client) return;
    if (typeof raw === 'string' && raw.length > MAX_FRAME_BYTES) {
      this._send(client.ws, 'error', { message: 'Frame exceeds maximum allowed size.' });
      return;
    }
    let msg;
    try {
      msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      this._send(client.ws, 'error', { message: 'Malformed JSON frame.' });
      return;
    }
    const type = msg?.type;
    const payload = msg?.payload || {};

    switch (type) {
      case 'join-zone': {
        if (payload.zoneId) this.zoneId = String(payload.zoneId).slice(0, 64);
        if (payload.avatar && typeof payload.avatar === 'object') {
          client.avatar = {
            ...client.avatar,
            x: Number(payload.avatar.x) || 0,
            y: Number(payload.avatar.y) || 0,
            z: Number(payload.avatar.z) || 0,
            facing: payload.avatar.facing ?? client.avatar.facing,
            animFrame: payload.avatar.animFrame ?? 0,
          };
        }
        this._persistAttachment(clientId);
        const players = [];
        for (const [id, c] of this.clients.entries()) {
          if (id !== clientId) players.push({ clientId: id, avatar: c.avatar });
        }
        this._send(client.ws, 'zone-joined', {
          zoneId: this.zoneId,
          hostId: this.hostId,
          players,
        });
        this._broadcast('player-joined', { client: { clientId, avatar: client.avatar } }, clientId);
        break;
      }

      case 'update-avatar': {
        if (nowMs - client.rateWindowMs >= 1000) {
          client.rateWindowMs = nowMs;
          client.rateCount = 0;
        }
        client.rateCount += 1;
        if (client.rateCount > MAX_UPDATES_PER_SEC) {
          this._send(client.ws, 'avatar-update-rejected', {
            reason: 'rate-limited',
            ackSeq: payload.seq,
            authoritative: client.avatar,
          });
          return;
        }
        const nextRaw = payload.avatar || payload;
        const nx = Number(nextRaw.x ?? client.avatar.x);
        const ny = Number(nextRaw.y ?? client.avatar.y);
        const nz = Number(nextRaw.z ?? client.avatar.z);
        if (![nx, ny, nz].every(Number.isFinite)) {
          this._send(client.ws, 'avatar-update-rejected', {
            reason: 'invalid-coords',
            ackSeq: payload.seq,
            authoritative: client.avatar,
          });
          return;
        }
        const stepDist = Math.hypot(
          nx - client.avatar.x,
          ny - client.avatar.y,
          nz - client.avatar.z
        );
        const isPrivilegedTeleport =
          Boolean(payload.teleport) && (client.role === 'director' || clientId === this.hostId);
        const isPortalTeleport =
          Boolean(payload.teleport) &&
          typeof payload.portalId === 'string' &&
          payload.portalId.trim().length > 0 &&
          nowMs - (client.lastPortalTeleportMs || 0) >= PORTAL_TELEPORT_COOLDOWN_MS;
        const allowTeleport = isPrivilegedTeleport || isPortalTeleport;
        if (!allowTeleport && stepDist > MAX_STEP_DISTANCE) {
          this._send(client.ws, 'avatar-update-rejected', {
            reason: 'speed-exceeded',
            ackSeq: payload.seq,
            authoritative: client.avatar,
          });
          return;
        }
        if (isPortalTeleport && stepDist > MAX_STEP_DISTANCE) {
          client.lastPortalTeleportMs = nowMs;
        }
        const delta = {};
        if (nx !== client.avatar.x) delta.x = nx;
        if (ny !== client.avatar.y) delta.y = ny;
        if (nz !== client.avatar.z) delta.z = nz;
        if (nextRaw.facing !== undefined && nextRaw.facing !== client.avatar.facing) {
          delta.facing = nextRaw.facing;
        }
        if (nextRaw.animFrame !== undefined && nextRaw.animFrame !== client.avatar.animFrame) {
          delta.animFrame = nextRaw.animFrame;
        }
        client.avatar = { ...client.avatar, ...delta };
        if (Object.keys(delta).length > 0) {
          this.version += 1;
          this._persistAttachment(clientId);
          this._broadcast('avatar-delta', { clientId, version: this.version, delta }, clientId);
        }
        break;
      }

      case 'zone-state-request': {
        const sprites = [];
        for (const [id, c] of this.clients.entries()) {
          sprites.push({
            clientId: id,
            id: c.avatar.id,
            x: c.avatar.x,
            y: c.avatar.y,
            z: c.avatar.z,
            avatar: c.avatar,
          });
        }
        this._send(client.ws, 'zone-state', {
          zoneId: this.zoneId,
          version: this.version,
          sprites,
        });
        break;
      }

      case 'chat-message': {
        if (!this._consumeChatBudget(client, nowMs)) {
          this._send(client.ws, 'error', { message: 'Chat rate limit exceeded.' });
          return;
        }
        const text = String(payload.text || '')
          .trim()
          .slice(0, 300);
        if (!text) break;
        const sender = String(client.username || payload.sender || clientId)
          .trim()
          .slice(0, 48);
        this._broadcast(
          'chat-message',
          {
            clientId,
            sender,
            text,
            channel: String(payload.channel || 'zone').slice(0, 32),
            style: String(payload.style || 'default').slice(0, 24),
            timestamp: nowMs,
          },
          clientId
        );
        break;
      }

      case 'speech-bubble': {
        if (!this._consumeChatBudget(client, nowMs)) {
          this._send(client.ws, 'error', { message: 'Speech bubble rate limit exceeded.' });
          return;
        }
        const text = String(payload.text || '')
          .trim()
          .slice(0, 300);
        if (!text) break;
        this._broadcast(
          'speech-bubble',
          {
            clientId,
            spriteId: String(payload.spriteId || client.avatar.id || 'avatar').slice(0, 64),
            text,
            duration: Math.max(250, Math.min(15000, Number(payload.duration) || 3200)),
            style: String(payload.style || 'default').slice(0, 24),
          },
          clientId
        );
        break;
      }

      case 'session-commentary':
      case 'session-cue': {
        if (client.role !== 'director' && clientId !== this.hostId) {
          this._send(client.ws, 'error', {
            message: 'Only the room host or a director can emit session cues.',
          });
          return;
        }
        if (!this._consumeActionBudget(client, nowMs)) {
          this._send(client.ws, 'error', { message: 'Action rate limit exceeded.' });
          return;
        }
        if (type === 'session-cue') {
          this.roomMeta.lastCue = { ...payload, clientId, timestamp: nowMs };
        } else {
          this.roomMeta.lastCommentary = { ...payload, clientId, timestamp: nowMs };
        }
        this._persistRoomMeta();
        this._broadcast(type, { ...payload, clientId }, null);
        break;
      }

      case 'session-role': {
        if (client.role !== 'director' && clientId !== this.hostId) {
          this._send(client.ws, 'error', {
            message: 'Only the room host or a director can change participant roles.',
          });
          return;
        }
        const targetClientId = String(payload.targetClientId || '');
        const nextRole = payload.role;
        const target = this.clients.get(targetClientId);
        if (!target || (nextRole !== 'player' && nextRole !== 'spectator')) {
          this._send(client.ws, 'error', { message: 'Invalid target client or role.' });
          return;
        }
        target.role = nextRole;
        this._persistAttachment(targetClientId);
        this._broadcast(
          'session-role-changed',
          { zoneId: this.zoneId, clientId: targetClientId, role: nextRole },
          null
        );
        break;
      }

      case 'turn-command-batch':
      case 'turn-commit': {
        if (!this._consumeActionBudget(client, nowMs)) {
          this._send(client.ws, 'error', { message: 'Action rate limit exceeded.' });
          return;
        }
        this._broadcast(type, { ...payload, clientId, timestamp: nowMs }, clientId);
        break;
      }

      case 'shared-data-upload': {
        if (!this._consumeActionBudget(client, nowMs)) {
          this._send(client.ws, 'error', { message: 'Action rate limit exceeded.' });
          return;
        }
        const collection = this._sanitizeCollectionKey(payload.collection);
        if (
          !this.sharedCollections.has(collection) &&
          this.sharedCollections.size >= MAX_SHARED_COLLECTIONS
        ) {
          this._send(client.ws, 'error', {
            message: 'Maximum shared collections reached for this room.',
          });
          return;
        }
        const list = this.sharedCollections.get(collection) || [];
        const entry = {
          id: String(payload.id || `${collection}_${nowMs}`).slice(0, 80),
          collection,
          clientId,
          data: payload.data && typeof payload.data === 'object' ? payload.data : {},
          uploadedAt: Number(payload.uploadedAt) || nowMs,
        };
        const existingIdx = list.findIndex(item => item.id === entry.id);
        if (existingIdx >= 0) {
          list[existingIdx] = entry;
        } else {
          list.push(entry);
        }
        this.sharedCollections.set(collection, list.slice(-MAX_SHARED_ITEMS_PER_COLLECTION));
        this._persistSharedCollections();
        this._broadcast('shared-data-upload', entry, clientId);
        break;
      }

      case 'shared-data-list': {
        const collection = this._sanitizeCollectionKey(payload.collection);
        const limit = Math.max(
          1,
          Math.min(MAX_SHARED_ITEMS_PER_COLLECTION, Number(payload.limit) || 20)
        );
        if (this._sharedLoaded || typeof this.state?.storage?.get !== 'function') {
          const items = (this.sharedCollections.get(collection) || []).slice(-limit);
          this._send(client.ws, 'shared-data-list', { collection, items });
        } else {
          this._ensureSharedLoaded().then(() => {
            const items = (this.sharedCollections.get(collection) || []).slice(-limit);
            this._send(client.ws, 'shared-data-list', { collection, items });
          });
        }
        break;
      }

      case 'session-vote':
      case 'action':
      case 'custom-event': {
        if (!this._consumeActionBudget(client, nowMs)) {
          this._send(client.ws, 'error', { message: 'Action rate limit exceeded.' });
          return;
        }
        this._broadcast(type, { ...payload, clientId }, type === 'action' ? clientId : null);
        break;
      }

      default:
        break;
    }
  }

  /**
   * Sanitizes a shared-data collection name.
   * @private
   */
  _sanitizeCollectionKey(collection) {
    return String(collection || 'default')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64);
  }

  /**
   * Loads persisted shared-data collections from Durable Object storage once per wake.
   * @private
   */
  async _ensureSharedLoaded() {
    if (this._sharedLoaded || typeof this.state?.storage?.get !== 'function') {
      this._sharedLoaded = true;
      return;
    }
    try {
      const saved = await this.state.storage.get('sharedCollections');
      if (saved && typeof saved === 'object') {
        for (const [k, v] of Object.entries(saved)) {
          if (Array.isArray(v)) {
            const key = this._sanitizeCollectionKey(k);
            const existing = this.sharedCollections.get(key) || [];
            const merged = [...v, ...existing].slice(-MAX_SHARED_ITEMS_PER_COLLECTION);
            this.sharedCollections.set(key, merged);
          }
        }
      }
    } catch {
      // Ignore storage read errors in mock environments
    }
    this._sharedLoaded = true;
  }

  /**
   * Persists shared-data collections to Durable Object storage so they survive hibernation.
   * @private
   */
  _persistSharedCollections() {
    if (typeof this.state?.storage?.put !== 'function') return;
    const plain = {};
    for (const [k, v] of this.sharedCollections.entries()) {
      plain[k] = v;
    }
    Promise.resolve(this.state.storage.put('sharedCollections', plain)).catch(() => {});
  }

  /**
   * Loads persisted room-level premiere metadata from Durable Object storage once per wake.
   * @private
   */
  async _ensureRoomMetaLoaded() {
    if (this._metaLoaded || typeof this.state?.storage?.get !== 'function') {
      this._metaLoaded = true;
      return;
    }
    try {
      const saved = await this.state.storage.get('roomMeta');
      if (saved && typeof saved === 'object') {
        this.roomMeta = {
          lastCue: saved.lastCue || null,
          lastCommentary: saved.lastCommentary || null,
        };
      }
    } catch {
      // Ignore storage read errors in mock environments
    }
    this._metaLoaded = true;
  }

  /**
   * Persists room-level premiere cues to Durable Object storage so they survive hibernation.
   * @private
   */
  _persistRoomMeta() {
    if (typeof this.state?.storage?.put !== 'function') return;
    Promise.resolve(this.state.storage.put('roomMeta', this.roomMeta)).catch(() => {});
  }

  /**
   * @private
   */
  _consumeChatBudget(client, nowMs) {
    if (nowMs - client.chatWindowMs >= CHAT_WINDOW_MS) {
      client.chatWindowMs = nowMs;
      client.chatCount = 0;
    }
    client.chatCount += 1;
    return client.chatCount <= MAX_CHAT_PER_WINDOW;
  }

  /**
   * @private
   */
  _consumeActionBudget(client, nowMs) {
    if (nowMs - client.actionWindowMs >= 1000) {
      client.actionWindowMs = nowMs;
      client.actionCount = 0;
    }
    client.actionCount += 1;
    return client.actionCount <= MAX_ACTIONS_PER_SEC;
  }

  /**
   * Handles client disconnect and promotes a new zone host if needed.
   * @param {string} clientId
   */
  handleClientClose(clientId) {
    const existing = this.clients.get(clientId);
    if (!existing) return;
    this.socketToClientId.delete(existing.ws);
    this.clients.delete(clientId);
    if (this.hostId === clientId) {
      this.hostId = this.clients.size > 0 ? this.clients.keys().next().value : null;
      if (this.hostId) this._persistAttachment(this.hostId);
    }
    this._broadcast('player-disconnected', { clientId, hostId: this.hostId, mayReconnect: true });
  }

  _send(ws, type, payload) {
    try {
      ws.send(JSON.stringify({ type, payload }));
    } catch {
      // ignore closed socket
    }
  }

  _broadcast(type, payload, excludeClientId = null) {
    const wire = JSON.stringify({ type, payload });
    for (const [id, c] of this.clients.entries()) {
      if (id === excludeClientId) continue;
      try {
        c.ws.send(wire);
      } catch {
        // ignore closed socket
      }
    }
  }
}

export default ZoneRoomDO;
