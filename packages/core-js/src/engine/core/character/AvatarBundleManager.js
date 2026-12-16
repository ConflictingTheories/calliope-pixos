/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import JSZip from 'jszip';
import {
  validateAvatarBundle,
  checkByocCompatibility,
  projectAvatarForWorld,
  commitWorldSaveToAvatar,
  isSafeAvatarAssetPath,
} from 'pixospritz-specs/byoc';

const DETERMINISTIC_DATE = new Date('2020-01-01T00:00:00.000Z');

/**
 * AvatarBundleManager — runtime loader, projector, and deterministic `.pxa`
 * exporter for Bring Your Own Character (BYOC) Universal Avatars.
 */
export default class AvatarBundleManager {
  /**
   * Creates a new AvatarBundleManager instance.
   * @param {GLEngine} [engine] - Engine.
   */
  constructor(engine = null) {
    this.engine = engine;
    this.avatarDoc = null;
    this.assets = new Map(); // relativePath -> Uint8Array
    this.activeProjection = null;
  }

  /**
   * Loads and validates a `.pxa` ZIP archive from binary bytes.
   * Rejects unsafe paths (`..`, absolute, URI schemes) and invalid schemas.
   * @param {Uint8Array|ArrayBuffer} bytes
   * @returns {Promise<{ avatarDoc: Record<string, any>, validation: any, assetCount: any }>}
   */
  async loadFromBytes(bytes) {
    const zip = await JSZip.loadAsync(bytes);
    const archiveFiles = [];
    const loadedAssets = new Map();

    for (const [name, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const clean = name.replace(/^\/+/, '');
      if (!isSafeAvatarAssetPath(clean)) {
        throw new Error(`Unsafe path inside .pxa archive: "${name}"`);
      }
      archiveFiles.push(clean);
      if (clean !== 'avatar.json') {
        loadedAssets.set(clean, await entry.async('uint8array'));
      }
    }

    const avatarEntry = zip.file('avatar.json');
    if (!avatarEntry) {
      throw new Error('Invalid .pxa archive: missing avatar.json');
    }

    const avatarDoc = JSON.parse(await avatarEntry.async('string'));
    const validation = validateAvatarBundle(avatarDoc, { archiveFiles });
    if (!validation.valid) {
      const firstErr = validation.issues.find(i => i.severity === 'error');
      const err = new Error(firstErr?.message || 'Invalid .pxa avatar bundle');
      err.issues = validation.issues;
      throw err;
    }

    this.avatarDoc = avatarDoc;
    this.assets = loadedAssets;
    this.activeProjection = null;
    return { avatarDoc, validation, assetCount: loadedAssets.size };
  }

  /**
   * Checks compatibility and projects the loaded `.pxa` avatar for a target game manifest.
   * @param {object} gameManifest
   * @param {{ universeId?: string, worldId?: string }} [context]
   * @returns {{ compatible: boolean, mode: string, reasons: string[] }|{ character: any }}
   */
  projectForGame(gameManifest, context = {}) {
    if (!this.avatarDoc) {
      return { compatible: false, mode: 'rejected', reasons: ['No .pxa avatar loaded'] };
    }
    const compat = checkByocCompatibility(this.avatarDoc, gameManifest);
    if (!compat.compatible) {
      this.activeProjection = null;
      return compat;
    }
    const projected = projectAvatarForWorld(this.avatarDoc, gameManifest, context);
    this.activeProjection = projected;
    return { ...compat, character: projected };
  }

  /**
   * Commits a game's save state back into the loaded `.pxa` avatar, harvesting
   * any newly earned `shareable: true` wardrobe pieces, items, skills, and local
   * asset bytes (`earnedAssets`: Map<relativePath, Uint8Array>).
   * @param {object} gameManifest
   * @param {object} worldSaveState
   * @param {{ universeId?: string, worldId?: string, timestamp?: string, earnedAssets?: Record<string, Uint8Array>|Map<string, Uint8Array> }} [context]
   * @returns {*}
   */
  commitSave(gameManifest, worldSaveState, context = {}) {
    if (!this.avatarDoc) {
      throw new Error('Cannot commit save: no .pxa avatar loaded');
    }
    this.avatarDoc = commitWorldSaveToAvatar(this.avatarDoc, gameManifest, worldSaveState, context);
    const earnedAssets = context.earnedAssets;
    if (earnedAssets) {
      const entries =
        earnedAssets instanceof Map ? earnedAssets.entries() : Object.entries(earnedAssets);
      for (const [relPath, data] of entries) {
        if (!isSafeAvatarAssetPath(relPath)) continue;
        this.assets.set(relPath, data instanceof Uint8Array ? data : new Uint8Array(data || 0));
      }
    }
    return this.avatarDoc;
  }

  /**
   * Exports the current `.pxa` avatar document + bundled local assets as a
   * deterministic ZIP `Uint8Array`.
   * @returns {Promise<*>}
   */
  async exportToBytes() {
    if (!this.avatarDoc) {
      throw new Error('Cannot export: no .pxa avatar loaded');
    }
    const zip = new JSZip();
    zip.file('avatar.json', JSON.stringify(this.avatarDoc, null, 2) + '\n', {
      date: DETERMINISTIC_DATE,
    });

    const sortedPaths = Array.from(this.assets.keys()).sort();
    for (const relPath of sortedPaths) {
      zip.file(relPath, this.assets.get(relPath), { date: DETERMINISTIC_DATE });
    }
    for (const entry of Object.values(zip.files)) {
      entry.date = DETERMINISTIC_DATE;
    }
    return zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }
}
