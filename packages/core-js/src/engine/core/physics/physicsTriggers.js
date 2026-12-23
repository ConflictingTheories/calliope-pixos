/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { AABB } from '../../utils/math/collision.js';
import { Vector } from '../../utils/math/vector.js';
import CollisionMask from './CollisionMask.js';

/**
 * Updates moving platforms and carries any dynamic bodies standing on top of them.
 * @param {import('./PhysicsManager.js').default} pm
 * @param {number} deltaTime
 */
export function updateMovingPlatforms(pm, deltaTime) {
  if (pm.movingPlatforms.length === 0 || deltaTime <= 0) return;

  for (const plat of pm.movingPlatforms) {
    const waypoints = plat.waypoints;
    const pos = plat.position || plat.pos;
    if (!pos || !Array.isArray(waypoints) || waypoints.length < 2) continue;

    const prevAABB = plat.getAABB?.();
    const targetRaw = waypoints[plat._waypointIndex];
    const tx = Array.isArray(targetRaw) ? targetRaw[0] : targetRaw.x;
    const ty = Array.isArray(targetRaw) ? targetRaw[1] : targetRaw.y;
    const tz = Array.isArray(targetRaw) ? (targetRaw[2] ?? pos.z) : (targetRaw.z ?? pos.z);

    const dx = tx - pos.x;
    const dy = ty - pos.y;
    const dz = tz - pos.z;
    const dist = Math.hypot(dx, dy, dz);
    const maxStep = plat.speed * deltaTime;

    let moveX = 0;
    let moveY = 0;
    let moveZ = 0;

    if (dist <= maxStep || dist < 1e-6) {
      moveX = dx;
      moveY = dy;
      moveZ = dz;
      pos.x = tx;
      pos.y = ty;
      pos.z = tz;
      if (plat.loop === 'cycle') {
        plat._waypointIndex = (plat._waypointIndex + 1) % waypoints.length;
      } else {
        let nextIdx = plat._waypointIndex + plat._waypointDir;
        if (nextIdx >= waypoints.length || nextIdx < 0) {
          plat._waypointDir *= -1;
          nextIdx = plat._waypointIndex + plat._waypointDir;
        }
        plat._waypointIndex = Math.max(0, Math.min(waypoints.length - 1, nextIdx));
      }
    } else {
      const ratio = maxStep / dist;
      moveX = dx * ratio;
      moveY = dy * ratio;
      moveZ = dz * ratio;
      pos.x += moveX;
      pos.y += moveY;
      pos.z += moveZ;
    }

    if (!prevAABB || (moveX === 0 && moveY === 0 && moveZ === 0)) continue;

    pm.staticSpatialHash.insert(plat);

    const axis = plat.oneWayAxis || 'z';
    for (const body of pm.bodies) {
      const bPos = body.position || body.pos;
      const bAABB = body.getAABB?.();
      if (!bPos || !bAABB || body.isTrigger) continue;

      let standing = false;
      if (axis === 'y') {
        const onTopY = Math.abs(bAABB.min.y - prevAABB.max.y) <= 0.15;
        const overlapXZ =
          bAABB.max.x > prevAABB.min.x &&
          bAABB.min.x < prevAABB.max.x &&
          bAABB.max.z >= prevAABB.min.z &&
          bAABB.min.z <= prevAABB.max.z;
        standing = onTopY && overlapXZ;
      } else {
        const onTopZ = Math.abs(bAABB.min.z - prevAABB.max.z) <= 0.15;
        const overlapXY =
          bAABB.max.x > prevAABB.min.x &&
          bAABB.min.x < prevAABB.max.x &&
          bAABB.max.y > prevAABB.min.y &&
          bAABB.min.y < prevAABB.max.y;
        standing = onTopZ && overlapXY;
      }

      if (standing) {
        bPos.x += moveX;
        bPos.y += moveY;
        bPos.z += moveZ;
      }
    }
  }
}

/**
 * Collects dynamic physics bodies plus active zone sprites for trigger evaluation.
 * @param {import('./PhysicsManager.js').default} pm
 * @returns {Array<object>}
 */
