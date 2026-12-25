/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import JSZip from 'jszip';

/**
 * Projects the active `.pxa` Avatar Slot onto the active world, updating
 * AvatarManager, CharacterManager, Store flags, and the live rendered Sprite.
 * @param {import('./index.js').default} engine
 * @param {{ universeId?: string, worldId?: string }} [context]
 * @returns {Promise<object>}
 */
export async function applyActiveByocToWorld(engine, context = {}) {
  const manifest = engine.spritz?.manifest || { byoc: { enabled: true, policy: 'base-only' } };
  const projection = engine.avatarBundleManager.projectForGame(manifest, context);
  if (projection?.compatible && projection.character) {
    const projChar = projection.character;
    if (projChar.flags && typeof projChar.flags === 'object' && engine.store?.set) {
      for (const [k, v] of Object.entries(projChar.flags)) {
        engine.store.set(k, v);
      }
    }
    const world = engine.spritz?.world;
    let alreadyBoundSprite = null;
    if (world?.avatarManager?.applyByocAvatar) {
      await world.avatarManager.applyByocAvatar(projChar);
      alreadyBoundSprite = world.avatarManager.avatar || null;
    }
    let sheet = world?.characters?.getCharacter?.(projChar.id) || null;
    if (!sheet && world?.characters?.createCharacter) {
      sheet = world.characters.createCharacter({
        id: projChar.id,
        name: projChar.name,
        level: projChar.level,
        exp: projChar.exp,
        stats: projChar.stats,
        equipment: projChar.equipment,
        inventory: projChar.inventory,
        skills: projChar.skills,
        appearance: projChar.appearance,
        portraitSrc: projChar.portraitSrc,
        rigProfile: projChar.rigProfile,
      });
    }
    const liveSprites = [
      world?.currentZone?.avatar,
      world?.avatar,
      world?.avatarManager?.avatar,
    ].filter(Boolean);
    const seen = new Set();
    for (const sprite of liveSprites) {
      if (seen.has(sprite)) continue;
      seen.add(sprite);
      sprite.characterId = projChar.id;
      sprite.displayName = projChar.name;
      if (sprite !== alreadyBoundSprite) {
        if (sheet && typeof world?.characters?.bindSprite === 'function') {
          await world.characters.bindSprite(sheet.id, sprite);
        } else if (sheet && typeof sheet.syncToSprite === 'function') {
          await sheet.syncToSprite(sprite);
        }
      }
      if (
        projChar.portraitSrc &&
        engine.resourceManager?.loadTextureFromZip &&
        engine.avatarBundleManager?.assets?.has(projChar.portraitSrc)
      ) {
        const pBytes = engine.avatarBundleManager.assets.get(projChar.portraitSrc);
        const pKey = `pxa:${projChar.id}:${projChar.portraitSrc}`;
        sprite.portrait = await engine.resourceManager.loadTextureFromZip(pKey, {
          file: () => ({
            async: async () =>
              pBytes.buffer.slice(pBytes.byteOffset, pBytes.byteOffset + pBytes.byteLength),
          }),
        });
      }
    }
    engine._callbackManager?.emit?.('byoc:loaded', {
      avatarId: engine.avatarBundleManager.avatarDoc?.id || projChar.id,
      name: projChar.name,
      mode: projection.mode,
      policy: projection.policy,
    });
  }
  return projection;
}

/**
 * Mounts a layered `.pxpack` mod or remix archive over the active cartridge's
 * ContentDatabase, respecting `manifest.modding.allowMods`.
 * @param {import('./index.js').default} engine
 * @param {Uint8Array|ArrayBuffer|object} zipOrBytes
 * @param {string} [modId='mod']
 */
export async function mountModOverlay(engine, zipOrBytes, modId = 'mod') {
  const manifest = engine.spritz?.manifest || {};
  if (manifest?.modding?.allowMods === false) {
    return {
      ok: false,
      overlayId: modId,
      overlays: [...(engine.contentDatabase?.appliedOverlays || [])],
      reason:
        'This cartridge has disabled runtime mod overlays (manifest.modding.allowMods = false).',
    };
  }
  const zip =
    zipOrBytes && typeof zipOrBytes.file === 'function'
      ? zipOrBytes
      : await JSZip.loadAsync(zipOrBytes);
  await engine.contentDatabase.loadOverlayFromZip(zip, modId);
  engine.contentDatabase.hydrateEngine(engine, engine.spritz?.world || null);
  let pluginMount = null;
  if (engine.packLibraryManager?.mountPackZip && zip.file('pack.json')) {
    pluginMount = await engine.packLibraryManager.mountPackZip(zip).catch(() => null);
  }
  engine._callbackManager?.emit?.('mod:mounted', {
    overlayId: modId,
    overlays: [...engine.contentDatabase.appliedOverlays],
    plugin: pluginMount?.ok ? { id: pluginMount.id, namespace: pluginMount.namespace } : null,
  });
  return {
    ok: true,
    overlayId: modId,
    overlays: [...engine.contentDatabase.appliedOverlays],
    plugin: pluginMount?.ok ? pluginMount : null,
  };
}
