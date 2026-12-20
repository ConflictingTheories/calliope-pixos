/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Asset tracking and concept model for AI game package generation.
 */

/**
 * Asset tracking for validation
 */
export class AssetTracker {
  constructor() {
    this.reset();
  }

  /**
   * Resets state to defaults.
   */
  reset() {
    this.required = {
      playerSpriteConfig: false,
      playerSpriteImage: false,
      npcSpriteConfig: false,
      npcSpriteImage: false,
      cutscene: false,
      mapConfig: false,
      mapCells: false,
      tileset: false,
      manifest: false,
    };
    this.generated = [];
    this.failed = [];
  }

  /**
   * @param {string} assetType - Asset type.
   * @param {string} path - Path.
   */
  markGenerated(assetType, path) {
    this.generated.push({ type: assetType, path });

    if (assetType === 'player-sprite-config') this.required.playerSpriteConfig = true;
    if (assetType === 'player-sprite-image') this.required.playerSpriteImage = true;
    if (assetType === 'npc-sprite-config') this.required.npcSpriteConfig = true;
    if (assetType === 'npc-sprite-image') this.required.npcSpriteImage = true;
    if (assetType === 'cutscene') this.required.cutscene = true;
    if (assetType === 'map-config') this.required.mapConfig = true;
    if (assetType === 'map-cells') this.required.mapCells = true;
    if (assetType === 'tileset') this.required.tileset = true;
    if (assetType === 'manifest') this.required.manifest = true;
  }

  /**
   * @param {string} assetType - Asset type.
   * @param {Error} error - Error.
   */
  markFailed(assetType, error) {
    this.failed.push({ type: assetType, error });
  }

  /**
   * Gets missing requirements.
   * @returns {Array<string>}
   */
  getMissingRequirements() {
    const missing = [];
    if (!this.required.playerSpriteConfig) missing.push('Player sprite config (.json)');
    if (!this.required.playerSpriteImage) missing.push('Player sprite image (.png)');
    if (!this.required.npcSpriteConfig) missing.push('NPC sprite config (.json)');
    if (!this.required.npcSpriteImage) missing.push('NPC sprite image (.png)');
    if (!this.required.cutscene) missing.push('Intro cutscene (.pxc)');
    if (!this.required.mapConfig) missing.push('Map config (map.json)');
    if (!this.required.mapCells) missing.push('Map cells (cells.json)');
    if (!this.required.tileset) missing.push('Tileset (common.json)');
    if (!this.required.manifest) missing.push('Package manifest (manifest.json)');
    return missing;
  }

  /**
   * Checks whether complete.
   * @returns {boolean}
   */
  isComplete() {
    return Object.values(this.required).every(v => v === true);
  }

  /**
   * Gets stats.
   * @returns {{ total: number, completed: number, generated: number, failed: number }}
   */
  getStats() {
    const total = Object.keys(this.required).length;
    const completed = Object.values(this.required).filter(v => v).length;
    return { total, completed, generated: this.generated.length, failed: this.failed.length };
  }
}

/**
 * Game concept analysis result
 */
export class GameConcept {
  /**
   * @param {{ title?: string, genre?: any, setting?: any, synopsis?: any, [key: string]: any }} data - Data.
   */
  constructor(data) {
    this.title = data.title || 'Untitled Game';
    this.genre = data.genre || 'rpg';
    this.setting = data.setting || 'fantasy';
    this.synopsis = data.synopsis || '';
    this.characters = data.characters || [];
    this.locations = data.locations || [];
    this.items = data.items || [];
    this.quests = data.quests || [];
    this.cutscenes = data.cutscenes || [];
    this.mood = data.mood || 'adventurous';
  }

  /**
   * Validate that the concept has minimum required elements
   * @returns {{ valid: boolean, errors: Array<string> }}
   */
  validate() {
    const errors = [];

    if (this.characters.length === 0) {
      errors.push('No characters defined');
    }

    const hasPlayer = this.characters.some(c => c.type === 'player');
    if (!hasPlayer) {
      if (this.characters.length > 0) {
        this.characters[0].type = 'player';
      } else {
        errors.push('No player character defined');
      }
    }

    const hasNPC = this.characters.some(c => c.type === 'npc');
    if (!hasNPC && this.characters.length > 1) {
      this.characters[1].type = 'npc';
    }

    if (this.locations.length === 0) {
      this.locations.push({
        id: 'starting-area',
        name: 'Starting Area',
        type: 'town',
        description: 'A peaceful starting location',
      });
    }

    if (this.cutscenes.length === 0) {
      this.cutscenes.push({
        id: 'intro',
        trigger: 'intro',
        description: `Introduction to ${this.title}`,
        characters: this.characters.slice(0, 2).map(c => c.name),
      });
    }

    return { valid: errors.length === 0, errors };
  }
}