export function getTriggerCandidates(pm) {
  const candidates = pm._triggerCandidates;
  const seen = pm._triggerSeen;
  candidates.length = 0;
  seen.clear();

  for (let i = 0; i < pm.bodies.length; i++) {
    const b = pm.bodies[i];
    if (b && !b.removed && b.visible !== false) {
      candidates.push(b);
      seen.add(b);
    }
  }

  const zoneSprites = pm.engine?.spritz?.world?.currentZone?.spriteList;
  if (Array.isArray(zoneSprites)) {
    for (let i = 0; i < zoneSprites.length; i++) {
      const sprite = zoneSprites[i];
      if (!sprite || sprite.removed || sprite.visible === false || seen.has(sprite) || !sprite.pos)
        continue;
      seen.add(sprite);
      if (typeof sprite.getAABB === 'function') {
        candidates.push(sprite);
      } else {
        if (!sprite._contactAABBProxy) {
          const halfW = Number(sprite.contactRadius) || 0.35;
          const height = Number(sprite.contactHeight) || 1.0;
          const minV = new Vector(0, 0, 0);
          const maxV = new Vector(0, 0, 0);
          const box = new AABB(minV, maxV);
          sprite._contactAABBProxy = {
            id: sprite.id,
            entity: sprite,
            collisionLayer:
              sprite.collisionLayer ?? CollisionMask.Layers.PLAYER ?? CollisionMask.Layers.DEFAULT,
            collisionMask: sprite.collisionMask ?? CollisionMask.Layers.ALL,
            getAABB: () => {
              const p = sprite.pos;
              const px = Array.isArray(p) ? Number(p[0]) || 0 : Number(p?.x) || 0;
              const py = Array.isArray(p) ? Number(p[1]) || 0 : Number(p?.y) || 0;
              const pz = Array.isArray(p) ? Number(p[2]) || 0 : Number(p?.z) || 0;
              minV.x = px - halfW;
              minV.y = py - halfW;
              minV.z = pz;
              maxV.x = px + halfW;
              maxV.y = py + halfW;
              maxV.z = pz + height;
              return box;
            },
          };
        }
        candidates.push(sprite._contactAABBProxy);
      }
    }
  }
  return candidates;
}

/**
 * Evaluates all scriptable trigger volumes against dynamic bodies and zone sprites.
 * @param {import('./PhysicsManager.js').default} pm
 */
export function updateTriggerVolumes(pm) {
  if (pm.triggerVolumes.size === 0) return;
  const candidates = pm._getTriggerCandidates();

  for (const [id, trigger] of pm.triggerVolumes.entries()) {
    let prevSet = pm._triggerOccupancy.get(id);
    if (!prevSet) {
      prevSet = new Set();
      pm._triggerOccupancy.set(id, prevSet);
    }
    let nextSet = pm._triggerNextOccupancy.get(id);
    if (!nextSet) {
      nextSet = new Set();
      pm._triggerNextOccupancy.set(id, nextSet);
    }
    nextSet.clear();
    const triggerBox =
      trigger.shape !== 'cylinder' && typeof trigger.getAABB === 'function'
        ? trigger.getAABB()
        : null;

    for (let i = 0; i < candidates.length; i++) {
      const body = candidates[i];
      if (!body.getAABB) continue;
      if (trigger.filter && !trigger.filter(body)) continue;

      const layerA = body.collisionLayer ?? CollisionMask.Layers.DEFAULT;
      const maskA = body.collisionMask ?? CollisionMask.Layers.ALL;
      const layerB = trigger.collisionLayer ?? CollisionMask.Layers.DEFAULT;
      const maskB = trigger.collisionMask ?? CollisionMask.Layers.ALL;
      if (!CollisionMask.shouldCollide(layerA, maskA, layerB, maskB)) continue;

      if (triggerBox && body.shape !== 'cylinder') {
        const bodyBox = body.getAABB();
        if (
          !bodyBox ||
          bodyBox.max.x <= triggerBox.min.x ||
          bodyBox.min.x >= triggerBox.max.x ||
          bodyBox.max.y <= triggerBox.min.y ||
          bodyBox.min.y >= triggerBox.max.y ||
          bodyBox.max.z <= triggerBox.min.z ||
          bodyBox.min.z >= triggerBox.max.z
        ) {
          continue;
        }
      }

      if (pm._bodiesOverlap(body, trigger)) {
        nextSet.add(body);
        if (!prevSet.has(body)) {
          trigger.onEnter?.(body, trigger);
          pm.engine?._callbackManager?.emit?.('trigger:enter', {
            triggerId: id,
            bodyId: body.id || body.entity?.id || null,
            data: trigger.data,
          });
        } else {
          trigger.onStay?.(body, trigger);
          pm.engine?._callbackManager?.emit?.('trigger:stay', {
            triggerId: id,
            bodyId: body.id || body.entity?.id || null,
            data: trigger.data,
          });
        }
      }
    }

    for (const body of prevSet) {
      if (!nextSet.has(body)) {
        trigger.onExit?.(body, trigger);
        pm.engine?._callbackManager?.emit?.('trigger:exit', {
          triggerId: id,
          bodyId: body.id || body.entity?.id || null,
          data: trigger.data,
        });
      }
    }

    prevSet.clear();
    pm._triggerOccupancy.set(id, nextSet);
    pm._triggerNextOccupancy.set(id, prevSet);
  }
}
