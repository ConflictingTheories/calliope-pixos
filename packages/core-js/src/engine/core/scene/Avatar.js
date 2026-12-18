/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * @fileoverview Avatar class for Pixos game engine.
 * Represents the player-controlled character.
 */

import { Vector, set } from '@Engine/utils/math/vector.js';
import { Direction } from '@Engine/utils/enums.js';
import { ActionLoader } from '@Engine/utils/loaders/index.js';
import Sprite from '@Engine/core/scene/Sprite.js';
import Inventory from '../inventory/Inventory.js';
import { debug } from '@Engine/utils/debugLogger.js';

/**
 * @typedef {object} AvatarData
 * @property {number} id - The avatar's object ID.
 * @property {boolean} templateLoaded - Whether the template is loaded.
 * @property {Vector} drawOffset - The draw offset.
 * @property {Vector} hotspotOffset - The hotspot offset.
 * @property {number} animFrame - The animation frame.
 * @property {boolean} fixed - Whether the avatar is fixed.
 * @property {Vector} pos - The position.
 * @property {Vector} scale - The scale.
 * @property {string} facing - The facing direction.
 * @property {object} actionDict - The action dictionary.
 * @property {Array} actionList - The action list.
 * @property {string} gender - The gender.
 * @property {object} speech - The speech object.
 * @property {string} portrait - The portrait.
 * @property {Array} inventory - The inventory.
 * @property {boolean} blocking - Whether blocking.
 * @property {boolean} override - Whether overriding.
 * @property {boolean} isLit - Whether lit.
 * @property {number} lightIndex - The light index.
 * @property {Array<number>} lightColor - The light color.
 * @property {number} density - The density.
 * @property {boolean} isSelected - Whether selected.
 */

/**
 * Avatar - Represents the player-controlled character in the game.
 */
export default class Avatar extends Sprite {
  /**
   * Creates an instance of Avatar.
   * @param {import('../index.js').default} engine - The game engine instance.
   */
  constructor(engine) {
    super(engine);
    /** @type {boolean} */
    this.isLit = true;
    /** @type {boolean} */
    this.isSelected = false;
    /** @type {Inventory} */
    this.inventory = new Inventory(30); // 30 slot inventory
  }

  /**
   * Gets the avatar data for serialization or debugging.
   * @returns {AvatarData} The avatar data object.
   */
  getAvatarData = () => {
    return {
      id: this.objId,
      templateLoaded: this.templateLoaded,
      drawOffset: this.drawOffset,
      hotspotOffset: this.hotspotOffset,
      animFrame: this.animFrame,
      fixed: this.fixed,
      pos: this.pos,
      scale: this.scale,
      facing: this.facing,
      actionDict: this.actionDict,
      actionList: this.actionList,
      gender: this.gender,
      speech: this.speech,
      portrait: this.portrait,
      inventory: this.inventory,
      blocking: this.blocking,
      override: this.override,
      isLit: this.isLit,
      lightIndex: this.lightIndex,
      lightColor: this.lightColor,
      density: this.density,
      isSelected: this.isSelected,
    };
  };

  /**
   * Initialization hook for the avatar.
   */
  init = () => {
    debug('Avatar', { msg: '- avatar hook', id: this.id, pos: this.pos, avatar: this });
  };

  /**
   * Updates the avatar each frame.
   * @param {number} time - The current time.
   */
  tick = time => {
    const activeModeHandlers = this.engine?.modeManager?.currentMode?.handlers;
    const isScriptedMode = !!(
      activeModeHandlers &&
      (typeof activeModeHandlers.update === 'function' ||
        typeof activeModeHandlers.checkInput === 'function')
    );

    if (!isScriptedMode && !this.actionList.length) {
      let ret = this.checkInput();
      if (ret) {
        this.addAction(ret).then(() => {
          if (
            this.engine.networkManager &&
            this.engine.networkManager.ws &&
            this.engine.networkManager.ws.readyState === WebSocket.OPEN
          ) {
            this.engine.networkManager.sendAction(ret, this);
          }
        });
      }
    }

    if (
      this.engine.networkManager &&
      this.engine.networkManager.ws &&
      this.engine.networkManager.ws.readyState === WebSocket.OPEN
    ) {
      this.engine.networkManager.updateAvatarPosition(this);
    }

    const cam = this.engine?.renderManager?.camera;
    if (
      this.bindCamera &&
      cam &&
      !cam._explicitlyUnbound &&
      cam.mode !== 'fixed' &&
      cam.mode !== 'scripted'
    ) {
      set(this.pos, cam.cameraPosition);
    }
  };

