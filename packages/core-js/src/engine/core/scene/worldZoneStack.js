/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { dispatchEngineEvent } from '../utils/eventTarget.js';

/**
 * Canonical helper to open/load a zone on either a real `World` instance
 * (`world.openZone`) or a lightweight test mock implementing `loadZoneFromZip`/`loadZone`.
 * @param {object|null} world
 * @param {string} zoneId
 * @param {{ zip?: object|null, skipCache?: boolean, transition?: object|null, remotely?: boolean }} [opts={}]
 * @returns {Promise<any>|null}
 */
export function openWorldZone(world, zoneId, opts = {}) {
  if (!world || !zoneId) return null;
  if (typeof world.openZone === 'function') {
    return world.openZone(zoneId, opts);
  }
  const zip =
    opts.zip || world.spritz?.zip || world.engine?.spritz?.zip || world.spritz?.bundleZip || null;
  if (zip && typeof world.loadZoneFromZip === 'function') {
    if (opts.transition !== undefined) {
      return world.loadZoneFromZip(zoneId, zip, Boolean(opts.skipCache), opts.transition);
    }
    if (opts.skipCache !== undefined) {
      return world.loadZoneFromZip(zoneId, zip, Boolean(opts.skipCache));
    }
    return world.loadZoneFromZip(zoneId, zip);
  }
  if (typeof world.loadZone === 'function') {
    if (opts.transition !== undefined) {
      return world.loadZone(
        zoneId,
        Boolean(opts.remotely),
        Boolean(opts.skipCache),
        opts.transition
      );
    }
    if (opts.skipCache !== undefined) {
      return world.loadZone(zoneId, Boolean(opts.remotely), Boolean(opts.skipCache));
    }
    if (opts.remotely) {
      return world.loadZone(zoneId, true);
    }
    return world.loadZone(zoneId);
  }
  return null;
}

/**
 * Zone-stack (`pushZone` / `popZone`) and modal dialog/choice queue helpers
 * extracted from `World.js` to keep the world orchestrator focused and modular.
 */

export function emitWorldDialogUpdate(world) {
  dispatchEngineEvent(world.engine, 'pixos:dialog-update', {
    message: world._pendingMessage || null,
    choice: world._pendingChoice || null,
    input: world._pendingInput || null,
  });
}

export function setWorldPendingMessage(world, entry) {
  const prev = world._pendingMessage;
  if (prev && prev !== entry && typeof prev.resolve === 'function') {
    world._pendingMessage = null;
    try {
      prev.resolve();
    } catch {
      // best-effort resolution of superseded message
    }
  }
  if (!entry) {
    world._pendingMessage = null;
    world.engine?.uiFocus?.pop?.('dialogue');
    emitWorldDialogUpdate(world);
    return;
  }
  let resolved = false;
  const rawResolve = entry.resolve;
  const wrapped = {
    ...entry,
    resolve: () => {
      if (resolved) return;
      resolved = true;
      if (world._pendingMessage === wrapped) {
        world._pendingMessage = null;
        world.engine?.uiFocus?.pop?.('dialogue');
        emitWorldDialogUpdate(world);
      }
      if (typeof rawResolve === 'function') rawResolve();
    },
  };
  world._pendingMessage = wrapped;
  world.engine?.uiFocus?.push?.('dialogue');
  emitWorldDialogUpdate(world);
}

export function clearWorldPendingMessage(world) {
  if (world._pendingMessage?.resolve) {
    world._pendingMessage.resolve();
  } else {
    world._pendingMessage = null;
    world.engine?.uiFocus?.pop?.('dialogue');
    emitWorldDialogUpdate(world);
  }
}

export function setWorldPendingChoice(world, entry) {
  const prev = world._pendingChoice;
  if (prev && prev !== entry && typeof prev.resolve === 'function') {
    world._pendingChoice = null;
    try {
      prev.resolve(0);
    } catch {
      // best-effort resolution of superseded choice
    }
  }
  if (!entry) {
    world._pendingChoice = null;
    world.engine?.uiFocus?.pop?.('choice');
    emitWorldDialogUpdate(world);
    return;
  }
  let resolved = false;
  const rawResolve = entry.resolve;
  const wrapped = {
    ...entry,
    resolve: idx => {
      if (resolved) return;
      resolved = true;
      if (world._pendingChoice === wrapped) {
        world._pendingChoice = null;
        world.engine?.uiFocus?.pop?.('choice');
        emitWorldDialogUpdate(world);
      }
      if (typeof rawResolve === 'function') rawResolve(idx);
    },
  };
  world._pendingChoice = wrapped;
  world.engine?.uiFocus?.push?.('choice');
  emitWorldDialogUpdate(world);
}

