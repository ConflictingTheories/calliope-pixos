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

/**
 * SaveMigration handles schema normalization and validation for `.pxa` Memory Card
 * game save slots (`format: "pxa-save"`, version `2.0.0`).
 */
export default class SaveMigration {
  /** Current canonical save slot format version */
  static CURRENT_VERSION = '2.0.0';

  /** Canonical save slot format identifier inside `.pxa` Memory Cards */
  static FORMAT = 'pxa-save';

  /**
   * Normalizes a save slot document to the current `pxa-save` 2.0.0 schema.
   * @param {Object} saveData - The save data to normalize.
   * @returns {Promise<Record<string, any>|null>}
   */
  static async migrate(saveData) {
    if (!saveData || typeof saveData !== 'object') {
      return null;
    }

    const version = saveData.version ? String(saveData.version) : '0.0.0';
    if (version === this.CURRENT_VERSION && saveData.format === this.FORMAT) {
      return saveData;
    }

    const rawFacing = saveData.player?.facing ?? saveData.player?.direction ?? 0;
    const facing =
      typeof rawFacing === 'number' && rawFacing >= 0 && rawFacing <= 7 ? rawFacing : 0;

    const normalized = {
      version: this.CURRENT_VERSION,
      format: this.FORMAT,
      universeId: saveData.universeId || 'standalone',
      gameId: saveData.gameId || 'default',
      timestamp: saveData.timestamp
        ? new Date(saveData.timestamp).toISOString()
        : new Date().toISOString(),
      player: {
        zone: saveData.player?.zone || saveData.zone || 'unknown',
        position: saveData.player?.position || saveData.position || [0, 0, 0],
        facing,
        ...(saveData.player?.sprite !== undefined ? { sprite: saveData.player.sprite } : {}),
        ...(saveData.player?.state !== undefined ? { state: saveData.player.state } : {}),
      },
      flags: saveData.flags || saveData.variables || {},
      zones: saveData.zones || {},
    };

    const passthrough = [
      'playTime',
      'slotId',
      'slotName',
      'screenshot',
      'checksum',
      'quests',
      'meta',
      'namespace',
      'branch',
      'parentId',
      'label',
      'gameVersion',
      'avatarId',
      'character',
      'party',
      'stateRegistry',
    ];
    for (const key of passthrough) {
      if (saveData[key] !== undefined) normalized[key] = saveData[key];
    }

    return normalized;
  }

  /**
   * Compares two semver strings.
   * @param {string} v1
   * @param {string} v2
   * @returns {number}
   */
  static compareVersions(v1, v2) {
    const parts1 = String(v1 || '0.0.0')
      .split('.')
      .map(Number);
    const parts2 = String(v2 || '0.0.0')
      .split('.')
      .map(Number);

    for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
      const part1 = parts1[i] || 0;
      const part2 = parts2[i] || 0;
      if (part1 < part2) return -1;
      if (part1 > part2) return 1;
    }
    return 0;
  }

  /**
   * Validates canonical `pxa-save` structure.
   * @param {Object} saveData
   * @returns {boolean}
   */
  static validate(saveData) {
    if (!saveData) return false;
    if (!saveData.version) return false;
    if (saveData.format !== this.FORMAT) return false;
    if (!saveData.gameId) return false;
    if (!saveData.timestamp) return false;
    if (!saveData.player) return false;
    if (!saveData.player.zone) return false;
    if (!Array.isArray(saveData.player.position) || saveData.player.position.length !== 3) {
      return false;
    }
    return true;
  }
}
