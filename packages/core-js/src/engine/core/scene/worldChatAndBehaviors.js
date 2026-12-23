/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { debug, debugWarn } from '../../utils/debugLogger.js';
import { dispatchEngineEvent } from '../utils/eventTarget.js';

export function openWorldChat(world, options = {}) {
  world._chatOpen = true;
  world.engine?.uiFocus?.push?.('chat-input');
  dispatchEngineEvent(world.engine, 'pixos:chat-toggle', {
    open: true,
    channel: options.channel || 'zone',
    placeholder: options.placeholder || 'Type a message, greeting, or command...',
  });
}

export function closeWorldChat(world) {
  world._chatOpen = false;
  world.engine?.uiFocus?.pop?.('chat-input');
  dispatchEngineEvent(world.engine, 'pixos:chat-toggle', { open: false });
}

export function sendWorldChatMessage(world, text, options = {}) {
  const clean = String(text ?? '')
    .trim()
    .slice(0, 300);
  if (!clean) return null;
  const avatar =
    world.avatarManager?.avatar ||
    world.getAvatar?.() ||
    world.currentZone?.getSpriteById?.('avatar') ||
    null;
  const senderId =
    options.senderId || world.engine?.networkManager?.clientId || avatar?.id || 'player';
  const sender =
    options.sender ||
    avatar?.name ||
    avatar?.displayName ||
    (senderId === 'player' ? 'You' : String(senderId));
  const entry = {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sender,
    senderId,
    text: clean,
    channel: options.channel || 'zone',
    style: options.style || 'default',
    timestamp: Date.now(),
  };
  if (!Array.isArray(world._chatHistory)) world._chatHistory = [];
  world._chatHistory.push(entry);
  if (world._chatHistory.length > 100) world._chatHistory.shift();

  if (options.showBubble !== false) {
    const target =
      (options.spriteId &&
        (world.currentZone?.getSpriteById?.(options.spriteId) ||
          world.spriteDict?.[options.spriteId])) ||
      avatar;
    if (target && typeof target.showBubble === 'function') {
      target.showBubble(clean, {
        duration: options.duration ?? 4000,
        style: entry.style,
        speaker: options.showSpeaker ? sender : null,
      });
    }
  }

  if (options.broadcast !== false && world.engine?.networkManager?.sendChatMessage) {
    world.engine.networkManager.sendChatMessage(clean, {
      sender,
      channel: entry.channel,
      style: entry.style,
    });
  }

  const evSys = world.engine?.eventSystem;
  const cbMgr = world.engine?._callbackManager;
  evSys?.emit?.('chat:message', entry);
  if (cbMgr && cbMgr !== evSys) cbMgr.emit?.('chat:message', entry);
  dispatchEngineEvent(world.engine, 'pixos:chat-message', entry);
  return entry;
}

export function getWorldChatHistory(world, limit = 50) {
  const list = Array.isArray(world._chatHistory) ? world._chatHistory : [];
  const n = Math.max(1, Math.min(100, Number(limit) || 50));
  return list.slice(-n);
}