export function clearWorldPendingChoice(world, index = 0) {
  if (world._pendingChoice?.resolve) {
    world._pendingChoice.resolve(index);
  } else {
    world._pendingChoice = null;
    world.engine?.uiFocus?.pop?.('choice');
    emitWorldDialogUpdate(world);
  }
}

export function setWorldPendingInput(world, entry) {
  const prev = world._pendingInput;
  if (prev && prev !== entry && typeof prev.resolve === 'function') {
    world._pendingInput = null;
    try {
      prev.resolve(null);
    } catch {
      // best-effort resolution of superseded text input prompt
    }
  }
  if (!entry) {
    world._pendingInput = null;
    world.engine?.uiFocus?.pop?.('text-input');
    emitWorldDialogUpdate(world);
    return;
  }
  let resolved = false;
  const rawResolve = entry.resolve;
  const wrapped = {
    ...entry,
    resolve: value => {
      if (resolved) return;
      resolved = true;
      if (world._pendingInput === wrapped) {
        world._pendingInput = null;
        world.engine?.uiFocus?.pop?.('text-input');
        emitWorldDialogUpdate(world);
      }
      if (typeof rawResolve === 'function') rawResolve(value);
    },
  };
  world._pendingInput = wrapped;
  world.engine?.uiFocus?.push?.('text-input');
  emitWorldDialogUpdate(world);
}

export function clearWorldPendingInput(world, value = null) {
  if (world._pendingInput?.resolve) {
    world._pendingInput.resolve(value);
  } else {
    world._pendingInput = null;
    world.engine?.uiFocus?.pop?.('text-input');
    emitWorldDialogUpdate(world);
  }
}

export function pushWorldZone(world, zoneId, opts = {}) {
  const run = async () => {
    if (!zoneId || typeof zoneId !== 'string') return null;
    const parentZone = world.currentZone;
    const parentZoneId = world.currentZoneId;
    const avatar =
      parentZone?.getSpriteById?.('avatar') ||
      world.spriteDict?.avatar ||
      world.avatarManager?.avatar ||
      null;
    const rawPos = avatar?.pos;
    const avatarPos = rawPos
      ? Array.isArray(rawPos)
        ? [Number(rawPos[0]) || 0, Number(rawPos[1]) || 0, Number(rawPos[2]) || 0]
        : [Number(rawPos.x) || 0, Number(rawPos.y) || 0, Number(rawPos.z) || 0]
      : null;
    const activeModeName =
      typeof world.modeManager?.getMode === 'function'
        ? world.modeManager.getMode()
        : typeof world.modeManager?.currentMode === 'string'
          ? world.modeManager.currentMode
          : world.modeManager?.currentMode?.name || parentZone?.mode || null;
    const cam = world.engine?.renderManager?.camera;
    const snapshot = {
      zoneId: parentZoneId,
      mode: activeModeName,
      avatarPos,
      avatarFacing: avatar?.facing || null,
      cameraTarget: world._cameraTarget || cam?.boundTargetId || null,
      cameraSnap: typeof cam?.snapshot === 'function' ? cam.snapshot() : null,
      bgmSrc: world.engine?.audioSystem?._currentMusicKey || parentZone?.audioSrc || null,
      payload: opts.payload ?? null,
    };
    if (!Array.isArray(world._zoneStack)) world._zoneStack = [];
    world._zoneStack.push(snapshot);

    const transition =
      opts.transition !== undefined ? opts.transition : { effect: 'fade', duration: 360 };
    const subZone = await openWorldZone(world, zoneId, {
      skipCache: true,
      transition,
      zip: opts.zip,
    });

    if (typeof opts.mode === 'string' && opts.mode && world.modeManager?.set) {
      await world.modeManager.set(opts.mode, opts.modeParams);
    }
    world.engine?.inputManager?.flushTransientInput?.();
    world.engine?._callbackManager?.emit?.('zone:push', {
      zoneId,
      parentZoneId,
      depth: world._zoneStack.length,
    });
    return subZone;
  };
  const next = (world._zoneTransitionQueue || Promise.resolve()).then(run);
  world._zoneTransitionQueue = next.catch(() => {});
  return next;
}

