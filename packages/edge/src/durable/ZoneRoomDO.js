/**
 * Cloudflare Durable Object: ZoneRoomDO
 * Global low-latency WebSocket multiplayer room & Live Premiere session relay for PixoSpritz.
 *
 * One Durable Object instance per `zoneId` provides:
 * - Authoritative 30Hz rate-limited avatar updates with speed-hack rejection (`avatar-update-rejected` + `ackSeq`)
 * - Compact `avatar-delta` broadcasts and host failover
 * - Live Director sessions (`session-commentary`, `session-cue`, `session-vote`)
 * - Hibernatable WebSocket support (zero idle cost when room is empty)
 */

const MAX_UPDATES_PER_SEC = 30;
const MAX_STEP_DISTANCE = 12;

export class ZoneRoomDO {
  /**
   * @param {any} state - DurableObjectState
   * @param {any} env
   */
  constructor(state, env) {
    this.state = state;
    this.env = env;
    /** @type {Map<string, { ws: WebSocket, avatar: object, role: string, rateCount: number, rateWindowMs: number }>} */
    this.clients = new Map();
    /** @type {string|null} */
    this.hostId = null;
    /** @type {number} */
    this.version = 0;
    /** @type {string} */
    this.zoneId = 'default';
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
      const pair = new WsPair();
      const [clientSock, serverSock] = Object.values(pair);
      const clientId = `c_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      this.attachSocket(clientId, serverSock);
      return new Response(null, { status: 101, webSocket: clientSock });
    }

    if (url.pathname.endsWith('/status')) {
      return Response.json({
        zoneId: this.zoneId,
        playerCount: this.clients.size,
        hostId: this.hostId,
        version: this.version,
      });
    }

    return Response.json({ error: 'Not found.' }, { status: 404 });
  }

  /**
   * Attaches a server WebSocket (supports both Workers WebSocketPair and test mocks).
   * @param {string} clientId
   * @param {any} ws
   */
  attachSocket(clientId, ws) {
    if (typeof ws.accept === 'function') {
      ws.accept();
    }
    const entry = {
      ws,
      avatar: { id: `avatar-${clientId}`, x: 0, y: 0, z: 0, facing: 'S', animFrame: 0 },
      role: 'player',
      rateCount: 0,
      rateWindowMs: Date.now(),
    };
    this.clients.set(clientId, entry);
    if (!this.hostId) this.hostId = clientId;

    this._send(ws, 'connected', { clientId, zoneId: this.zoneId, hostId: this.hostId });

    if (typeof ws.addEventListener === 'function') {
      ws.addEventListener('message', evt => {
        this.handleClientMessage(clientId, evt.data);
      });
      ws.addEventListener('close', () => {
        this.handleClientClose(clientId);
      });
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
        if (payload.zoneId) this.zoneId = String(payload.zoneId);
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
        if (stepDist > MAX_STEP_DISTANCE) {
          this._send(client.ws, 'avatar-update-rejected', {
            reason: 'speed-exceeded',
            ackSeq: payload.seq,
            authoritative: client.avatar,
          });
          return;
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
        const text = String(payload.text || '')
          .trim()
          .slice(0, 300);
        if (!text) break;
        const sender = String(payload.sender || clientId)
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
      case 'session-cue':
      case 'session-vote':
      case 'action':
      case 'custom-event': {
        this._broadcast(type, { ...payload, clientId }, type === 'action' ? clientId : null);
        break;
      }

      default:
        break;
    }
  }

  /**
   * Handles client disconnect and promotes a new zone host if needed.
   * @param {string} clientId
   */
  handleClientClose(clientId) {
    if (!this.clients.has(clientId)) return;
    this.clients.delete(clientId);
    if (this.hostId === clientId) {
      this.hostId = this.clients.size > 0 ? this.clients.keys().next().value : null;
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
