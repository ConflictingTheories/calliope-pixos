/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Live session message dispatch and command helpers for NetworkManager.
 * Kept separate from NetworkManager to keep core WebSocket lifecycle compact.
 */

/**
 * Handles creation confirmation for a host live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Server session payload.
 */
export function handleSessionCreated(manager, payload) {
  manager._session = { ...payload, participants: [] };
  manager.emitSessionEvent('session-created', payload);
}

/**
 * Handles join confirmation for a live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Server session payload.
 */
export function handleSessionJoined(manager, payload) {
  manager._session = { ...payload, participants: [] };
  manager.emitSessionEvent('session-joined', payload);
}

/**
 * Handles leave confirmation for the active live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Server event payload.
 */
export function handleSessionLeft(manager, payload) {
  manager._session = null;
  manager.emitSessionEvent('session-left', payload);
}

/**
 * Handles termination of the active live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Server event payload.
 */
export function handleSessionEnded(manager, payload) {
  manager._session = null;
  manager.emitSessionEvent('session-ended', payload);
}

/**
 * Handles incoming session discovery list payload.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - List of discoverable sessions.
 */
export function handleSessionList(manager, payload) {
  manager.emitSessionEvent('session-list', payload);
}

/**
 * Handles notification that a participant joined the live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Participant payload.
 */
export function handleSessionParticipantJoined(manager, payload) {
  manager.emitSessionEvent('session-participant-joined', payload);
}

/**
 * Handles notification that a participant left the live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Participant payload.
 */
export function handleSessionParticipantLeft(manager, payload) {
  manager.emitSessionEvent('session-participant-left', payload);
}

/**
 * Handles broadcast host commentary text within a live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Commentary payload.
 */
export function handleSessionCommentary(manager, payload) {
  manager.emitSessionEvent('session-commentary', payload);
}

/**
 * Handles broadcast world cues within a live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Cue payload.
 */
export function handleSessionCue(manager, payload) {
  manager.emitSessionEvent('session-cue', payload);
}

/**
 * Handles participant role changes within a live session.
 * @param {import('./NetworkManager.js').default} manager - Active NetworkManager instance.
 * @param {object} payload - Role change payload.
 */
export function handleSessionRoleChanged(manager, payload) {
  manager.emitSessionEvent('session-role-changed', payload);
}
