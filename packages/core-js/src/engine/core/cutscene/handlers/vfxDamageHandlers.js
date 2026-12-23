/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { createSeededRng, resolveVfxValue, resolveVfxSpawnPoints } from '../../vfx/vfxContext.js';
import { compileVfxToPxc } from '../PxcParser.js';

/**
 * Execute a `@vfx` event with runtime context tokens, procedural variations,
 * AoE spatial fan-out, and nested `.vfx.json` timeline support.
 * @param {import('../PxcPlayer.js').default} player
 * @param {object} event
 */
export async function handleVfxEvent(player, event) {
  if (typeof event.preset === 'string' && event.preset.toLowerCase().endsWith('.vfx.json')) {
    let vfxText = null;
    if (typeof player.callbacks.assetLoader === 'function') {
      try {
        const loaded = await player.callbacks.assetLoader(event.preset, false);
        if (typeof loaded === 'string') vfxText = loaded;
      } catch {
        // Fall through to zip/fetch
      }
    }
    if (!vfxText) {
      const zip = player.engine?.spritz?.zip || player.engine?.spritz?.world?.zip;
      if (zip && typeof zip.file === 'function') {
        const zipEntry = zip.file(event.preset);
        if (zipEntry) vfxText = await zipEntry.async('string');
      }
    }
    if (!vfxText && typeof fetch === 'function') {
      try {
        const resp = await fetch(event.preset);
        if (resp.ok) vfxText = await resp.text();
      } catch {
        // Ignore fetch failure in headless mode
      }
    }
    if (vfxText) {
      const vfxDef = JSON.parse(vfxText);
      const subPxc = compileVfxToPxc(vfxDef);
      for (const subEv of player.parseScript(subPxc)) {
        if (subEv.type === 'end') break;
        if (player.skipRequested || !player.playbackMachine.matches('playing')) break;
        if (
          subEv.type === 'vfx' &&
          String(subEv.preset || '')
            .toLowerCase()
            .endsWith('.vfx.json')
        ) {
          continue;
        }
        await player.handleEvent(subEv);
      }
    }
    return;
  }

  const world = player.engine?.getContext?.()?.world || player.engine?.spritz?.world;
  const zone = world?.currentZone;
  const ctx = player._vfxContext || {};
  const rawSeed = event.args?.seed;
  const resolvedSeed =
    rawSeed === 'random' || rawSeed === 'rnd'
      ? Math.floor(Math.random() * 1_000_000)
      : Number.isFinite(Number(rawSeed))
        ? Number(rawSeed)
        : undefined;
  const rng = resolvedSeed !== undefined ? createSeededRng(resolvedSeed) : Math.random;
  const resolvedPreset = String(resolveVfxValue(event.preset, ctx, rng) || event.preset || 'spark');
  const resolvedArgs = {};
  for (const [k, v] of Object.entries(event.args || {})) {
    resolvedArgs[k] =
      k === 'seed' && resolvedSeed !== undefined ? resolvedSeed : resolveVfxValue(v, ctx, rng);
  }
  if (resolvedArgs.scaleJitter && Number(resolvedArgs.scaleJitter) > 0) {
    const baseScale = Number(resolvedArgs.scale ?? 1);
    const j = Number(resolvedArgs.scaleJitter);
    resolvedArgs.scale = Math.max(0.2, Math.round((baseScale + (rng() - 0.5) * 2 * j) * 100) / 100);
  }

  const targetId = resolveVfxValue(event.targetId || event.args?.targetId || null, ctx, rng);
  const hasCoords = Number.isFinite(event.x) && Number.isFinite(event.y);
  let wx = hasCoords ? event.x : undefined;
  let wy = hasCoords ? event.y : undefined;
  let wz = Number.isFinite(event.z) ? event.z : undefined;

  if (!hasCoords && targetId) {
    const spr = zone?.getSpriteById?.(targetId) || world?.spriteDict?.[targetId];
    if (spr?.pos) {
      wx = Array.isArray(spr.pos) ? spr.pos[0] : spr.pos.x;
      wy = Array.isArray(spr.pos) ? spr.pos[1] : spr.pos.y;
      wz = (Array.isArray(spr.pos) ? spr.pos[2] : spr.pos.z) ?? 1;
    }
  }

  const hasSpatialRouting = Boolean(
    resolvedArgs.anchor || resolvedArgs.aoe || resolvedArgs.aoeShape || ctx.aoeShape || ctx.anchor
  );
  if (hasSpatialRouting && resolvedArgs.anchor !== 'screen') {
    const spawnPoints = resolveVfxSpawnPoints(
      {
        ...resolvedArgs,
        ...(Number.isFinite(wx) ? { x: wx } : {}),
        ...(Number.isFinite(wy) ? { y: wy } : {}),
        ...(Number.isFinite(wz) ? { z: wz } : {}),
      },
      ctx,
      rng
    );
    for (const pt of spawnPoints) {
      const firePoint = () => {
        player.engine?.renderManager?.emitParticles?.({
          preset: resolvedPreset,
          position: [pt.x, pt.y, pt.z ?? 1],
          ...resolvedArgs,
        });
        player.engine?.playPixelVfx?.(resolvedPreset, {
          ...resolvedArgs,
          x: pt.x,
          y: pt.y,
          z: pt.z ?? 1,
        });
      };
      if (pt.delayMs > 0) {
        if (typeof player.scheduleTimer === 'function') {
          player.scheduleTimer(firePoint, pt.delayMs);
        } else {
          setTimeout(firePoint, pt.delayMs);
        }
      } else {
        firePoint();
      }
    }
    return;
  }

  let particlePos;
  if (Number.isFinite(wx) && Number.isFinite(wy)) {
    particlePos = [wx, wy, Number.isFinite(wz) ? wz : 1];
  } else {
    const av = zone?.avatar || zone?.getSpriteById?.('avatar') || world?.spriteDict?.avatar;
    const avPos = av?.pos;
    particlePos = avPos
      ? Array.isArray(avPos)
        ? [avPos[0], avPos[1], (avPos[2] ?? 0) + 1]
        : [avPos.x ?? 0, avPos.y ?? 0, (avPos.z ?? 0) + 1]
      : [0, 0, 1];
  }
  player.engine?.renderManager?.emitParticles?.({
    preset: resolvedPreset,
    position: particlePos,
    ...resolvedArgs,
  });

  const vfxOpts = { ...resolvedArgs };
  if (targetId) {
    vfxOpts.targetId = targetId;
  } else if (hasCoords) {
    vfxOpts.x = wx;
    vfxOpts.y = wy;
    if (Number.isFinite(wz)) vfxOpts.z = wz;
  } else {
    vfxOpts.space = 'screen';
  }
  player.engine?.playPixelVfx?.(resolvedPreset, vfxOpts);
}

