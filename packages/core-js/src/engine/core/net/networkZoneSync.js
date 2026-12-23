/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { ActionLoader } from '@Engine/utils/loaders/ActionLoader.js';
import { debug, debugWarn } from '../../utils/debugLogger.js';
import { dispatchEngineEvent } from '../utils/eventTarget.js';

/**
 * Handles incremental avatar delta updates from the server.
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handleAvatarDelta(nm, payload) {
  if (!payload) return;
  const clientId = payload.clientId;
  if (!clientId || clientId === nm.clientId) return;
  const delta = payload.delta || payload.avatar || payload;
  const prev = nm.players.get(clientId) || {};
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
  nm.handleAvatarUpdate({ clientId, avatar: merged });
}

/**
 * Reconciles local avatar position when the server rejects an authoritative update.
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handleAvatarUpdateRejected(nm, payload) {
  debug('NetworkManager', 'Avatar update rejected by server:', payload);
  const authPos = payload?.authoritative || payload?.position || payload?.avatar || payload;
  const ackSeq = Number(payload?.ackSeq ?? payload?.seq);
  if (Number.isFinite(ackSeq)) {
    nm._pendingInputs = nm._pendingInputs.filter(inp => inp.seq > ackSeq);
  } else {
    nm._pendingInputs = [];
  }
  const world = nm.engine?.spritz?.world;
  const avatar = world?.avatarManager?.avatar || world?.getAvatar?.();
  if (avatar?.pos && authPos) {
    const tx = typeof authPos.x === 'number' ? authPos.x : avatar.pos.x;
    const ty = typeof authPos.y === 'number' ? authPos.y : avatar.pos.y;
    const tz = typeof authPos.z === 'number' ? authPos.z : avatar.pos.z;
    const errDist = Math.hypot(tx - avatar.pos.x, ty - avatar.pos.y, tz - avatar.pos.z);
    if (errDist > 0.01 && errDist <= 3.0 && payload?.smooth !== false && !payload?.hardSnap) {
      nm._reconcileBlend = {
        targetX: tx,
        targetY: ty,
        targetZ: tz,
        remainingMs: 120,
        durationMs: 120,
      };
    }
    avatar.pos.x = tx;
    avatar.pos.y = ty;
    avatar.pos.z = tz;
    if (authPos.facing !== undefined) avatar.facing = authPos.facing;
  }
  nm.engine?.eventSystem?.emit?.('net:avatar-rejected', payload || {});
}

/**
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handlePlayerJoined(nm, payload) {
  if (payload.client.clientId === nm.clientId) return;
  debug('NetworkManager', `Player ${payload.client.clientId} joined the zone`);
  try {
    if (nm.engine && nm.engine.hud && typeof nm.engine.hud.scrollText === 'function') {
      nm.engine.hud.scrollText(`Player ${payload.client.clientId} joined`, true, {
        autoclose: true,
        duration: 3000,
      });
    }
  } catch {
    /* ignore HUD errors */
  }

  const world = nm.engine.spritz.world;
  if (world) {
    world.addRemoteAvatar(payload.client.clientId, payload.client.avatar);
    nm.players.set(
      payload.client.clientId,
      Object.assign({}, payload.client.avatar, { clientId: payload.client.clientId })
    );
  }
}

/**
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handlePlayerLeft(nm, payload) {
  debug('NetworkManager', `Player ${payload.clientId} left the zone`);
  try {
    if (nm.engine && nm.engine.hud && typeof nm.engine.hud.scrollText === 'function') {
      nm.engine.hud.scrollText(`Player ${payload.clientId} left`, true, {
        autoclose: true,
        duration: 3000,
      });
    }
  } catch {
    /* ignore HUD errors */
  }
  const player = nm.players.get(payload.clientId);
  if (player) {
    const world = nm.engine.spritz?.world;
    if (world) {
      if (typeof world.removeRemoteAvatar === 'function') {
        world.removeRemoteAvatar(payload.clientId);
      } else if (typeof world.removeAvatar === 'function') {
        world.removeAvatar(player);
      }
    }
    nm.players.delete(payload.clientId);
  }
}

