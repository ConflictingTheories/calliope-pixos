import http from 'node:http';
import { WebSocketServer } from 'ws';
import ClientManager from './clientManager.js';
import ZoneHandler from './zoneHandler.js';
import SessionHandler from './sessionHandler.js';
import SharedDataStore from './sharedStore.js';
import { RateLimiter, MessageValidator, ConnectionTracker } from '../utils/security.js';
import { StateStore } from '../utils/stateStore.js';
import { Authenticator } from '../auth/index.js';
import { EcosystemStore } from '../ecosystem/ecosystemStore.js';
import { createEcosystemRouter } from '../ecosystem/ecosystemRouter.js';

/**
 * PixoSpritz WebSocket API Server
 *
 * Handles multiplayer connections, zone management, and action broadcasting.
 * Includes security features: rate limiting, input validation, connection tracking.
 */
export default class API {
  /**
   * @param {{ port?: any, ecosystemStorePath?: string, mode?: 'all'|'http'|'ws' }} [options] - Options.
   */
  constructor(options = {}) {
    const port = options.port ?? process.env.PORT ?? 8080;
    this.port = port;
    this.mode = options.mode || process.env.PIXOS_SERVER_MODE || 'all';
    const enableHttp = this.mode !== 'ws';
    const enableWs = this.mode !== 'http';

    // Security: JWT Authentication (optional in dev, required in production)
    this.authenticator = new Authenticator({
      required: process.env.NODE_ENV === 'production',
      tokenExpiry: parseInt(process.env.JWT_EXPIRY) || 3600,
    });

    if (enableHttp) {
      this.ecosystemStore = new EcosystemStore({
        filePath: options.ecosystemStorePath || process.env.PIXOS_ECOSYSTEM_STORE_PATH || null,
      });
      this.httpHandler = createEcosystemRouter({
        store: this.ecosystemStore,
        authenticator: this.authenticator,
        getRuntimeMetrics: () => this.getRuntimeMetrics(),
      });
    } else {
      // Relay-only mode: lightweight /api/health endpoint without ecosystem SQLite/commerce overhead
      this.ecosystemStore = null;
      this.httpHandler = (req, res) => {
        if (req.url === '/api/health') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ ok: true, mode: 'ws-relay', ...this.getRuntimeMetrics() }));
          return;
        }
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Relay node serves WebSocket multiplayer only.' }));
      };
    }
    this.httpServer = http.createServer(this.httpHandler);

    // Attach WebSocketServer unless running in HTTP-only mode
    this.wss = enableWs
      ? new WebSocketServer({ server: this.httpServer, maxPayload: 256 * 1024 })
      : null;
    this._listening = false;

    // Heartbeat: drop clients that stop answering pings (half-open sockets)
    this.heartbeat = this.wss
      ? setInterval(() => {
          for (const ws of this.wss.clients) {
            if (ws.isAlive === false) {
              ws.terminate();
              continue;
            }
            ws.isAlive = false;
            ws.ping();
          }
        }, 30000)
      : null;
    this.clientManager = new ClientManager();
    this.stateStore = new StateStore();
    this.zoneHandler = new ZoneHandler(this.clientManager, { stateStore: this.stateStore });
    this.sessionHandler = new SessionHandler(this.clientManager, this.zoneHandler);
    this.sharedStore = new SharedDataStore({
      filePath: process.env.PIXOS_SHARED_STORE_PATH || null,
    });
    this.actionQueue = [];

    // Security: Rate limiting (60 messages per second per client)
    this.rateLimiter = new RateLimiter(60, 1000);

    // Security: Message validation
    this.messageValidator = new MessageValidator();

    // Security: Connection tracking (max 5 connections per IP)
    this.connectionTracker = new ConnectionTracker(5);

    console.info(`[API] WebSocket + Ecosystem HTTP server initialized on port ${port}`);
  }

  /**
   * Setup Connection Listener for API and bind the HTTP/WebSocket port.
   */
  listen() {
    if (this._listening) return;
    this._listening = true;
    const trustProxy = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';
    if (!this.wss) {
      if (!this.httpServer.listening) {
        this.httpServer.listen(this.port);
      }
      return;
    }
    this.wss.on('connection', (ws, req) => {
      const forwardedIp = trustProxy
        ? req.headers?.['x-forwarded-for']?.split(',')[0]?.trim()
        : null;
      const ip = forwardedIp || req.socket.remoteAddress || 'unknown';

      // Security: Validate WebSocket Origin header when ALLOWED_ORIGINS is configured
      const origin = req.headers?.origin;
      const allowedOriginsEnv = process.env.ALLOWED_ORIGINS || '';
      if (origin && allowedOriginsEnv) {
        const allowed = allowedOriginsEnv
          .split(',')
          .map(s => s.trim())
          .filter(Boolean);
        if (allowed.length > 0 && !allowed.includes(origin)) {
          console.warn(`[API] WebSocket origin rejected from ${ip}: ${origin}`);
          ws.close(4003, 'Origin not allowed');
          return;
        }
      }

      // Security: JWT Authentication
      const authResult = this.authenticator.authenticate(req);
      if (!authResult.authenticated || !authResult.userId) {
        console.warn(`[API] Authentication failed from ${ip}: ${authResult.error || 'No userId'}`);
        ws.close(4001, authResult.error || 'Unauthorized');
        return;
      }

      const clientId = authResult.userId;

      // Close a stale duplicate socket for the same authenticated user
      const existing = this.clientManager.getClient(clientId);
      if (existing?.ws && existing.ws !== ws) {
        existing.ws.close(4000, 'Replaced by a new connection');
      }

      ws.isAlive = true;
      ws.on('pong', () => {
        ws.isAlive = true;
      });

      // Security: Check connection limit per IP
      if (!this.connectionTracker.addConnection(clientId, ip)) {
        console.warn(`[API] Connection rejected from ${ip}: too many connections`);
        ws.close(4429, 'Too many connections from this IP');
        return;
      }

      // Store client with IP and auth info (ClientManager sends 'connected' or 'reconnected')
      const isReconnect = this.clientManager.hasDisconnectedSession(clientId);
      this.clientManager.setClient(clientId, {
        ws,
        ip,
        isGuest: authResult.isGuest || false,
        sessionId: authResult.sessionId,
        role: authResult.role || authResult.payload?.role || 'user',
      });
      if (isReconnect) {
        this.zoneHandler.handleReconnect(clientId);
      }
      this.stateStore
        .saveSession(clientId, {
          ip,
          isGuest: authResult.isGuest || false,
          sessionId: authResult.sessionId || null,
        })
        .catch(() => {});
      console.info(
        `[API] Client ${clientId} connected from ${ip} (${authResult.isGuest ? 'guest' : 'authenticated'})`
      );

      ws.on('message', message => this.onMessage(clientId, message));

      ws.on('close', () => {
        const client = this.clientManager.getClient(clientId);
        // Ignore close events from a replaced socket
        if (client && client.ws !== ws) return;
        if (client) {
          this.connectionTracker.removeConnection(clientId, client.ip || ip);
        }
        this.rateLimiter.remove(clientId);
        this.stateStore.deleteSession(clientId).catch(() => {});
        this.zoneHandler.handleDisconnect(clientId);
        this.sessionHandler.handleDisconnect(clientId);
        console.info(`[API] Client ${clientId} disconnected`);
      });

      ws.on('error', error => {
        console.error(`[API] WebSocket error for client ${clientId}:`, error.message);
      });
    });

    if (!this.httpServer.listening) {
      this.httpServer.listen(this.port);
    }
  }

  /**
   * Handle avatar updates
   * @param {string} clientId
   * @param {any} payload
   */
  handleUpdateAvatar(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client || !client.getZoneId()) return;

    const avatarPatch = payload?.avatar ?? payload ?? {};
    const result = this.zoneHandler.handleAvatarUpdate(clientId, avatarPatch);
    if (!result.accepted) {
      if (client.ws?.readyState === 1) {
        const authAvatar = client.getAvatar();
        client.ws.send(
          JSON.stringify({
            type: 'avatar-update-rejected',
            payload: {
              reason: result.reason,
              authoritative: authAvatar
                ? {
                    x: authAvatar.x ?? authAvatar.pos?.x ?? 0,
                    y: authAvatar.y ?? authAvatar.pos?.y ?? 0,
                    z: authAvatar.z ?? authAvatar.pos?.z ?? 0,
                    facing: authAvatar.facing ?? 0,
                  }
                : null,
            },
          })
        );
      }
      return;
    }
  }

  /**
   * Handle incoming WebSocket messages
   * @param {string} clientId
   * @param {any} message
   */
  onMessage(clientId, message) {
    // Security: Rate limiting
    const rateLimitResult = this.rateLimiter.check(clientId);
    if (!rateLimitResult.allowed) {
      const client = this.clientManager.getClient(clientId);
      if (client?.ws?.readyState === 1) {
        client.ws.send(
          JSON.stringify({
            type: 'error',
            payload: {
              code: 'RATE_LIMIT',
              message: 'Too many requests',
              retryAfter: rateLimitResult.retryAfter,
            },
          })
        );
      }
      return;
    }

    try {
      const data = JSON.parse(message);

      // Security: Validate message structure
      if (!data.type || typeof data.type !== 'string') {
        throw new Error('Invalid message: missing or invalid type');
      }

      // Security: Validate and sanitize payload
      {
        const validation = this.messageValidator.validate(data.type, data.payload ?? {});
        if (!validation.valid) {
          const client = this.clientManager.getClient(clientId);
          if (client?.ws?.readyState === 1) {
            client.ws.send(
              JSON.stringify({
                type: 'error',
                payload: {
                  code: 'VALIDATION_ERROR',
                  message: 'Invalid message payload',
                  errors: validation.errors,
                },
              })
            );
          }
          return;
        }

        // Sanitize payload
        data.payload = this.messageValidator.sanitize(data.payload ?? {});
      }

      switch (data.type) {
        // Zone Handler
        case 'load-zone':
          this.zoneHandler.handleLoadZone(clientId, data.payload);
          break;
        case 'join-zone':
          this.zoneHandler.handleJoinZone(clientId, data.payload);
          break;
        case 'zone-state':
          this.zoneHandler.handleZoneState(clientId, data.payload);
          break;
        case 'zone-state-request':
          this.zoneHandler.handleZoneStateRequest(clientId, data.payload);
          break;

        // Live Sessions
        case 'create-session':
          this.sessionHandler.handleCreateSession(clientId, data.payload);
          break;
        case 'join-session':
          this.sessionHandler.handleJoinSession(clientId, data.payload);
          break;
        case 'leave-session':
          this.sessionHandler.handleLeaveSession(clientId, data.payload);
          break;
        case 'end-session':
          this.sessionHandler.handleEndSession(clientId, data.payload);
          break;
        case 'session-commentary':
          this.sessionHandler.handleSessionCommentary(clientId, data.payload);
          break;
        case 'session-cue':
          this.sessionHandler.handleSessionCue(clientId, data.payload);
          break;
        case 'session-role':
          this.sessionHandler.handleSessionRole(clientId, data.payload);
          break;
        case 'list-sessions':
          this.sessionHandler.handleListSessions(clientId, data.payload);
          break;

        // Player Avatar Actions
        case 'update-avatar':
          this.handleUpdateAvatar(clientId, data.payload);
          break;
        case 'action':
          this.actionQueue.push({ clientId, action: data.payload });
          break;
        case 'shared-data-upload': {
          const serializedSize = JSON.stringify(data.payload || {}).length;
          if (serializedSize > 32 * 1024) {
            const client = this.clientManager.getClient(clientId);
            if (client?.ws?.readyState === 1) {
              client.ws.send(
                JSON.stringify({
                  type: 'error',
                  payload: { code: 'PAYLOAD_TOO_LARGE', message: 'Shared data exceeds 32KB limit' },
                })
              );
            }
            break;
          }
          const record = this.sharedStore.put(data.payload?.collection || 'default', {
            clientId,
            ...(data.payload || {}),
          });
          const client = this.clientManager.getClient(clientId);
          if (client && client.getZoneId()) {
            this.zoneHandler.broadcastToZone(
              client.getZoneId(),
              { type: 'shared-data-upload', payload: record },
              clientId
            );
          }
          break;
        }
        case 'shared-data-list': {
          const collection = data.payload?.collection || 'default';
          const items = this.sharedStore.list(collection, data.payload?.limit);
          const client = this.clientManager.getClient(clientId);
          if (client?.ws?.readyState === 1) {
            client.ws.send(
              JSON.stringify({ type: 'shared-data-list', payload: { collection, items } })
            );
          }
          break;
        }
        case 'chat-message':
        case 'speech-bubble':
        case 'turn-command-batch':
        case 'turn-commit':
        case 'session-vote':
        case 'custom-event': {
          const client = this.clientManager.getClient(clientId);
          if (client && client.getZoneId()) {
            this.zoneHandler.broadcastToZone(
              client.getZoneId(),
              {
                type: data.type,
                payload: { clientId, timestamp: Date.now(), ...(data.payload || {}) },
              },
              clientId
            );
          }
          break;
        }
        default:
          console.warn(`[API] Unknown message type from ${clientId}: ${data.type}`);
      }
    } catch (error) {
      console.error(`[API] Failed to process message from ${clientId}:`, error.message);
      const client = this.clientManager.getClient(clientId);
      if (client?.ws?.readyState === 1) {
        client.ws.send(
          JSON.stringify({
            type: 'error',
            payload: {
              code: 'PARSE_ERROR',
              message: 'Failed to parse message',
            },
          })
        );
      }
    }
  }

  /**
   * Processes the action queue, broadcasting actions to the appropriate zones.
   */
  processActionQueue() {
    if (!this.actionQueue?.length) return;
    const batch = this.actionQueue;
    this.actionQueue = [];
    for (let i = 0; i < batch.length; i++) {
      const { clientId, action } = batch[i];
      const client = this.clientManager.getClient(clientId);
      if (client && client.getZoneId()) {
        this.zoneHandler.broadcastToZone(client.getZoneId(), {
          type: 'action',
          payload: { clientId, ...action },
        });
      }
    }
  }

  /**
   * Lightweight runtime counters exposed by the /metrics endpoint.
   * @returns {{ websocketClients: number, connectedClients: number, zones: number, sessions: number }}
   */
  getRuntimeMetrics() {
    return {
      websocketClients: this.wss?.clients?.size ?? 0,
      connectedClients: this.clientManager?.clients?.size ?? 0,
      zones: this.zoneHandler?.zones?.size ?? 0,
      sessions: this.sessionHandler?.sessions?.size ?? 0,
    };
  }

  /**
   * Graceful shutdown: stop timers, drain WebSocket clients and in-flight HTTP
   * requests up to `drainTimeoutMs`, then close persistent stores.
   * @param {{ drainTimeoutMs?: number }} [options]
   * @returns {Promise<{ drained: boolean }>}
   */
  async shutdown({ drainTimeoutMs = 10_000 } = {}) {
    console.info('[API] Shutting down...');
    clearInterval(this.heartbeat);
    this.rateLimiter.destroy();
    this.authenticator.destroy();
    this.clientManager?.destroy?.();
    this.zoneHandler?.destroy?.();

    const wssClosed = new Promise(resolve => {
      try {
        this.wss.close(() => resolve());
      } catch {
        resolve();
      }
    });
    for (const ws of this.wss?.clients ?? []) {
      try {
        ws.close(1001, 'Server shutting down');
      } catch {
        ws.terminate?.();
      }
    }
    const httpClosed = new Promise(resolve => {
      if (!this.httpServer?.listening) return resolve();
      this.httpServer.close(() => resolve());
      this.httpServer.closeIdleConnections?.();
    });
    const stateStoreClosed = this.stateStore?.destroy?.().catch(() => {}) ?? Promise.resolve();

    let timer = null;
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => resolve('timeout'), drainTimeoutMs);
      timer.unref?.();
    });
    const outcome = await Promise.race([
      Promise.all([wssClosed, httpClosed, stateStoreClosed]).then(() => 'drained'),
      timeout,
    ]);
    clearTimeout(timer);

    if (outcome === 'timeout') {
      console.warn(`[API] Drain timed out after ${drainTimeoutMs}ms; forcing shutdown.`);
      for (const ws of this.wss?.clients ?? []) {
        ws.terminate?.();
      }
      this.httpServer?.closeAllConnections?.();
    }

    this.ecosystemStore?.close?.();
    return { drained: outcome !== 'timeout' };
  }

  /**
   * Generate a new authentication token for a user
   * @param {string} userId - User identifier
   * @param {object} claims - Additional claims
   * @returns {string} JWT token
   */
  generateToken(userId, claims = {}) {
    return this.authenticator.generateToken(userId, claims);
  }
}
