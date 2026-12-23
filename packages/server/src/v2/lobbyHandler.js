/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import crypto from 'node:crypto';

/**
 * Lobby lifecycle states.
 */
export const LobbyStatus = {
  OPEN: 'open',
  IN_GAME: 'in_game',
  CLOSED: 'closed',
};

const MAX_LOBBY_PLAYERS = 64;
const DEFAULT_MAX_PLAYERS = 8;

function generateJoinCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

/**
 * LobbyHandler — Networked game lobby & match orchestration for PixoSpritz Gateway Server.
 *
 * Manages pre-game and drop-in multiplayer lobbies (public or join-code private),
 * player readiness, host migration on disconnect, capacity limits, and match start
 * transitions into active game zones.
 */
export default class LobbyHandler {
  /**
   * @param {import('./clientManager.js').default} clientManager
   * @param {import('./zoneHandler.js').default} zoneHandler
   * @param {{ gameId?: string|null, region?: string }} [opts]
   */
  constructor(clientManager, zoneHandler, opts = {}) {
    /** @type {Map<string, object>} lobbyId -> lobby */
    this.lobbies = new Map();
    /** @type {Map<string, string>} joinCode -> lobbyId */
    this.joinCodes = new Map();
    /** @type {Map<string, string>} clientId -> lobbyId */
    this.clientLobbies = new Map();
    this.clientManager = clientManager;
    this.zoneHandler = zoneHandler;
    this.gameId = opts.gameId || process.env.PIXOS_GAME_ID || null;
    this.region = opts.region || process.env.PIXOS_GATEWAY_REGION || 'local';
  }