  /**
   * Checks input from the Input Manager.
   * @returns {ActionLoader|null} Action to perform or null.
   */
  checkInput = () => {
    return this.engine.inputManager.getAvatarAction(this);
  };

  /**
   * Opens a menu for the avatar.
   * @param {object} menuConfig - The menu configuration.
   * @param {Array} defaultMenus - The default menus.
   * @returns {ActionLoader} The action loader for the menu.
   */
  openMenu = (menuConfig = {}, defaultMenus = []) => {
    return ActionLoader.load(
      this.engine,
      'prompt',
      [menuConfig, defaultMenus, false, { autoclose: false }],
      this
    );
  };

  /**
   * Resolves effective movement settings (`zone.movement` overriding `manifest.settings.movement`).
   * @param {Avatar} avatar
   * @returns {{ mode: 'snap-to-tile'|'free-roam', basis: 'tile'|'camera', diagonals: boolean, speed: number }}
   */
  resolveMovementConfig = avatar => {
    const manifestMove = this.engine?.spritz?.manifest?.settings?.movement || {};
    const zoneMove = avatar?.zone?.movement || this.zone?.movement || {};
    const mode =
      (zoneMove.mode ?? manifestMove.mode) === 'free-roam' ? 'free-roam' : 'snap-to-tile';
    const basis = (zoneMove.basis ?? manifestMove.basis) === 'camera' ? 'camera' : 'tile';
    const diagonals = (zoneMove.diagonals ?? manifestMove.diagonals) !== false;
    const rawSpeed = Number(zoneMove.speed ?? manifestMove.speed);
    const speed =
      Number.isFinite(rawSpeed) && rawSpeed > 0 ? Math.max(0.5, Math.min(20, rawSpeed)) : 3.5;
    return { mode, basis, diagonals, speed };
  };