export function popWorldZone(world, opts = {}) {
  const run = async () => {
    if (!Array.isArray(world._zoneStack) || world._zoneStack.length === 0) return null;
    const snapshot = world._zoneStack.pop();
    const subZoneId = world.currentZoneId;
    world.engine?.uiFocus?.pop?.('hud:battle-results');
    world.engine?.uiFocus?.pop?.('hud:action-menu');
    world.engine?.inputManager?.flushTransientInput?.();
    const transition =
      opts.transition !== undefined ? opts.transition : { effect: 'fade', duration: 360 };

    let parentZone = null;
    if (snapshot.zoneId) {
      parentZone = await openWorldZone(world, snapshot.zoneId, {
        skipCache: false,
        transition,
        zip: opts.zip,
      });
      if (!parentZone && world.zoneDict[snapshot.zoneId]) {
        parentZone = world.zoneDict[snapshot.zoneId];
        world.currentZoneId = snapshot.zoneId;
        parentZone.activate?.();
        world._syncActiveZoneEntities(parentZone);
      }
    }

    if (parentZone) {
      if (Array.isArray(opts.removeSpriteIds)) {
        for (const sid of opts.removeSpriteIds) {
          if (sid && typeof parentZone.removeSprite === 'function') {
            parentZone.removeSprite(sid);
          }
        }
        world._syncActiveZoneEntities(parentZone);
      }
      const avatar =
        parentZone.getSpriteById?.('avatar') ||
        world.spriteDict?.avatar ||
        world.avatarManager?.avatar ||
        null;
      if (avatar && Array.isArray(snapshot.avatarPos)) {
        let [ax, ay, az] = snapshot.avatarPos;
        if (
          typeof parentZone.isWalkable === 'function' &&
          !parentZone.isWalkable(ax, ay, undefined, 'avatar', { z: az })
        ) {
          const bx = Math.round(ax);
          const by = Math.round(ay);
          outer: for (let r = 1; r <= 2; r++) {
            for (let dy = -r; dy <= r; dy++) {
              for (let dx = -r; dx <= r; dx++) {
                if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                const tx = bx + dx;
                const ty = by + dy;
                if (parentZone.isWalkable(tx, ty, undefined, 'avatar', { z: az })) {
                  ax = tx;
                  ay = ty;
                  const h = parentZone.getHeight?.(tx, ty, az);
                  if (typeof h === 'number' && !Number.isNaN(h)) az = h;
                  break outer;
                }
              }
            }
          }
        }
        if (Array.isArray(avatar.pos)) {
          avatar.pos[0] = ax;
          avatar.pos[1] = ay;
          avatar.pos[2] = az;
        } else if (avatar.pos && typeof avatar.pos === 'object') {
          avatar.pos.x = ax;
          avatar.pos.y = ay;
          avatar.pos.z = az;
        }
        if (snapshot.avatarFacing) {
          if (typeof avatar.setFacing === 'function') avatar.setFacing(snapshot.avatarFacing);
          else avatar.facing = snapshot.avatarFacing;
        }
      }
      if (snapshot.cameraTarget) {
        world._cameraTarget = snapshot.cameraTarget;
      }
      world._bindCameraForZone(parentZone);
      const cam = world.engine?.renderManager?.camera;
      if (cam) {
        cam.clearCutaways?.(0);
        if (snapshot.cameraSnap && typeof cam.restore === 'function') {
          cam.restore(snapshot.cameraSnap, { durationMs: 220, clearEffects: true });
        }
      }
      const restoreBgm = snapshot.bgmSrc || parentZone.audioSrc || null;
      const audio = world.engine?.audioSystem;
      if (restoreBgm && audio && typeof audio.playMusic === 'function') {
        if (audio._currentMusicKey !== restoreBgm) {
          audio.playMusic(restoreBgm, { fadeIn: 0.45, fadeOut: 0.3, loop: true }).catch(() => {});
        }
      }
    }

    if (subZoneId && subZoneId !== snapshot.zoneId && opts.disposeSubZone !== false) {
      world.removeZone(subZoneId);
    }

    const rawRestoreMode = opts.mode !== undefined ? opts.mode : snapshot.mode;
    const restoreMode =
      typeof rawRestoreMode === 'string' ? rawRestoreMode : rawRestoreMode?.name || null;
    if (restoreMode && world.modeManager?.set) {
      await world.modeManager.set(restoreMode, opts.modeParams);
    }
    world.engine?.inputManager?.flushTransientInput?.();

    world.engine?._callbackManager?.emit?.('zone:pop', {
      zoneId: snapshot.zoneId,
      disposedZoneId: subZoneId,
      depth: world._zoneStack.length,
    });
    return parentZone;
  };
  const next = (world._zoneTransitionQueue || Promise.resolve()).then(run);
  world._zoneTransitionQueue = next.catch(() => {});
  return next;
}