  /**
   * @returns {string}
   */
  generateLobbyId() {
    return `lob_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }

  /**
   * Allocates a lobby (used by both HTTP REST pre-allocation and WebSocket `create-lobby`).
   * @param {object} [params]
   * @param {string|null} [hostClientId=null]
   * @returns {object}
   */
  createLobby(params = {}, hostClientId = null) {
    const id = this.generateLobbyId();
    const name = String(params.name || params.title || 'Game Lobby')
      .trim()
      .slice(0, 80);
    const zoneId = String(params.zoneId || 'main')
      .trim()
      .slice(0, 128);
    const visibility = params.visibility === 'private' ? 'private' : 'public';
    const rawMax = Number(params.maxPlayers);
    const maxPlayers = Number.isFinite(rawMax)
      ? Math.max(2, Math.min(MAX_LOBBY_PLAYERS, Math.floor(rawMax)))
      : DEFAULT_MAX_PLAYERS;
    const joinCode =
      visibility === 'private'
        ? String(params.joinCode || generateJoinCode())
            .trim()
            .toUpperCase()
            .slice(0, 16)
        : null;
    const metadata =
      params.metadata && typeof params.metadata === 'object' && !Array.isArray(params.metadata)
        ? params.metadata
        : {};
    const gameId = params.gameId ? String(params.gameId).slice(0, 96) : this.gameId;

    const lobby = {
      id,
      name: name || 'Game Lobby',
      gameId,
      zoneId: zoneId || 'main',
      region: this.region,
      visibility,
      joinCode,
      maxPlayers,
      status: LobbyStatus.OPEN,
      hostId: hostClientId || null,
      createdAt: Date.now(),
      startedAt: null,
      metadata,
      /** @type {Map<string, { clientId: string, ready: boolean, joinedAt: number }>} */
      members: new Map(),
    };

    if (hostClientId) {
      lobby.members.set(hostClientId, {
        clientId: hostClientId,
        ready: false,
        joinedAt: Date.now(),
      });
      this.clientLobbies.set(hostClientId, id);
    }

    this.lobbies.set(id, lobby);
    if (joinCode) {
      this.joinCodes.set(joinCode, id);
    }
    return lobby;
  }

  /**
   * Serializes a lobby for public REST/WS responses (never exposes private join codes to non-members).
   * @param {object} lobby
   * @param {{ includeJoinCode?: boolean }} [opts]
   * @returns {object}
   */
  serializeLobby(lobby, { includeJoinCode = false } = {}) {
    return {
      lobbyId: lobby.id,
      name: lobby.name,
      gameId: lobby.gameId,
      zoneId: lobby.zoneId,
      region: lobby.region,
      visibility: lobby.visibility,
      ...(includeJoinCode && lobby.joinCode ? { joinCode: lobby.joinCode } : {}),
      status: lobby.status,
      hostId: lobby.hostId,
      playerCount: lobby.members.size,
      maxPlayers: lobby.maxPlayers,
      createdAt: lobby.createdAt,
      startedAt: lobby.startedAt,
      metadata: lobby.metadata,
      members: Array.from(lobby.members.values()).map(m => ({
        clientId: m.clientId,
        ready: m.ready,
        isHost: m.clientId === lobby.hostId,
      })),
    };
  }

  /**
   * Lists discoverable public lobbies (filtered by optional zoneId, status, or query).
   * @param {{ zoneId?: string, status?: string, q?: string, includePrivate?: boolean }} [filters]
   * @returns {Array<object>}
   */
  listLobbies(filters = {}) {
    const out = [];
    const q = filters.q ? String(filters.q).trim().toLowerCase() : '';
    for (const lobby of this.lobbies.values()) {
      if (lobby.status === LobbyStatus.CLOSED) continue;
      if (!filters.includePrivate && lobby.visibility === 'private') continue;
      if (filters.zoneId && lobby.zoneId !== filters.zoneId) continue;
      if (filters.status && lobby.status !== filters.status) continue;
      if (
        q &&
        !lobby.name.toLowerCase().includes(q) &&
        !lobby.zoneId.toLowerCase().includes(q) &&
        !(lobby.gameId || '').toLowerCase().includes(q)
      ) {
        continue;
      }
      out.push(this.serializeLobby(lobby));
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  /**
   * Finds a lobby by ID or private join code.
   * @param {string} idOrCode
   * @returns {object|null}
   */
  getLobby(idOrCode) {
    if (!idOrCode) return null;
    if (this.lobbies.has(idOrCode)) return this.lobbies.get(idOrCode);
    const mapped = this.joinCodes.get(String(idOrCode).trim().toUpperCase());
    return mapped ? this.lobbies.get(mapped) || null : null;
  }

  /**
   * Closes a lobby and notifies all members.
   * @param {string} lobbyId
   * @param {string} [reason='closed']
   * @returns {boolean}
   */
  closeLobby(lobbyId, reason = 'closed') {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return false;
    lobby.status = LobbyStatus.CLOSED;
    this.broadcastToLobby(lobbyId, {
      type: 'lobby-closed',
      payload: { lobbyId, reason },
    });
    for (const cid of lobby.members.keys()) {
      this.clientLobbies.delete(cid);
    }
    if (lobby.joinCode) {
      this.joinCodes.delete(lobby.joinCode);
    }
    this.lobbies.delete(lobbyId);
    return true;
  }

  /**
   * WS: `create-lobby`
   */
  handleCreateLobby(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client) return;
    this.handleLeaveLobby(clientId);
    const lobby = this.createLobby(payload || {}, clientId);
    client.sendMessage('lobby-created', this.serializeLobby(lobby, { includeJoinCode: true }));
    console.info(`[Lobby] ${clientId} created lobby ${lobby.id} (${lobby.visibility})`);
  }

  /**
   * WS: `join-lobby`
   */
  handleJoinLobby(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client) return;

    const lobby = this.getLobby(payload?.lobbyId || payload?.joinCode);
    if (!lobby || lobby.status === LobbyStatus.CLOSED) {
      client.sendMessage('error', { code: 'LOBBY_NOT_FOUND', message: 'Lobby not found.' });
      return;
    }
    if (
      lobby.visibility === 'private' &&
      !lobby.members.has(clientId) &&
      String(payload?.joinCode || '')
        .trim()
        .toUpperCase() !== lobby.joinCode
    ) {
      client.sendMessage('error', {
        code: 'INVALID_JOIN_CODE',
        message: 'Valid join code required for private lobby.',
      });
      return;
    }
    if (!lobby.members.has(clientId) && lobby.members.size >= lobby.maxPlayers) {
      client.sendMessage('error', { code: 'LOBBY_FULL', message: 'Lobby is at capacity.' });
      return;
    }

    const prevLobbyId = this.clientLobbies.get(clientId);
    if (prevLobbyId && prevLobbyId !== lobby.id) {
      this.handleLeaveLobby(clientId);
    }

    if (!lobby.members.has(clientId)) {
      lobby.members.set(clientId, { clientId, ready: false, joinedAt: Date.now() });
    }
    if (!lobby.hostId) {
      lobby.hostId = clientId;
    }
    this.clientLobbies.set(clientId, lobby.id);

    client.sendMessage('lobby-joined', this.serializeLobby(lobby, { includeJoinCode: true }));
    this.broadcastToLobby(
      lobby.id,
      {
        type: 'lobby-updated',
        payload: this.serializeLobby(lobby),
      },
      clientId
    );
  }

  /**
   * WS: `leave-lobby`
   */
  handleLeaveLobby(clientId) {
    const lobbyId = this.clientLobbies.get(clientId);
    if (!lobbyId) return;
    this.clientLobbies.delete(clientId);

    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return;
    lobby.members.delete(clientId);

    const client = this.clientManager.getClient(clientId);
    if (client && client.isReady()) {
      client.sendMessage('lobby-left', { lobbyId });
    }

    if (lobby.members.size === 0) {
      this.closeLobby(lobbyId, 'empty');
      return;
    }

    if (lobby.hostId === clientId) {
      lobby.hostId = lobby.members.keys().next().value || null;
    }
    this.broadcastToLobby(lobbyId, {
      type: 'lobby-updated',
      payload: this.serializeLobby(lobby),
    });
  }

  /**
   * WS: `lobby-ready`
   */
  handleLobbyReady(clientId, payload) {
    const lobbyId = this.clientLobbies.get(clientId);
    if (!lobbyId) return;
    const lobby = this.lobbies.get(lobbyId);
    const member = lobby?.members.get(clientId);
    if (!lobby || !member) return;

    member.ready = Boolean(payload?.ready);
    this.broadcastToLobby(lobbyId, {
      type: 'lobby-updated',
      payload: this.serializeLobby(lobby),
    });
  }

  /**
   * WS: `lobby-start` (host transitions lobby into active game zone)
   */
  handleLobbyStart(clientId, payload) {
    const lobbyId = this.clientLobbies.get(clientId);
    if (!lobbyId) return;
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return;

    const client = this.clientManager.getClient(clientId);
    if (lobby.hostId !== clientId) {
      client?.sendMessage('error', {
        code: 'NOT_HOST',
        message: 'Only the lobby host can start the match.',
      });
      return;
    }

    if (payload?.zoneId && typeof payload.zoneId === 'string') {
      lobby.zoneId = payload.zoneId.trim().slice(0, 128) || lobby.zoneId;
    }
    lobby.status = LobbyStatus.IN_GAME;
    lobby.startedAt = Date.now();

    this.broadcastToLobby(lobbyId, {
      type: 'lobby-started',
      payload: {
        lobbyId: lobby.id,
        zoneId: lobby.zoneId,
        hostId: lobby.hostId,
        startedAt: lobby.startedAt,
      },
    });
  }

  /**
   * WS: `lobby-kick` (host removes a member)
   */
  handleLobbyKick(clientId, payload) {
    const lobbyId = this.clientLobbies.get(clientId);
    if (!lobbyId) return;
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby || lobby.hostId !== clientId) return;

    const targetId = payload?.targetClientId;
    if (!targetId || targetId === clientId || !lobby.members.has(targetId)) return;

    lobby.members.delete(targetId);
    this.clientLobbies.delete(targetId);

    const targetClient = this.clientManager.getClient(targetId);
    targetClient?.sendMessage('lobby-kicked', { lobbyId, reason: payload?.reason || 'host-kick' });

    this.broadcastToLobby(lobbyId, {
      type: 'lobby-updated',
      payload: this.serializeLobby(lobby),
    });
  }

  /**
   * WS: `list-lobbies`
   */
  handleListLobbies(clientId, payload) {
    const client = this.clientManager.getClient(clientId);
    if (!client) return;
    const lobbies = this.listLobbies({
      zoneId: payload?.zoneId,
      status: payload?.status,
      q: payload?.q,
    });
    client.sendMessage('lobby-list', { lobbies });
  }

  /**
   * Cleanup on client disconnect.
   * @param {string} clientId
   */
  handleDisconnect(clientId) {
    this.handleLeaveLobby(clientId);
  }

  /**
   * Broadcasts an envelope to all connected clients in a lobby.
   */
  broadcastToLobby(lobbyId, message, excludeClientId = null) {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return;
    for (const cid of lobby.members.keys()) {
      if (cid === excludeClientId) continue;
      const client = this.clientManager.getClient(cid);
      if (client && client.isReady()) {
        try {
          client.sendMessage(message.type, message.payload);
        } catch (err) {
          console.warn(`[Lobby] Failed to send to ${cid}:`, err);
        }
      }
    }
  }

  destroy() {
    this.lobbies.clear();
    this.joinCodes.clear();
    this.clientLobbies.clear();
  }
}
