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

import { translate, rotate } from '@Engine/utils/math/matrix4.js';
import DynamicSprite from '@Engine/dynamic/sprite.js';
import { degToRad } from '../utils/math/vector.js';
import { Direction } from '@Engine/utils/enums.js';

/**
 * DynamicAnimatedTile - A dynamic tile with animation capabilities.
 */
export default class DynamicAnimatedTile extends DynamicSprite {
  /**
   * Creates an instance of DynamicAnimatedTile.
   * @param {GLEngine} engine - The game engine instance.
   * @param {Object} json - The JSON configuration.
   * @param {Object} zip - The zip file data.
   */
  constructor(engine, json, zip) {
    // Initialize Sprite
    super(engine, json, zip);
  }

  /**
   * Initializes the animated tile, setting up framerate.
   */
  init = () => {
    // Initialize timing variables for animation loop
    this.lastTime = 0;
    this.accumTime = 0;
    // frameTime = milliseconds per frame. Default: 100ms = 10 FPS
    this.frameTime = this.json.frameTime ?? 100;
    // triggerTime = delay before first animation loop starts
    if (this.json.randomJitter) {
      this.triggerTime = this.json.triggerTime + Math.floor(Math.random() * this.json.randomJitter);
    } else {
      this.triggerTime = this.json.triggerTime ?? 1000; // Default: 1 second
    }
  };

  /**
   * Updates the tile each frame.
   * @param {number} time - The current time.
   */
  tick = time => {
    if (this.lastTime === 0) {
      this.lastTime = time;
      return;
    }
    // wait enough time
    this.accumTime += time - this.lastTime;
    if (
      this.accumTime < this.frameTime ||
      (this.animFrame === 0 && this.accumTime < this.triggerTime)
    ) {
      this.lastTime = time;
      return;
    }

    // Get the frame count for current facing direction
    const sequence = Direction.spriteSequence(
      this.facing,
      this.engine.renderManager.camera.cameraDir
    );
    const frames = this.frames[sequence] ?? this.frames['N'];
    const maxFrame = frames.length - 1;

    // reset animation
    if (this.animFrame >= maxFrame) {
      this.setFrame(0);
      this.triggerTime = 2000 + Math.floor(Math.random() * 4000);
    } else {
      this.setFrame(this.animFrame + 1);
    }
    this.accumTime = 0;
    this.lastTime = time;
  };

  /**
   * Draws the tile frame.
   * @param {GLEngine} engine - The game engine instance.
   */
  draw = engine => {
    if (!this.loaded) return;
    const rm = engine.renderManager;
    const isPickerPass = rm.isPickerPass;
    const isShadowPass = Boolean(rm.isShadowPass);

    if (
      isShadowPass &&
      (this.castShadow === false || rm.shadowManager?.config?.castFromTerrain === false)
    ) {
      return;
    }

    rm.mvPushMatrix();
    translate(rm.uModelMat, rm.uModelMat, this.pos.toArray());
    // Lie flat on the ground
    translate(
      rm.uModelMat,
      rm.uModelMat,
      (this.drawOffset[rm.camera.cameraDir] ?? this.drawOffset['N']).toArray()
    );
    rotate(rm.uModelMat, rm.uModelMat, degToRad(90), [1, 0, 0]);

    const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;
    const pickerProg = isPickerPass ? rm.effectPrograms?.['picker'] : null;
    const activeProg = shadowProg || pickerProg || rm.shaderProgram;
    const posAttr =
      activeProg && activeProg.aVertexPosition >= 0
        ? activeProg.aVertexPosition
        : rm.shaderProgram.aVertexPosition;
    const texAttr =
      activeProg && activeProg.aTextureCoord >= 0
        ? activeProg.aTextureCoord
        : rm.shaderProgram.aTextureCoord;
    rm.bindBuffer(this.vertexPosBuf, posAttr);
    if (!isPickerPass && texAttr >= 0) {
      rm.bindBuffer(this.vertexTexBuf, texAttr);
    }
    this.texture.attach();

    // Draw - set uniforms based on render pass
    if (isShadowPass && shadowProg) {
      shadowProg.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.15 });
    } else if (isPickerPass) {
      rm.effectPrograms['picker'].setMatrixUniforms({ id: this.getPickingId() });
    } else {
      rm.shaderProgram.setMatrixUniforms({
        id: this.getPickingId(),
        receiveShadow: this.receiveShadow !== false,
      });
    }
    engine.gl.drawArrays(engine.gl.TRIANGLES, 0, this.vertexPosBuf.numItems);
    rm.mvPopMatrix();
  };
}