  /**
   * Executes directional movement in either `snap-to-tile` (grid-aligned) or
   * `free-roam` (smooth continuous sub-tile) mode with optional 8-way diagonals.
   * @param {string} key - The key pressed (or '' for vector movement).
   * @param {object} touchmap - The touch map for mobile input.
   * @param {number} [forceFacing=null] - Optional forced facing direction (overrides key-based direction).
   * @param {{ ix?: number, iy?: number, movementConfig?: object }} [opts={}] - Optional vector/config override.
   * @returns {ActionLoader|null} The action loader or null.
   */
  handleWalk = (key, touchmap = {}, forceFacing = null, opts = {}) => {
    const cfg = opts.movementConfig || this.resolveMovementConfig(this);
    const isRunning = Boolean(
      this.engine.inputManager?.keyboard?.shift ||
      this.engine.inputManager?.gamepad?.keyPressed('y') ||
      this.engine.inputManager?.isActionActive?.('run')
    );
    const baseStepMs = Math.max(120, Math.round(1000 / Math.max(0.5, cfg.speed * 0.5)));
    const moveTime = isRunning ? Math.round(baseStepMs * 0.45) : baseStepMs;

    let dx = 0;
    let dy = 0;
    let facing = forceFacing !== null ? forceFacing : Direction.None;

    if (typeof opts.ix === 'number' || typeof opts.iy === 'number') {
      dx = Number(opts.ix) || 0;
      dy = Number(opts.iy) || 0;
    } else if (forceFacing !== null) {
      [dx, dy] = Direction.toOffset(forceFacing);
    } else {
      switch (key) {
        case 'w':
          dy = -1;
          break;
        case 's':
          dy = 1;
          break;
        case 'a':
          dx = -1;
          break;
        case 'd':
          dx = 1;
          break;
      }
    }

    if (touchmap['x-dir'] === 1) dx = 1;
    if (touchmap['x-dir'] === -1) dx = -1;
    if (touchmap['y-dir'] === 1) dy = 1;
    if (touchmap['y-dir'] === -1) dy = -1;

    if (!cfg.diagonals && dx !== 0 && dy !== 0) {
      // Collapse diagonal to dominant axis when 4-way movement is configured
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }

    if (facing === Direction.None && (dx !== 0 || dy !== 0)) {
      facing = Direction.fromOffset([
        Math.abs(dx) > 0.25 ? Math.sign(dx) : 0,
        Math.abs(dy) > 0.25 ? Math.sign(dy) : 0,
      ]);
    }
    if (facing === Direction.None) return null;

    // FREE-ROAM MODE: continuous sub-tile movement with axis-separated wall sliding
    if (cfg.mode === 'free-roam') {
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) return null;
      const nx = dx / len;
      const ny = dy / len;
      const rawDt = Math.min(
        0.05,
        Math.max(0.008, (this.engine?.timer?.deltaTime || 16.67) / 1000)
      );
      const stepDist = cfg.speed * (isRunning ? 1.65 : 1.0) * rawDt;
      const curX = this.pos.x;
      const curY = this.pos.y;
      const canEnter = (tx, ty) => {
        if (!this.zone.isInZone(tx, ty)) {
          const z = this.zone.world?.zoneContaining?.(tx, ty);
          return Boolean(z && z.loaded && z.isWalkable(tx, ty, Direction.All, this.id));
        }
        return Boolean(this.zone.isWalkable(tx, ty, Direction.All, this.id));
      };

      let nextX = curX + nx * stepDist;
      let nextY = curY + ny * stepDist;
      if (!canEnter(nextX, nextY)) {
        if (canEnter(curX + nx * stepDist, curY)) {
          nextY = curY;
        } else if (canEnter(curX, curY + ny * stepDist)) {
          nextX = curX;
        } else {
          this.setFacing(facing);
          return null;
        }
      }

      if (this.facing !== facing) {
        this.setFacing(facing);
      }
      if (!this.zone.isInZone(nextX, nextY)) {
        const z = this.zone.world?.zoneContaining?.(nextX, nextY);
        if (z && z.loaded) {
          return ActionLoader.load(
            this.engine,
            'changezone',
            [this.zone.id, this.pos.toArray(), z.id, [nextX, nextY, this.pos.z], 120],
            this
          );
        }
        return null;
      }

      this.pos.x = nextX;
      this.pos.y = nextY;
      const hx = this.pos.x + (this.hotspotOffset?.x ?? 0);
      const hy = this.pos.y + (this.hotspotOffset?.y ?? 0);
      if (typeof this.zone.getHeight === 'function') {
        const h = this.zone.getHeight(hx, hy, this.pos.z);
        if (typeof h === 'number' && !Number.isNaN(h)) this.pos.z = h;
      }
      this._lastMoveTime =
        typeof performance !== 'undefined' ? performance.now() : (this.engine?.time ?? 0);
      if (this.currentAnimation !== 'walk') {
        this.setAnimation?.('walk');
      }
      return null;
    }

    // SNAP-TO-TILE MODE: discrete grid step (cardinal or diagonal)
    const stepX = Math.abs(dx) > 0.25 ? Math.sign(dx) : 0;
    const stepY = Math.abs(dy) > 0.25 ? Math.sign(dy) : 0;
    if (Direction.normalize(this.facing) !== Direction.normalize(facing)) {
      return this.faceDir(facing);
    }
    const from = this.pos;
    const to = new Vector(Math.round(from.x + stepX), Math.round(from.y + stepY), 0);

    // Prevent diagonal corner clipping through two adjacent solid walls
    if (stepX !== 0 && stepY !== 0 && this.zone.isInZone(to.x, to.y)) {
      const sideX = this.zone.isWalkable(
        Math.round(from.x + stepX),
        Math.round(from.y),
        Direction.All,
        this.id
      );
      const sideY = this.zone.isWalkable(
        Math.round(from.x),
        Math.round(from.y + stepY),
        Direction.All,
        this.id
      );
      if (!sideX && !sideY) {
        return this.faceDir(facing);
      }
    }

    const enterDir = Direction.reverse(facing);
    if (!this.zone.isInZone(to.x, to.y)) {
      const z = this.zone.world.zoneContaining(to.x, to.y);
      if (!z || !z.loaded || !z.isWalkable(to.x, to.y, enterDir, this.id)) {
        return this.faceDir(facing);
      }
      return ActionLoader.load(
        this.engine,
        'changezone',
        [this.zone.id, this.pos.toArray(), z.id, to.toArray(), moveTime],
        this
      );
    }
    if (!this.zone.isWalkable(to.x, to.y, enterDir, this.id)) {
      return this.faceDir(facing);
    }
    return ActionLoader.load(
      this.engine,
      'move',
      [this.pos.toArray(), to.toArray(), moveTime, this.zone],
      this
    );
  };
}
