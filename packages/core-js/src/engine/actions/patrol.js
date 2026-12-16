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

import { Vector } from '@Engine/utils/math/vector.js';
import { Direction } from '@Engine/utils/enums.js';
import { ActionLoader } from '@Engine/utils/loaders/index.js';

export default {
  /**
   * Initializes the instance.
   * @param {*} from - From.
   * @param {*} to - To.
   * @param {number} moveLength - Move length.
   * @param {Object} zone - Zone.
   * @returns {Promise<void>}
   */
  init: async function (from, to, moveLength, zone) {
    this.zone = zone;
    this.from = new Vector(...from);
    this.to = new Vector(...to);
    this.lastKey = 0;
    this.completed = false;
    this.direction = 1;
    if (this.zone?.engine?.audioSystem && this.sprite?.zip?.file) {
      const soundPath = this.sprite.patrolSound ?? 'sewer-beat.mp3';
      const entry = this.sprite.zip.file(soundPath);
      if (entry) {
        try {
          const buf = await entry.async('arraybuffer');
          await this.zone.engine.audioSystem.decodeFromArrayBuffer(soundPath, buf);
          this._audioTrackId = await this.zone.engine.audioSystem.play(
            this.zone.engine.audioSystem.bufferCache.get(soundPath),
            { channel: 'ambient', loop: true }
          );
        } catch {
          // Fallback to legacy AudioLoader
        }
      }
    } else {
      this.audio = await this.zone.engine.resourceManager.audioLoader.loadFromZip(
        this.sprite.zip,
        this.sprite.patrolSound ?? 'sewer-beat.mp3',
        true
      );
    }
    // Determine Path to Walk
    [this.hasMoves, this.moveList] = this.sprite.zone.world.pathFind(from, to);
    if (!this.hasMoves) {
      this.completed = true; // no path - do not patrol
    }
    this.moveIndex = 1; // holds index position
    this.moveLength = moveLength; // length of time per move

    if (this.zone.audio) this.zone.audio.pauseAudio();
    if (this.audio) this.audio.playAudio();
  },
  /**
   * Stops patrol audio.
   */
  _stopPatrolAudio: function () {
    if (this._audioTrackId && this.zone?.engine?.audioSystem?.stop) {
      this.zone.engine.audioSystem.stop(this._audioTrackId);
      this._audioTrackId = null;
    }
    if (this.audio) this.audio.pauseAudio();
    if (this.zone?.audio) this.zone.audio.playAudio();
  },
  /**
   * Advances by one tick.
   * @param {number} time - Time.
   * @returns {*}
   */
  tick: function (time) {
    if (!this.loaded) return;
    this.checkInput(time);
    let endTime = this.startTime + this.moveLength;
    if (time > endTime) {
      let move = this.moveList[this.moveIndex];
      if (this.moveList.length > 2) {
        // last position (for facing)
        let last =
          this.moveIndex === 0
            ? this.moveList[this.moveIndex + 1]
            : this.moveIndex + 1 >= this.moveList.length
              ? this.moveList[this.moveList.length - 1]
              : this.moveList[this.moveIndex - 1];
        let facing = Direction.fromOffset([
          Math.round(move[0] - last[0]),
          Math.round(move[1] - last[1]),
        ]);
        // Check for zone change
        if (!this.sprite.zone.isInZone(move[0], move[1])) {
          let zone = this.sprite.zone.world.zoneContaining(move[0], move[1]);
          if (
            !zone ||
            !zone.loaded ||
            !zone.isWalkable(move[0], move[1], Direction.reverse(facing))
          ) {
            this.currentAction = this.sprite.faceDir(facing);
          } else {
            this.currentAction = new ActionLoader(
              this.sprite.engine,
              'changezone',
              [this.sprite.zone.id, this.sprite.pos.toArray(), zone.id, move, this.moveLength],
              this.sprite
            );
          }
        } else {
          // Load Next move
          this.currentAction = new ActionLoader(
            this.sprite.engine,
            'move',
            [last, move, this.moveLength, this.zone],
            this.sprite
          );
        }

        if (this.sprite.facing !== facing) {
          this.currentAction = this.sprite.faceDir(facing);
        }

        if (this.currentAction) {
          this.currentAction.facing = facing;
          this.sprite.addAction(Promise.resolve(this.currentAction)).then(() => {});
        }
      }
      // stop when done
      if (this.moveIndex + this.direction >= this.moveList.length) {
        this.direction *= -1;
        this.completed = true;
        this._stopPatrolAudio();
      }
      this.moveIndex += this.direction;
      this.startTime = time;
    }
    return this.completed; // loop
  },
  /**
   * Handle Keyboard.
   * @param {number} time - Time.
   * @returns {null}
   */
  checkInput: function (time) {
    if (time > this.lastKey + Math.max(this.moveLength, 200)) {
      const kb = this.sprite.engine.inputManager?.keyboard;
      if (kb?.lastPressed?.('q') === 'q') {
        this._stopPatrolAudio();
        this.completed = true; // toggle
      }
      this.lastKey = performance.now();
      return null;
    }
  },
};
