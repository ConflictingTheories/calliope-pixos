/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Shared PixoSpritz WebSocket multiplayer protocol constants & helpers.
 * Single source of truth consumed by Cloudflare Edge (`ZoneRoomDO`),
 * self-hosted `pixospritz-server` (`zoneHandler`), and `core-js` (`NetworkManager`).
 */

import protocolSpec from '../constants/multiplayer-protocol.json' with { type: 'json' };

export const MULTIPLAYER_PROTOCOL_VERSION = protocolSpec.version;

export const CORE_ZONE_CLIENT_MESSAGES = Object.freeze([...protocolSpec.coreZoneClientMessages]);

export const LOBBY_SESSION_CLIENT_MESSAGES = Object.freeze([
  ...protocolSpec.lobbyAndSessionClientMessages,
]);

export const SERVER_EVENTS = Object.freeze([...protocolSpec.serverEvents]);

export const AVATAR_DELTA_FIELDS = Object.freeze([
  'x',
  'y',
  'z',
  'facing',
  'anim',
  'animFrame',
  'state',
]);

export const PORTAL_ID_REGEX = /^[a-zA-Z0-9_:-]{1,64}$/;
export const MAX_REGISTERED_PORTALS = 128;

const CORE_ZONE_SET = new Set(CORE_ZONE_CLIENT_MESSAGES);
const LOBBY_SESSION_SET = new Set(LOBBY_SESSION_CLIENT_MESSAGES);
const SERVER_EVENT_SET = new Set(SERVER_EVENTS);

/**
 * Checks whether a client message type is a canonical core zone message.
 * @param {string} type - Wire message type.
 * @returns {boolean}
 */
export function isCoreZoneClientMessage(type) {
  return typeof type === 'string' && CORE_ZONE_SET.has(type);
}

/**
 * Checks whether a client message type is a canonical lobby or session message.
 * @param {string} type - Wire message type.
 * @returns {boolean}
 */
export function isLobbyOrSessionClientMessage(type) {
  return typeof type === 'string' && LOBBY_SESSION_SET.has(type);
}

/**
 * Checks whether a server event type is part of the canonical wire protocol.
 * @param {string} type - Server event type.
 * @returns {boolean}
 */
export function isKnownServerEvent(type) {
  return typeof type === 'string' && SERVER_EVENT_SET.has(type);
}

/**
 * Builds a canonical server/client wire envelope with timestamp metadata.
 * @param {string} type - Canonical message type.
 * @param {Record<string, any>} [payload={}] - Message fields.
 * @returns {Record<string, any>}
 */
export function createProtocolEnvelope(type, payload = {}) {
  return {
    type,
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    timestamp: Date.now(),
    ...(payload && typeof payload === 'object' ? payload : {}),
  };
}

/**
 * Computes a minimal delta object between a previous and next avatar snapshot,
 * guaranteeing parity across Edge `ZoneRoomDO` and self-hosted `pixospritz-server`
 * across all canonical flat avatar fields (`x`, `y`, `z`, `facing`, `anim`, `animFrame`, `state`).
 * @param {Record<string, any>|null|undefined} prev - Previous avatar state.
 * @param {Record<string, any>|null|undefined} next - Next avatar state.
 * @returns {Record<string, any>} Delta object (empty object `{}` if unchanged).
 */
export function computeAvatarDelta(prev, next) {
  if (!next || typeof next !== 'object') return {};
  if (!prev || typeof prev !== 'object') return { ...next };
  const delta = {};
  for (const key of AVATAR_DELTA_FIELDS) {
    if (next[key] !== undefined && next[key] !== prev[key]) {
      delta[key] = next[key];
    }
  }
  return delta;
}

export default {
  MULTIPLAYER_PROTOCOL_VERSION,
  CORE_ZONE_CLIENT_MESSAGES,
  LOBBY_SESSION_CLIENT_MESSAGES,
  SERVER_EVENTS,
  AVATAR_DELTA_FIELDS,
  PORTAL_ID_REGEX,
  MAX_REGISTERED_PORTALS,
  isCoreZoneClientMessage,
  isLobbyOrSessionClientMessage,
  isKnownServerEvent,
  createProtocolEnvelope,
  computeAvatarDelta,
};
