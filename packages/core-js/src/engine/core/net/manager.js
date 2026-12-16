/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { ActionLoader } from '@Engine/utils/loaders/ActionLoader.js';
import { debug } from '@Engine/utils/debug-logger.js';

/**
 * NetworkManager - Handles WebSocket connections for multiplayer functionality.
 * Manages client-server communication, zone joining, player synchronization, and action broadcasting.
 */
export default class NetworkManager {
  /**
   * Creates an instance of NetworkManager.
   * @param {import('../index.js').default} engine - The main game engine instance.
   */
  constructor(engine) {
    /** @type {import('../index.js').default} */
    this.engine = engine;
    /** @type {WebSocket|null} */
    this.ws = null;
    /** @type {string|null} */
    this.clientId = null;
    /** @type {Map<string, object>} */
    this.players = new Map();
    /** @type {string} */
    this.authority = 'server'; // Default to server authority, can be overridden by manifest
    /** @type {string|null} */
    this.zoneId = null;
    this.setAuthorityFromManifest();
  }

  // Lazy import for action loader fallback
  static _ActionLoader = null;

  /**
   * Validates a WebSocket URL against an optional host allowlist.
   * Supports exact hostnames (e.g. "relay.pixospritz.org") and wildcard suffixes ("*.pixospritz.org").
   * @param {string} url
   * @param {string[]|null} [allowedHosts]
   * @returns {boolean}
   */
  isUrlAllowed(url, allowedHosts = null) {
    const list =
      allowedHosts ||
      this.allowedHosts ||
      this.engine?.spritz?.manifest?.network?.allowedHosts ||
      null;
    if (!Array.isArray(list) || list.length === 0) return true;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return false;
      const host = parsed.hostname.toLowerCase();
      return list.some(pattern => {
        const p = String(pattern || '')
          .trim()
          .toLowerCase();
        if (!p) return false;
        if (p.startsWith('*.')) {
          const suffix = p.slice(1);
          return host.endsWith(suffix) && host.length > suffix.length;
        }
        return host === p;
      });
    } catch {
      return false;
    }
  }

  /**
   * Establishes a WebSocket connection to the server.
   * @param {string} url - The WebSocket URL to connect to.
   * @param {object} [options]
   * @param {string[]} [options.allowedHosts] - Optional host allowlist.
   * @returns {Promise<void>} A promise that resolves when the connection is established.
   */
  async connect(url, options = {}) {
    if (!url || typeof url !== 'string') {
      debug('NetworkManager', 'No valid WebSocket URL provided, skipping connection.');
      return;
    }

    if (!this.isUrlAllowed(url, options?.allowedHosts || null)) {
      console.warn('[NetworkManager] Blocked WebSocket connection to disallowed host:', url);
      return;
    }

    if (this.ws) {
      this.disconnect();
    }

    try {
      this.ws = new WebSocket(url);
    } catch (e) {
      console.warn(
        '[NetworkManager] WebSocket creation failed (server may be offline):',
        e.message
      );
      return; // Gracefully fail - game can run offline
    }

    return new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      this.ws.onopen = () => {
        debug('NetworkManager', 'WebSocket connection established');
        this.engine?.eventSystem?.emit?.('net:connected', { url });
        if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pixos:net-connected', { detail: { url } }));
        }
        finish();
      };

      this.ws.onmessage = event => {
        this.handleMessage(event.data);
      };

      this.ws.onclose = () => {
        debug('NetworkManager', 'WebSocket connection closed');
        this.ws = null;
        this.players.clear();
        this.engine?.spritz?.world?.networkAvatarManager?.clear?.();
        this.engine?.eventSystem?.emit?.('net:disconnected', { url });
        if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pixos:net-disconnected', { detail: { url } }));
        }
        finish();
      };

      this.ws.onerror = error => {
        console.warn(
          '[NetworkManager] WebSocket error (server may be offline):',
          error.type || 'connection failed'
        );
        // Don't reject - resolve to allow game to continue offline
        this.ws = null;
        finish();
      };
    });
  }

  /**
   * Safely stringify an object for logging (avoids circular refs).
   * @param {any} obj
   * @returns {string}
   */
  safeStringify(obj) {
    try {
      return JSON.stringify(obj);
    } catch (e) {
      try {
        // Fallback: show a minimal shallow representation
        const out = {};
        Object.keys(obj || {}).forEach(k => {
          const v = obj[k];
          if (v && typeof v === 'object')
            out[k] = Array.isArray(v)
              ? `[Array(${v.length})]`
              : `{${v.constructor && v.constructor.name}}`;
          else out[k] = v;
        });
        return JSON.stringify(out);
      } catch (e2) {
        return String(obj);
      }
    }
  }

  /**
   * Disconnects the WebSocket connection.
   */
  /**
   * Returns true when the WebSocket is open and ready to send.
   * @returns {boolean}
   */
  isConnected() {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  /**
   * Closes the connection.
   */
  disconnect() {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // Ignore close errors on already-closed sockets
      }
      this.ws = null;
    }
    this.players.clear();
    this.engine?.spritz?.world?.networkAvatarManager?.clear?.();
    this._session = null;
  }

  /**
   * Sends a message to the server.
   * @param {string} type - The message type.
   * @param {object} payload - The message payload.
   */
  send(type, payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  /**
   * Handles incoming messages from the server.
   * @param {string} message - The raw message string.
   */
  handleMessage(message) {
    try {
      const data = JSON.parse(message);
      debug('NetworkManager', 'Received message from server:', data);

      switch (data.type) {
        case 'connected':
          this.clientId = data.clientId || data.payload;
          this.engine.store.set('clientId', this.clientId);
          debug('NetworkManager', `Connected to server with client ID: ${this.clientId}`);
          break;
        case 'reconnected': {
          const recPayload = data.payload || data;
          if (recPayload?.clientId) {
            this.clientId = recPayload.clientId;
            this.engine.store.set('clientId', this.clientId);
          }
          if (recPayload?.zoneId) {
            this.zoneId = recPayload.zoneId;
          }
          debug('NetworkManager', `Reconnected to server with client ID: ${this.clientId}`);
          break;
        }
        case 'zone-loaded':
          this.handleZoneLoaded(data.payload);
          break;
        case 'zone-change':
          this.handleZoneChange(data.payload);
          break;
        case 'zone-joined':
          this.handleZoneJoined(data.payload);
          break;
        case 'player-joined':
          this.handlePlayerJoined(data.payload);
          break;
        case 'player-left':
        case 'player-disconnected':
          this.handlePlayerLeft(data.payload);
          break;
        case 'player-reconnected':
          this.handlePlayerJoined({ client: data.payload });
          break;
        case 'players-update':
          this.handlePlayersUpdate(data.payload);
          break;
        case 'zone-state':
          this.handleZoneState(data.payload);
          break;
        case 'avatar-update':
          this.handleAvatarUpdate(data.payload);
          break;
        case 'avatar-delta':
          this.handleAvatarDelta(data.payload || data);
          break;
        case 'avatar-update-rejected':
          this.handleAvatarUpdateRejected(data.payload || data);
          break;
        case 'zone-state-request':
          this.handleZoneStateRequest(data.payload || data);
          break;
        case 'error':
          this.handleServerError(data.payload || data);
          break;
        case 'action':
          this.handleAction(data.payload);
          break;
        case 'session-created':
          this.handleSessionCreated(data.payload);
          break;
        case 'session-joined':
          this.handleSessionJoined(data.payload);
          break;
        case 'session-left':
          this.handleSessionLeft(data.payload);
          break;
        case 'session-ended':
          this.handleSessionEnded(data.payload);
          break;
        case 'session-list':
          this.handleSessionList(data.payload);
          break;
        case 'session-participant-joined':
          this.handleSessionParticipantJoined(data.payload);
          break;
        case 'session-participant-left':
          this.handleSessionParticipantLeft(data.payload);
          break;
        case 'session-commentary':
          this.handleSessionCommentary(data.payload);
          break;
        case 'session-cue':
          this.handleSessionCue(data.payload);
          break;
        case 'session-role-changed':
          this.handleSessionRoleChanged(data.payload);
          break;
        case 'turn-command-batch':
        case 'turn-commit':
          this.handleTurnCommit(data.payload || data);
          break;
        case 'session-vote':
          this.handleVote(data.payload || data);
          break;
        case 'shared-data-upload':
          this.handleSharedDataUpload(data.payload || data);
          break;
        case 'shared-data-list':
          this.handleSharedDataList(data.payload || data);
          break;
        case 'custom-event':
          this.handleCustomEvent(data.payload || data);
          break;
        default:
          debug('NetworkManager', `Unknown message type: ${data.type}`);
      }
    } catch (error) {
      // Avoid serializing circular structures in the incoming message; log a safe preview instead.
      const preview =
        typeof message === 'string'
          ? message.length > 1000
            ? message.slice(0, 1000) + '... (truncated)'
            : message
          : this.safeStringify(message);
      console.error('Failed to parse message from server. Parse error:', error);
      console.error('Raw message preview:', preview);
    }
  }

  /**
   * Loads a zone on the server.
   * @param {string} zoneId - The ID of the zone to load.
   * @param {object} zone - The zone object.
   */
  loadZone(zoneId, zone) {
    const zoneData = zone.getZoneData ? zone.getZoneData() : zone;
    // Try to remove circular references safely; fall back to a minimal payload if needed
    let cleanZoneData;
    try {
      cleanZoneData = JSON.parse(JSON.stringify(zoneData));
    } catch (e) {
      console.warn('Zone data contains circular refs, sending minimal zone info instead');
      cleanZoneData = { id: zoneId, name: zone && zone.name };
    }
    this.send('load-zone', { zoneId, zone: cleanZoneData });
  }

  /**
   * Joins a zone.
   * @param {string} zoneId - The ID of the zone to join.
   */
  joinZone(zoneId) {
    this.zoneId = zoneId;
    const avatar = this.engine?.spritz?.world?.getAvatar?.();
    const avatarData = avatar?.getAvatarData ? avatar.getAvatarData() : avatar || {};
    // Build a safe, plain avatar payload to avoid circular refs (DOM/React objects may be attached)
    const cleanAvatarData = {
      id: avatarData.id || avatar?.objId || avatar?.id || 'avatar',
      templateLoaded: !!avatarData.templateLoaded,
      animFrame: avatarData.animFrame || 0,
      facing: avatarData.facing || 0,
      fixed: !!avatarData.fixed,
      isSelected: !!avatarData.isSelected,
      x: avatar?.pos?.x ?? avatarData.pos?.x ?? 0,
      y: avatar?.pos?.y ?? avatarData.pos?.y ?? 0,
      z: avatar?.pos?.z ?? avatarData.pos?.z ?? 0,
      drawOffset: avatarData.drawOffset
        ? { x: avatarData.drawOffset.x, y: avatarData.drawOffset.y }
        : undefined,
      hotspotOffset: avatarData.hotspotOffset
        ? { x: avatarData.hotspotOffset.x, y: avatarData.hotspotOffset.y }
        : undefined,
      scale: avatarData.scale ? { x: avatarData.scale.x, y: avatarData.scale.y } : undefined,
    };
    this.send('join-zone', { zoneId, avatar: cleanAvatarData });
  }

  // ---------------------------------------------------------------------------
  // Live Sessions — creator-hosted multiplayer experiences
  // ---------------------------------------------------------------------------

  /**
   * Current live session state, or null.
   * @type {object|null}
   * @returns {null}
   */
  get session() {
    return this._session || null;
  }

  /**
   * Registers a callback for live session events.
   * Events: session-created, session-joined, session-left, session-ended,
   * session-list, session-participant-joined, session-participant-left,
   * session-commentary, session-cue, session-role-changed
   * @param {string} event - Event name.
   * @param {Function} cb - Callback(payload).
   */
  onSessionEvent(event, cb) {
    this._sessionListeners = this._sessionListeners || {};
    (this._sessionListeners[event] = this._sessionListeners[event] || []).push(cb);
  }

  /**
   * Emits session event.
   * @param {Event} event - Event.
   * @param {Object} payload - Payload.
   */
  emitSessionEvent(event, payload) {
    const listeners = (this._sessionListeners || {})[event] || [];
    for (const cb of listeners) {
      try {
        cb(payload);
      } catch (e) {
        console.warn('Session listener error:', e);
      }
    }
  }

  /**
   * Host creates a live session.
   * @param {{ zoneId: string, title: string, description: any }} options - Options object.
   */
  createSession({ zoneId, title, description }) {
    this.send('create-session', { zoneId, title, description });
  }

  /**
   * Join a session as player or spectator.
   * @param {string} sessionId - Session ID.
   * @param {string} [role] - Role.
   */
  joinSession(sessionId, role = 'player') {
    this.send('join-session', { sessionId, role });
  }

  /** Leave the current session. */
  leaveSession() {
    this.send('leave-session', {});
  }

  /** Host ends the session. */
  endSession() {
    this.send('end-session', {});
  }

  /**
   * Host broadcasts commentary text.
   * @param {string} text - Text.
   */
  sendSessionCommentary(text) {
    this.send('session-commentary', { text });
  }

  /**
   * Host triggers a world cue (live art).
   * @param {*} cue - Cue.
   */
  sendSessionCue(cue) {
    this.send('session-cue', { cue });
  }

  /**
   * Host changes a participant's role.
   * @param {string} targetClientId - Target client ID.
   * @param {*} role - Role.
   */
  setSessionRole(targetClientId, role) {
    this.send('session-role', { targetClientId, role });
  }

  /** List live sessions for discovery. */
  listSessions() {
    this.send('list-sessions', {});
  }

  /**
   * Handles session created.
   * @param {Object} payload - Payload.
   */
  handleSessionCreated(payload) {
    this._session = { ...payload, participants: [] };
    this.emitSessionEvent('session-created', payload);
  }

  /**
   * Handles session joined.
   * @param {Object} payload - Payload.
   */
  handleSessionJoined(payload) {
    this._session = { ...payload, participants: [] };
    this.emitSessionEvent('session-joined', payload);
  }

  /**
   * Handles session left.
   * @param {Object} payload - Payload.
   */
  handleSessionLeft(payload) {
    this._session = null;
    this.emitSessionEvent('session-left', payload);
  }

  /**
   * Handles session ended.
   * @param {Object} payload - Payload.
   */
  handleSessionEnded(payload) {
    this._session = null;
    this.emitSessionEvent('session-ended', payload);
  }

  /**
   * Handles session list.
   * @param {Object} payload - Payload.
   */
  handleSessionList(payload) {
    this.emitSessionEvent('session-list', payload);
  }

  /**
   * Handles session participant joined.
   * @param {Object} payload - Payload.
   */
  handleSessionParticipantJoined(payload) {
    this.emitSessionEvent('session-participant-joined', payload);
  }

  /**
   * Handles session participant left.
   * @param {Object} payload - Payload.
   */
  handleSessionParticipantLeft(payload) {
    this.emitSessionEvent('session-participant-left', payload);
  }

  /**
   * Handles session commentary.
   * @param {Object} payload - Payload.
   */
  handleSessionCommentary(payload) {
    this.emitSessionEvent('session-commentary', payload);
  }

  /**
   * Handles session cue.
   * @param {Object} payload - Payload.
   */
  handleSessionCue(payload) {
    this.emitSessionEvent('session-cue', payload);
  }

  /**
   * Handles session role changed.
   * @param {Object} payload - Payload.
   */
  handleSessionRoleChanged(payload) {
    this.emitSessionEvent('session-role-changed', payload);
  }

  /**
   * Sends an action to the server or handles locally based on authority.
   * @param {object} action - The action object.
   * @param {object} sprite - The sprite performing the action.
   */
  sendAction(action, sprite) {
    const actionType = String(
      action?.actionType ||
        action?.constructor?.actionType ||
        action?.type ||
        action?.constructor?.name ||
        'unknown'
    ).toLowerCase();
    if (this.authority === 'server') {
      const data = {
        action: actionType,
        params: action?.params,
        spriteId: sprite?.id,
      };
      this.send('action', data);
    } else {
      // Client authority: broadcast to peers via server while applying locally
      this.send('action', {
        action: actionType,
        params: action?.params,
        spriteId: sprite?.id,
      });
    }
  }

  /**
   * Updates the client's avatar position on the server, respecting manifest.network.tickRate.
   * @param {object} avatar - The avatar sprite.
   * @param {{ force?: boolean }} [options]
   */
  updateAvatarPosition(avatar, options = {}) {
    if (!avatar?.pos) return;
    if (!this.isConnected()) return;
    const rawRate = Number(this.engine?.spritz?.manifest?.network?.tickRate);
    if (!options.force && Number.isFinite(rawRate) && rawRate > 0) {
      const clampedHz = Math.max(1, Math.min(30, rawRate));
      const minIntervalMs = 1000 / clampedHz;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (this._lastAvatarSendAt != null && now - this._lastAvatarSendAt < minIntervalMs) {
        return;
      }
      this._lastAvatarSendAt = now;
    }
    this.send('update-avatar', {
      avatar: {
        id: avatar.id || 'avatar',
        x: Number(avatar.pos.x) || 0,
        y: Number(avatar.pos.y) || 0,
        z: Number(avatar.pos.z) || 0,
        facing: avatar.facing ?? 0,
        animFrame: avatar.animFrame ?? 0,
        zoneId: this.zoneId,
      },
    });
  }

  /**
   * Handles zone loaded message.
   * @param {object} payload - The payload containing zoneId.
   */
  handleZoneLoaded(payload) {
    debug('NetworkManager', `Loaded zone ${payload.zoneId}`);
    // Automatically join the zone after loading
    this.joinZone(payload.zoneId);
  }

  /**
   * Handles zone joined message.
   * @param {object} payload - The payload containing zoneId and players.
   */
  handleZoneJoined(payload) {
    debug('NetworkManager', `Joined zone ${payload?.zoneId} with players:`, payload?.players);
    const players = Array.isArray(payload?.players) ? payload.players : [];
    players.forEach(playerData => this.handlePlayerJoined({ client: playerData }));
    this.send('zone-state-request', { zoneId: payload?.zoneId });
  }

  /**
   * Gets zone sprites.
   * @param {string} zoneId - Zone ID.
   * @returns {Array<any>}
   */
  getZoneSprites(zoneId) {
    const world = this.engine.spritz.world;
    if (!world) return [];
    const zone = world.getZoneById(zoneId);
    if (!zone) return [];
    return zone.spriteList.map(sprite => ({
      id: sprite.id,
      objId: sprite.objId,
      x: sprite.pos.x,
      y: sprite.pos.y,
      z: sprite.pos.z,
      avatar: sprite.getAvatarData ? sprite.getAvatarData() : sprite,
    }));
  }

  /**
   * Handles zone change message.
   * @param {object} payload - The payload containing zoneId.
   */
  handleZoneChange(payload) {
    const nextZoneId = payload?.zoneId || null;
    debug('NetworkManager', `Change zone ${nextZoneId}`);
    if (nextZoneId) {
      this.zoneId = nextZoneId;
    }
    this.engine?.eventSystem?.emit?.('net:zone-change', payload || {});
  }

  /**
   * Handles incremental avatar delta updates from the server (CORE-05).
   * @param {object} payload
   */
  handleAvatarDelta(payload) {
    if (!payload) return;
    const clientId = payload.clientId;
    if (!clientId || clientId === this.clientId) return;
    const delta = payload.delta || payload.avatar || payload;
    const prev = this.players.get(clientId) || {};
    const merged = {
      ...prev,
      ...(delta.x !== undefined
        ? { x: delta.x }
        : delta.dx !== undefined
          ? { x: (prev.x || 0) + delta.dx }
          : {}),
      ...(delta.y !== undefined
        ? { y: delta.y }
        : delta.dy !== undefined
          ? { y: (prev.y || 0) + delta.dy }
          : {}),
      ...(delta.z !== undefined
        ? { z: delta.z }
        : delta.dz !== undefined
          ? { z: (prev.z || 0) + delta.dz }
          : {}),
      ...(delta.facing !== undefined ? { facing: delta.facing } : {}),
      ...(delta.animFrame !== undefined ? { animFrame: delta.animFrame } : {}),
    };
    this.handleAvatarUpdate({ clientId, avatar: merged });
  }

  /**
   * Reconciles local avatar position when the server rejects an authoritative update (CORE-05).
   * @param {object} payload
   */
  handleAvatarUpdateRejected(payload) {
    debug('NetworkManager', 'Avatar update rejected by server:', payload);
    const authPos = payload?.authoritative || payload?.position || payload?.avatar || payload;
    const world = this.engine?.spritz?.world;
    const avatar = world?.avatarManager?.avatar || world?.getAvatar?.();
    if (avatar?.pos && authPos) {
      if (typeof authPos.x === 'number') avatar.pos.x = authPos.x;
      if (typeof authPos.y === 'number') avatar.pos.y = authPos.y;
      if (typeof authPos.z === 'number') avatar.pos.z = authPos.z;
      if (authPos.facing !== undefined) avatar.facing = authPos.facing;
    }
    this.engine?.eventSystem?.emit?.('net:avatar-rejected', payload || {});
  }

  /**
   * Surfaces server-originated error frames to eventSystem and UI (CORE-05).
   * @param {object} payload
   */
  handleServerError(payload) {
    const message = payload?.message || payload?.error || 'Network server error';
    console.warn('[NetworkManager] Server error:', message, payload);
    this.engine?.eventSystem?.emit?.('net:error', payload || { message });
    this.engine?.uiManager?.showToast?.({
      title: 'Network Error',
      message: String(message),
      kind: 'error',
    });
  }

  /**
   * Responds to a server zone-state-request when operating as zone state provider (CORE-05).
   * @param {object} payload
   */
  handleZoneStateRequest(payload) {
    const zoneId = payload?.zoneId || this.zoneId;
    if (!zoneId) return;
    const sprites = this.getZoneSprites(zoneId);
    this.send('zone-state', { zoneId, sprites });
  }

  /**
   * Handles player joined message.
   * @param {object} payload - The payload containing client info.
   */
  handlePlayerJoined(payload) {
    if (payload.client.clientId === this.clientId) return;
    debug('NetworkManager', `Player ${payload.client.clientId} joined the zone`);
    // HUD / quick notification if available
    try {
      if (this.engine && this.engine.hud && typeof this.engine.hud.scrollText === 'function') {
        this.engine.hud.scrollText(`Player ${payload.client.clientId} joined`, true, {
          autoclose: true,
          duration: 3000,
        });
      }
    } catch (e) {
      /* ignore HUD errors */
    }

    const world = this.engine.spritz.world;
    if (world) {
      // Use world.addRemoteAvatar to create a remote avatar representation
      world.addRemoteAvatar(payload.client.clientId, payload.client.avatar);
      // store a lightweight player entry keyed by clientId
      this.players.set(
        payload.client.clientId,
        Object.assign({}, payload.client.avatar, { clientId: payload.client.clientId })
      );
    }
  }

  /**
   * Handles player left message.
   * @param {object} payload - The payload containing clientId.
   */
  handlePlayerLeft(payload) {
    debug('NetworkManager', `Player ${payload.clientId} left the zone`);
    try {
      if (this.engine && this.engine.hud && typeof this.engine.hud.scrollText === 'function') {
        this.engine.hud.scrollText(`Player ${payload.clientId} left`, true, {
          autoclose: true,
          duration: 3000,
        });
      }
    } catch (e) {
      /* ignore HUD errors */
    }
    const player = this.players.get(payload.clientId);
    if (player) {
      const world = this.engine.spritz?.world;
      if (world) {
        if (typeof world.removeRemoteAvatar === 'function') {
          world.removeRemoteAvatar(payload.clientId);
        } else if (typeof world.removeAvatar === 'function') {
          world.removeAvatar(player);
        }
      }
      this.players.delete(payload.clientId);
    }
  }

  /**
   * Handles players update message.
   * @param {object} payload - The payload containing updated players list.
   */
  handlePlayersUpdate(payload) {
    debug('NetworkManager', 'Players update:', payload.players);
    try {
      if (this.engine && this.engine.hud && typeof this.engine.hud.scrollText === 'function') {
        this.engine.hud.scrollText(
          `Players in zone: ${payload.players.map(p => p.clientId).join(', ')}`,
          true,
          { autoclose: true, duration: 3000 }
        );
      }
    } catch (e) {
      /* ignore HUD errors */
    }
    // Update local players map
    const existingPlayers = new Set(this.players.keys());
    const newPlayers = new Set(payload.players.map(p => p.clientId));

    // Remove players no longer in the zone
    for (const clientId of existingPlayers) {
      if (!newPlayers.has(clientId)) {
        // Remove remote avatar via world API
        const world = this.engine.spritz.world;
        if (world) world.removeRemoteAvatar(clientId);
        this.players.delete(clientId);
      }
    }

    // Add or update players
    payload.players.forEach(playerData => {
      if (playerData.clientId !== this.clientId) {
        const world = this.engine.spritz.world;
        if (world) {
          if (this.players.has(playerData.clientId)) {
            // Update remote avatar data
            world.updateRemoteAvatar(playerData.clientId, playerData.avatar);
            this.players.set(playerData.clientId, playerData.avatar);
          } else {
            world.addRemoteAvatar(playerData.clientId, playerData.avatar);
            this.players.set(playerData.clientId, playerData.avatar);
          }
        }
      }
    });
  }

  /**
   * Handles action message.
   * @param {object} payload - The payload containing action details.
   */
  handleAction(payload) {
    if (payload.clientId === this.clientId) return; // Skip own actions to prevent double application
    debug('NetworkManager', `Received action from ${payload.clientId}:`, payload);
    const player = this.engine.spritz.world.remoteAvatars.get(payload.clientId); // Only handle remote avatars
    if (!player) return;
    try {
      let Action = null;
      const world = this.engine.spritz && this.engine.spritz.world;
      if (world && typeof world.actionFactory === 'function') {
        Action = world.actionFactory(payload.action);
      }
      // Fallback: use ActionLoader to construct action if factory missing
      if (!Action) {
        if (!NetworkManager._ActionLoader) NetworkManager._ActionLoader = ActionLoader;
        const loader = new NetworkManager._ActionLoader(
          this.engine,
          payload.action,
          payload.params || {},
          player,
          () => {}
        );
        // loader.load returns an instance of Action (synchronously in our loader implementation)
        const instance = loader;
        // Some path: ActionLoader returns an Action instance via its load helper
        if (instance && instance.instances == null) {
          // unlikely shape; log and skip
          console.warn(
            'ActionLoader returned unexpected instance for action',
            payload.action,
            instance
          );
        }
        // ActionLoader already enqueued the action on the sprite via its callbacks;
      } else {
        const action = new Action(player, ...Object.values(payload.params || {}));
        player.addAction(action);
      }
    } catch (e) {
      console.warn('Failed to handle action payload', payload, e);
    }
  }

  /**
   * Handles zone state message to synchronize all sprites in the zone.
   * @param {object} payload - The payload containing zoneId and sprites.
   */
  handleZoneState(payload) {
    debug('NetworkManager', `Received zone state for ${payload.zoneId}:`, payload.sprites);
    const world = this.engine.spritz.world;
    if (!world) return;

    const zone = world.getZoneById(payload.zoneId);
    if (!zone) return;

    // Update or create sprites based on zone state
    payload.sprites.forEach(spriteData => {
      // Skip own avatar (identified by clientId)
      if (spriteData.clientId === this.clientId) return;

      try {
        // Prefer updating remote avatars by clientId to avoid id mismatch between clients and server
        if (
          spriteData.clientId &&
          world.remoteAvatars &&
          world.remoteAvatars.has(spriteData.clientId)
        ) {
          // Use existing remote avatar mapping
          world.updateRemoteAvatar(spriteData.clientId, {
            x: spriteData.x,
            y: spriteData.y,
            z: spriteData.z || 0,
            facing: (spriteData.avatar && spriteData.avatar.facing) || spriteData.facing,
            animFrame: (spriteData.avatar && spriteData.avatar.animFrame) || spriteData.animFrame,
            ...(spriteData.avatar || {}),
          });
        } else {
          // Fallback: try to match by sprite id in zone spriteDict
          let existingSprite = zone.spriteDict[spriteData.id];
          if (existingSprite) {
            existingSprite.pos.x = spriteData.x;
            existingSprite.pos.y = spriteData.y;
            existingSprite.pos.z = spriteData.z || 0;
            if (spriteData.avatar) {
              if (spriteData.avatar.facing != null)
                existingSprite.facing = spriteData.avatar.facing;
              if (spriteData.avatar.animFrame != null)
                existingSprite.animFrame = spriteData.avatar.animFrame;
            }
          } else {
            // Create remote avatar using world.addRemoteAvatar if possible, providing clientId-aware data
            const avatarPayload = {
              id: spriteData.id || `player-${spriteData.clientId}`,
              x: spriteData.x,
              y: spriteData.y,
              z: spriteData.z || 0,
              facing: (spriteData.avatar && spriteData.avatar.facing) || spriteData.facing,
              animFrame: (spriteData.avatar && spriteData.avatar.animFrame) || spriteData.animFrame,
              ...(spriteData.avatar || {}),
            };
            if (spriteData.clientId && typeof world.addRemoteAvatar === 'function') {
              world.addRemoteAvatar(spriteData.clientId, avatarPayload);
            } else if (typeof world.createAvatar === 'function') {
              world.createAvatar(avatarPayload);
            }
          }
        }
      } catch (e) {
        console.warn('Error handling zone state sprite update:', e);
      }
    });
  }

  /**
   * Sets the network authority from the manifest.
   */
  setAuthorityFromManifest() {
    if (
      this.engine &&
      this.engine.spritz &&
      this.engine.spritz.manifest &&
      this.engine.spritz.manifest.network
    ) {
      this.authority = this.engine.spritz.manifest.network.authority || 'server';
    }
  }

  /**
   * Handles avatar update message to synchronize avatar positions.
   * @param {object} payload - The payload containing clientId and avatar data.
   */
  handleAvatarUpdate(payload) {
    debug('NetworkManager', `Received avatar update for ${payload.clientId}:`, payload.avatar);
    // Update remote avatar via world helper
    const world = this.engine?.spritz?.world;
    if (world) {
      const updated =
        typeof world.updateRemoteAvatar === 'function'
          ? world.updateRemoteAvatar(payload.clientId, payload.avatar)
          : false;
      if (!updated && typeof world.addRemoteAvatar === 'function') {
        // If avatar didn't exist, create it
        world.addRemoteAvatar(payload.clientId, {
          id: payload.avatar?.id || `player-${payload.clientId}`,
          ...payload.avatar,
        });
      }
      this.players.set(payload.clientId, payload.avatar);
    }
  }

  /**
   * Sets the network authority.
   * @param {string} authority - 'server' or 'client'.
   */
  setAuthority(authority) {
    this.authority = authority;
  }

  /**
   * Sends a deterministic turn command batch for lockstep multiplayer replay.
   * @param {object} batch - { turn, playerId, seed, commands: Array<object> }
   * @returns {Record<string, any>}
   */
  sendTurnCommandBatch(batch) {
    const payload = {
      type: 'turn-command-batch',
      turn: batch?.turn ?? 1,
      playerId: batch?.playerId || this.clientId || 'local',
      seed: batch?.seed ?? Date.now(),
      commands: Array.isArray(batch?.commands) ? batch.commands : [],
      timestamp: Date.now(),
    };
    if (this.send) {
      this.send('turn-command-batch', payload);
    }
    return payload;
  }

  /**
   * Commits a turn batch for deterministic lockstep multiplayer sync.
   * @param {object} batch
   * @returns {Record<string, any>}
   */
  sendTurnCommit(batch) {
    const payload = {
      type: 'turn-commit',
      turn: batch?.turn ?? 1,
      playerId: batch?.playerId || this.clientId || 'local',
      seed: batch?.seed ?? Date.now(),
      commands: Array.isArray(batch?.commands) ? batch.commands : [],
      timestamp: Date.now(),
    };
    if (this.send) {
      this.send('turn-commit', payload);
    }
    return payload;
  }

  /**
   * Handles incoming turn commits from peers and dispatches them to engine/UI listeners.
   * @param {object} payload
   * @returns {*}
   */
  handleTurnCommit(payload) {
    this.lastTurnBatch = payload;
    this.engine?.eventSystem?.emit?.('net:turn-commit', payload);
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pixos:turn-commit', { detail: payload }));
    }
    return payload;
  }

  /**
   * Sends a session or zone vote for any game-defined ballot or poll.
   * @param {string} topicId - Game-defined ballot/poll identifier.
   * @param {string} choice - Voter choice (e.g., 'yes', 'no', or option ID).
   * @param {object} [meta] - Optional game-specific metadata.
   * @returns {Record<string, any>}
   */
  sendVote(topicId, choice, meta = {}) {
    const payload = {
      type: 'session-vote',
      topicId: String(topicId || ''),
      voterId: this.clientId || 'local',
      choice: String(choice ?? ''),
      meta: meta && typeof meta === 'object' ? meta : {},
      timestamp: Date.now(),
    };
    if (this.send) {
      this.send('session-vote', payload);
    }
    return payload;
  }

  /**
   * Handles incoming votes during multiplayer sessions.
   * @param {object} payload
   * @returns {*}
   */
  handleVote(payload) {
    this.engine?.eventSystem?.emit?.('net:vote', payload);
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pixos:vote', { detail: payload }));
    }
    return payload;
  }

  /**
   * Uploads a game-defined asynchronous payload (e.g., ghost data, custom squad, map seed)
   * to a named collection and caches it locally.
   * @param {string} collection - Game-defined collection key.
   * @param {object} record - Serializable payload object.
   * @returns {{ id: string, collection: string, data: Record<string, any>, uploadedAt: any }}
   */
  uploadSharedData(collection, record) {
    const safeCollection = String(collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    const entry = {
      id: record?.id || `${safeCollection}_${Date.now()}`,
      collection: safeCollection,
      data: record && typeof record === 'object' ? { ...record } : {},
      uploadedAt: Date.now(),
    };
    if (this.send) {
      this.send('shared-data-upload', entry);
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const key = this._getSharedStorageKey(safeCollection);
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        existing.push(entry);
        localStorage.setItem(key, JSON.stringify(existing.slice(-20)));
      }
    } catch (_) {
      /* ignore */
    }
    return entry;
  }

  /**
   * Gets shared storage key.
   * @param {*} safeCollection - Safe collection.
   * @returns {string}
   */
  _getSharedStorageKey(safeCollection) {
    const gameId = String(this.engine?.spritz?.manifest?.id || 'default').replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    return `pixos_shared_${gameId}_${safeCollection}`;
  }

  /**
   * Handles incoming shared-data broadcasts from peers.
   * @param {object} payload
   * @returns {*}
   */
  handleSharedDataUpload(payload) {
    this.engine?.eventSystem?.emit?.('net:shared-data-upload', payload);
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pixos:shared-data-upload', { detail: payload }));
    }
    return payload;
  }

  /**
   * Requests persisted shared data records for a collection from the server.
   * @param {string} [collection='default']
   * @param {number} [limit=20]
   */
  requestSharedData(collection = 'default', limit = 20) {
    const safeCollection = String(collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (this.send) {
      this.send('shared-data-list', { collection: safeCollection, limit });
    }
  }

  /**
   * Handles incoming persisted shared-data lists from the server and caches them locally.
   * @param {object} payload
   * @returns {Array<any>}
   */
  handleSharedDataList(payload) {
    const safeCollection = String(payload?.collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    const items = Array.isArray(payload?.items) ? payload.items : [];
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          this._getSharedStorageKey(safeCollection),
          JSON.stringify(items.slice(-20))
        );
      }
    } catch {
      // Ignore storage quota or private-mode errors
    }
    this.engine?.eventSystem?.emit?.('net:shared-data-list', { collection: safeCollection, items });
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('pixos:shared-data-list', { detail: { collection: safeCollection, items } })
      );
    }
    return items;
  }

  /**
   * Returns locally cached shared data records for a given game-defined collection.
   * @param {string} [collection='default']
   * @returns {Array<object>}
   */
  getSharedData(collection = 'default') {
    const safeCollection = String(collection || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    try {
      if (typeof localStorage !== 'undefined') {
        return JSON.parse(localStorage.getItem(this._getSharedStorageKey(safeCollection)) || '[]');
      }
    } catch (_) {
      /* ignore */
    }
    return [];
  }

  /**
   * Sends a game-defined custom event to peers in the current zone.
   * @param {string} eventType - Game-defined event name.
   * @param {object} [data={}] - Serializable payload.
   * @returns {{ eventType: string, senderId: string, data: Record<string, any>, timestamp: any }}
   */
  sendCustomEvent(eventType, data = {}) {
    const payload = {
      eventType: String(eventType || ''),
      senderId: this.clientId || 'local',
      data: data && typeof data === 'object' ? data : {},
      timestamp: Date.now(),
    };
    if (this.send) {
      this.send('custom-event', payload);
    }
    return payload;
  }

  /**
   * Handles incoming game-defined custom events from peers.
   * @param {object} payload
   * @returns {*}
   */
  handleCustomEvent(payload) {
    this.engine?.eventSystem?.emit?.('net:custom-event', payload);
    if (payload?.eventType) {
      this.engine?.eventSystem?.emit?.(`net:custom:${payload.eventType}`, payload);
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pixos:custom-event', { detail: payload }));
    }
    return payload;
  }
}