/**
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handlePlayersUpdate(nm, payload) {
  debug('NetworkManager', 'Players update:', payload.players);
  try {
    if (nm.engine && nm.engine.hud && typeof nm.engine.hud.scrollText === 'function') {
      nm.engine.hud.scrollText(
        `Players in zone: ${payload.players.map(p => p.clientId).join(', ')}`,
        true,
        { autoclose: true, duration: 3000 }
      );
    }
  } catch {
    /* ignore HUD errors */
  }
  const existingPlayers = new Set(nm.players.keys());
  const newPlayers = new Set(payload.players.map(p => p.clientId));

  for (const clientId of existingPlayers) {
    if (!newPlayers.has(clientId)) {
      const world = nm.engine.spritz.world;
      if (world) world.removeRemoteAvatar(clientId);
      nm.players.delete(clientId);
    }
  }

  payload.players.forEach(playerData => {
    if (playerData.clientId !== nm.clientId) {
      const world = nm.engine.spritz.world;
      if (world) {
        if (nm.players.has(playerData.clientId)) {
          world.updateRemoteAvatar(playerData.clientId, playerData.avatar);
          nm.players.set(playerData.clientId, playerData.avatar);
        } else {
          world.addRemoteAvatar(playerData.clientId, playerData.avatar);
          nm.players.set(playerData.clientId, playerData.avatar);
        }
      }
    }
  });
}

/**
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 * @param {Function} NetworkManagerClass
 */
export function handleAction(nm, payload, NetworkManagerClass) {
  if (payload.clientId === nm.clientId) return;
  debug('NetworkManager', `Received action from ${payload.clientId}:`, payload);
  const player = nm.engine.spritz.world.remoteAvatars.get(payload.clientId);
  if (!player) return;
  try {
    let Action = null;
    const world = nm.engine.spritz && nm.engine.spritz.world;
    if (world && typeof world.actionFactory === 'function') {
      Action = world.actionFactory(payload.action);
    }
    if (!Action) {
      if (!NetworkManagerClass._ActionLoader) NetworkManagerClass._ActionLoader = ActionLoader;
      const loader = NetworkManagerClass._ActionLoader.load(
        nm.engine,
        payload.action,
        payload.params || {},
        player,
        () => {}
      );
      Promise.resolve(loader)
        .then(instance => {
          if (instance && typeof player.addAction === 'function') {
            player.addAction(instance);
          }
        })
        .catch(err => {
          debugWarn('NetworkManager', 'ActionLoader failed for action', payload.action, err);
        });
    } else {
      const action = new Action(player, ...Object.values(payload.params || {}));
      player.addAction(action);
    }
  } catch (e) {
    debugWarn('NetworkManager', 'Failed to handle action payload', payload, e);
  }
}

/**
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handleZoneState(nm, payload) {
  debug('NetworkManager', `Received zone state for ${payload.zoneId}:`, payload.sprites);
  const world = nm.engine.spritz.world;
  if (!world) return;

  const zone = world.getZoneById(payload.zoneId);
  if (!zone) return;

  payload.sprites.forEach(spriteData => {
    if (spriteData.clientId === nm.clientId) return;

    try {
      if (
        spriteData.clientId &&
        world.remoteAvatars &&
        world.remoteAvatars.has(spriteData.clientId)
      ) {
        world.updateRemoteAvatar(spriteData.clientId, {
          x: spriteData.x,
          y: spriteData.y,
          z: spriteData.z || 0,
          facing: (spriteData.avatar && spriteData.avatar.facing) || spriteData.facing,
          animFrame: (spriteData.avatar && spriteData.avatar.animFrame) || spriteData.animFrame,
          ...(spriteData.avatar || {}),
        });
      } else {
        let existingSprite = zone.spriteDict[spriteData.id];
        if (existingSprite) {
          existingSprite.pos.x = spriteData.x;
          existingSprite.pos.y = spriteData.y;
          existingSprite.pos.z = spriteData.z || 0;
          if (spriteData.avatar) {
            if (spriteData.avatar.facing != null) existingSprite.facing = spriteData.avatar.facing;
            if (spriteData.avatar.animFrame != null)
              existingSprite.animFrame = spriteData.avatar.animFrame;
          }
        } else {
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
      debugWarn('NetworkManager', 'Error handling zone state sprite update:', e);
    }
  });
}

/**
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handleAvatarUpdate(nm, payload) {
  debug('NetworkManager', `Received avatar update for ${payload.clientId}:`, payload.avatar);
  const world = nm.engine?.spritz?.world;
  if (world) {
    const updated =
      typeof world.updateRemoteAvatar === 'function'
        ? world.updateRemoteAvatar(payload.clientId, payload.avatar)
        : false;
    if (!updated && typeof world.addRemoteAvatar === 'function') {
      world.addRemoteAvatar(payload.clientId, {
        id: payload.avatar?.id || `player-${payload.clientId}`,
        ...payload.avatar,
      });
    }
    nm.players.set(payload.clientId, payload.avatar);
  }
}

/**
 * Broadcasts a multiplayer chat room message to the active zone.
 * @param {import('./NetworkManager.js').default} nm
 * @param {string} text
 * @param {{ sender?: string, channel?: string, style?: string }} [options={}]
 */