export function processWorldBehaviorHooks(world) {
  if (world.engine?.isGameplayLocked?.()) return;
  const avatar = world.avatarManager?.avatar;
  if (!avatar) return;

  const zoneId = avatar.currentMap;
  const zone = world.zoneDict[zoneId];
  if (!zone) return;

  const ax = Math.round(avatar.pos?.[0] ?? avatar.pos?.x ?? 0);
  const ay = Math.round(avatar.pos?.[1] ?? avatar.pos?.y ?? 0);

  let prevX = ax;
  let prevY = ay;
  if (world._lastAvatarPos) {
    prevX = world._lastAvatarPos.x;
    prevY = world._lastAvatarPos.y;
    world._lastAvatarPos.x = ax;
    world._lastAvatarPos.y = ay;
  } else {
    world._lastAvatarPos = { x: ax, y: ay };
  }
  const moved = prevX !== ax || prevY !== ay;

  let ctx = world._behaviorCtx;
  if (!ctx) {
    ctx = {
      world,
      avatar,
      _zoneId: zoneId,
      showMessage: msg =>
        new Promise(resolve => {
          world.setPendingMessage({
            text: String(msg ?? ''),
            resolve,
          });
          if (!world._dialogUIActive) {
            world.clearPendingMessage();
          }
          debug('Behavior', msg);
        }),
      showDialog: opts =>
        new Promise(resolve => {
          const prompt = typeof opts === 'string' ? opts : opts?.prompt || opts?.text || '';
          const options = opts?.options || opts?.choices || ['OK'];
          world.setPendingChoice({
            prompt: String(prompt),
            options,
            resolve,
          });
          if (!world._dialogUIActive) {
            world.clearPendingChoice(0);
          }
          debug('Behavior Dialog', opts);
        }),
      giveItem: item => {
        if (ctx.avatar?.inventory) ctx.avatar.inventory.push(item);
      },
      getPortal: id => world.portalManager.findPortal(ctx._zoneId, id),
      travelViaPortal: portal => world.avatarManager.travelViaPortal(portal),
      runScript: async (file, params) => world.runScript(file, params),
    };
    world._behaviorCtx = ctx;
  } else {
    ctx.avatar = avatar;
    ctx._zoneId = zoneId;
  }

  const sprites = zone.spriteList;
  if (sprites) {
    for (let i = 0; i < sprites.length; i++) {
      const obj = sprites[i];
      if (!obj || obj.removed || obj.visible === false) continue;
      const hasBehaviors = obj.behaviors != null;
      const hasScripts = obj.scripts != null;
      if (!hasBehaviors && !hasScripts) continue;

      const ox = Math.round(obj.pos?.[0] || obj.pos?.x || 0);
      const oy = Math.round(obj.pos?.[1] || obj.pos?.y || 0);

      if (
        obj._hasOnUpdate === true ||
        (obj._hasOnUpdate === undefined && hasBehaviors) ||
        obj.scripts?.onUpdate
      ) {
        world.behaviorManager.triggerHook(obj, 'onUpdate', ctx).catch(e => {
          debugWarn('World', `Behavior onUpdate failed for ${obj.id}:`, e);
        });
      }

      if (
        moved &&
        (obj._hasOnEnter ||
          obj._hasOnExit ||
          obj._hasOnUpdate === undefined ||
          obj.scripts?.onEnter ||
          obj.scripts?.onExit)
      ) {
        const dist = Math.abs(ax - ox) + Math.abs(ay - oy);
        const wasNear = Math.abs(prevX - ox) + Math.abs(prevY - oy) <= 1;
        const isNear = dist <= 1;

        if (isNear && !wasNear) {
          world.behaviorManager.triggerHook(obj, 'onEnter', ctx).catch(e => {
            debugWarn('World', `Behavior onEnter failed for ${obj.id}:`, e);
          });
        } else if (!isNear && wasNear) {
          world.behaviorManager.triggerHook(obj, 'onExit', ctx).catch(e => {
            debugWarn('World', `Behavior onExit failed for ${obj.id}:`, e);
          });
        }
      }
    }
  }

  const portal = world.portalManager.getPortalAt(zoneId, ax, ay);
  if (portal && moved) {
    const lastPortal = world._lastPortal;
    if (!lastPortal || lastPortal.id !== portal.id) {
      world._lastPortal = portal;
      world.engine?._callbackManager?.emit?.('portal:use', {
        zoneId,
        portalId: portal.id,
        targetMap: portal.targetMap || portal.targetZone || null,
      });
      world.avatarManager.travelViaPortal(portal).catch(e => {
        debugWarn('World', 'Portal travel failed:', e);
      });
    }
  } else if (!portal) {
    world._lastPortal = null;
  }

  try {
    const gamepad = world.engine?.inputManager?.gamepad;
    if (gamepad && gamepad.isButtonPressed('interact')) {
      let nearest = null;
      let nearestDist = 999;
      for (const obj of zone.spriteList || []) {
        if (!obj || obj.removed || obj.visible === false) continue;
        if (!obj.behaviors && !obj.scripts) continue;
        const ox = Math.round(obj.pos?.[0] || obj.pos?.x || 0);
        const oy = Math.round(obj.pos?.[1] || obj.pos?.y || 0);
        const dist = Math.abs(ax - ox) + Math.abs(ay - oy);
        if (dist <= 2 && dist < nearestDist) {
          nearest = obj;
          nearestDist = dist;
        }
      }
      if (nearest) {
        world.engine?._callbackManager?.emit?.('entity:interact', {
          zoneId,
          entityId: nearest.id,
          x: Math.round(nearest.pos?.[0] || nearest.pos?.x || 0),
          y: Math.round(nearest.pos?.[1] || nearest.pos?.y || 0),
        });
        world.behaviorManager.triggerHook(nearest, 'onInteract', ctx).catch(e => {
          debugWarn('World', `Behavior onInteract failed for ${nearest.id}:`, e);
        });
      }
    }
  } catch {
    // Input not available, skip
  }
}

export async function runWorldScript(world, scriptPath, params = {}) {
  if (!scriptPath || typeof scriptPath !== 'string') return undefined;
  const zone = world.currentZone;
  const avatar = world.avatarManager?.avatar || world.getAvatar?.() || null;
  const zip = world.spritz?.zip || null;

  let scriptContent = null;
  if (zone && typeof zone.getScript === 'function') {
    scriptContent = zone.getScript(scriptPath);
  }

  if (!scriptContent && zip && typeof zip.file === 'function') {
    const normalized = scriptPath.replace(/^\/+/, '');
    const withExt = normalized.endsWith('.pxs') ? normalized : `${normalized}.pxs`;
    const candidates = [
      normalized,
      withExt,
      `scripts/${normalized}`,
      `scripts/${withExt}`,
      `triggers/${normalized}`,
      `triggers/${withExt}`,
    ];
    for (const candidate of candidates) {
      const entry = zip.file(candidate);
      if (entry && typeof entry.async === 'function') {
        scriptContent = await entry.async('string');
        break;
      }
    }
  }

  if (!scriptContent) {
    debugWarn('World', `[World] Script not found: ${scriptPath}`);
    return undefined;
  }

  const interpreter = new PixoScriptInterpreter(world.engine);
  interpreter.setScope({
    world,
    avatar,
    zone,
    _this: zone || world,
    params: params || {},
  });
  interpreter.initLibrary();
  if (zone && typeof zone._preloadScriptsIntoInterpreter === 'function' && zip) {
    await zone._preloadScriptsIntoInterpreter(zip, interpreter);
  }
  return interpreter.run(scriptContent);
}