/**
 * Execute a `@damage` popup event with runtime context bindings and multi-target fan-out.
 * @param {import('../PxcPlayer.js').default} player
 * @param {object} event
 */
export function handleDamageEvent(player, event) {
  const world = player.engine?.getContext?.()?.world || player.engine?.spritz?.world;
  const zone = world?.currentZone;
  const ctx = player._vfxContext || {};
  const rng = Math.random;
  const resolvedAmount = resolveVfxValue(event.amount ?? 0, ctx, rng);
  const resolvedKind = String(resolveVfxValue(event.kind || 'damage', ctx, rng) || 'damage');
  const anchor = String(event.args?.anchor || '').toLowerCase();

  if (anchor === 'all_targets' && Array.isArray(ctx.targets) && ctx.targets.length > 0) {
    for (const t of ctx.targets) {
      const amt = t.damage !== undefined ? t.damage : resolvedAmount;
      const kind = t.isCrit === true ? 'crit' : t.isCrit === false ? 'damage' : resolvedKind;
      player.engine?.hud?.damagePopups?.spawn?.(t.x ?? 0, t.y ?? 0, amt, { type: kind });
    }
    return;
  }

  let dx = event.x ?? ctx.targetPos?.x ?? 0;
  let dy = event.y ?? ctx.targetPos?.y ?? 0;
  if (anchor === 'caster' && ctx.casterPos) {
    dx = ctx.casterPos.x;
    dy = ctx.casterPos.y;
  } else if (event.targetId) {
    const resolvedTid = resolveVfxValue(event.targetId, ctx, rng);
    const spr = zone?.getSpriteById?.(resolvedTid) || world?.spriteDict?.[resolvedTid];
    if (spr?.pos) {
      dx = Array.isArray(spr.pos) ? spr.pos[0] : (spr.pos.x ?? dx);
      dy = Array.isArray(spr.pos) ? spr.pos[1] : (spr.pos.y ?? dy);
    }
  }
  player.engine?.hud?.damagePopups?.spawn?.(dx, dy, resolvedAmount, {
    type: resolvedKind,
  });
}