export function sendChatMessage(nm, text, options = {}) {
  const clean = String(text ?? '')
    .trim()
    .slice(0, 300);
  if (!clean || !nm.isConnected()) return false;
  nm.send('chat-message', {
    text: clean,
    sender: options.sender ? String(options.sender).slice(0, 48) : undefined,
    channel: options.channel || 'zone',
    style: options.style || 'default',
    zoneId: nm.zoneId,
  });
  return true;
}

/**
 * Broadcasts an in-world floating speech bubble to peers in the active zone.
 * @param {import('./NetworkManager.js').default} nm
 * @param {string} spriteId
 * @param {string} text
 * @param {{ duration?: number, style?: string }} [options={}]
 */
export function sendSpeechBubble(nm, spriteId, text, options = {}) {
  const clean = String(text ?? '')
    .trim()
    .slice(0, 300);
  if (!clean || !nm.isConnected()) return false;
  nm.send('speech-bubble', {
    spriteId: String(spriteId || 'avatar').slice(0, 64),
    text: clean,
    duration: Math.max(250, Math.min(15000, Number(options.duration) || 3200)),
    style: options.style || 'default',
    zoneId: nm.zoneId,
  });
  return true;
}

/**
 * Handles an incoming multiplayer chat message.
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handleChatMessage(nm, payload) {
  if (!payload || !payload.text) return;
  if (payload.clientId && payload.clientId === nm.clientId) return;
  const world = nm.engine?.spritz?.world || nm.engine?.world;
  const entry = {
    id: payload.id || `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sender: String(payload.sender || payload.clientId || 'Player'),
    senderId: String(payload.clientId || payload.senderId || 'remote'),
    text: String(payload.text).slice(0, 300),
    channel: payload.channel || 'zone',
    style: payload.style || 'default',
    timestamp: Number(payload.timestamp) || Date.now(),
    remote: true,
  };
  if (world) {
    if (!Array.isArray(world._chatHistory)) world._chatHistory = [];
    world._chatHistory.push(entry);
    if (world._chatHistory.length > 100) world._chatHistory.shift();
    const remoteAvatar = world.remoteAvatars?.get?.(entry.senderId);
    if (remoteAvatar && typeof remoteAvatar.showBubble === 'function') {
      remoteAvatar.showBubble(entry.text, {
        duration: 4000,
        style: entry.style,
        speaker: entry.sender,
      });
    }
  }
  const evSys = nm.engine?.eventSystem;
  const cbMgr = nm.engine?._callbackManager;
  evSys?.emit?.('net:chat-message', entry);
  evSys?.emit?.('chat:message', entry);
  if (cbMgr && cbMgr !== evSys) cbMgr.emit?.('chat:message', entry);
  dispatchEngineEvent(nm.engine, 'pixos:chat-message', entry);
}

/**
 * Handles an incoming remote floating speech bubble.
 * @param {import('./NetworkManager.js').default} nm
 * @param {object} payload
 */
export function handleSpeechBubble(nm, payload) {
  if (!payload || !payload.text) return;
  if (payload.clientId && payload.clientId === nm.clientId) return;
  const world = nm.engine?.spritz?.world || nm.engine?.world;
  const remoteAvatar = payload.clientId ? world?.remoteAvatars?.get?.(payload.clientId) : null;
  const target =
    remoteAvatar ||
    world?.currentZone?.getSpriteById?.(payload.spriteId) ||
    world?.spriteDict?.[payload.spriteId] ||
    null;
  if (target && typeof target.showBubble === 'function') {
    target.showBubble(String(payload.text).slice(0, 300), {
      duration: Number(payload.duration) || 3200,
      style: payload.style || 'default',
    });
  }
  dispatchEngineEvent(nm.engine, 'pixos:speech-bubble', payload);
}
