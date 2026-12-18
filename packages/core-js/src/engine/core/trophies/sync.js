/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine            **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis   **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * @fileoverview Trophy sync provider interface.
 *
 * Syncs a game's unlocked-trophy set against the player's PixoSpritz Account.
 * Trophies are monotonic (once unlocked, always unlocked), so the merge
 * is a pure union — no conflict resolution needed beyond keeping the
 * earliest unlock timestamp.
 *
 * @typedef {object} UnlockedTrophy
 * @property {string} id - Trophy id.
 * @property {string} unlockedAt - ISO timestamp of unlock.
 */

/**
 * Base sync provider. Defaults to a safe local-only adapter (no-op push, null pull)
 * so offline games never hit uncaught not-implemented errors. Subclass and override
 * push/pull to connect a remote account backend.
 * The default merge is union-by-id with earliest-timestamp-wins.
 */
export class TrophySyncProvider {
  /**
   * Push the local unlocked set to the remote.
   * @param {string} _gameId
   * @param {UnlockedTrophy[]} _unlocked
   * @returns {Promise<void>}
   */
  async push(_gameId, _unlocked) {
    // Default local-only no-op; override in remote backend subclasses.
  }

  /**
   * Pull the remote unlocked set for this game + identity.
   * @param {string} _gameId
   * @returns {Promise<UnlockedTrophy[]|null>} remote set, or null if local-only/unavailable.
   */
  async pull(_gameId) {
    return null;
  }

  /**
   * Merge local and remote unlocked sets. Default: union by id,
   * earliest unlockedAt wins. Trophies never "re-lock" via sync.
   * @param {UnlockedTrophy[]} local
   * @param {UnlockedTrophy[]} remote
   * @returns {UnlockedTrophy[]}
   */
  merge(local, remote) {
    const byId = new Map();
    for (const t of [...(local || []), ...(remote || [])]) {
      if (!t || typeof t.id !== 'string') continue;
      const existing = byId.get(t.id);
      if (!existing || (t.unlockedAt && t.unlockedAt < existing.unlockedAt)) {
        byId.set(t.id, { id: t.id, unlockedAt: t.unlockedAt || new Date().toISOString() });
      }
    }
    return [...byId.values()];
  }
}

/**
 * Default provider: local-only. Push is a no-op, pull returns null
 * (nothing remote to merge). The game works fully offline.
 */
export class LocalTrophySyncProvider extends TrophySyncProvider {
  /**
   * Pushes the value.
   * @param {string} _gameId - Game ID.
   * @param {*} _unlocked - Unlocked.
   * @returns {Promise<void>}
   */
  async push(_gameId, _unlocked) {
    // Local-only: nothing to push.
  }

  /**
   * Executes pull.
   * @param {string} _gameId - Game ID.
   * @returns {Promise<null>}
   */
  async pull(_gameId) {
    return null;
  }
}
