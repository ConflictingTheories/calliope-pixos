/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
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
 * Initializes attribute and uniform locations for the shadow depth pass program.
 * Called with `this` bound to RenderManager.
 * @param {WebGLProgram} shaderProgram
 * @returns {WebGLProgram}
 */
export default function init(shaderProgram) {
  const { gl } = this.engine;
  const self = this;

  shaderProgram.aVertexPosition = gl.getAttribLocation(shaderProgram, 'aVertexPosition');
  shaderProgram.aTextureCoord = gl.getAttribLocation(shaderProgram, 'aTextureCoord');

  shaderProgram.mMatrixUniform = gl.getUniformLocation(shaderProgram, 'uModelMatrix');
  shaderProgram.lightSpaceMatrixUniform = gl.getUniformLocation(shaderProgram, 'uLightSpaceMatrix');
  shaderProgram.scale = gl.getUniformLocation(shaderProgram, 'u_scale');
  shaderProgram.useSampler = gl.getUniformLocation(shaderProgram, 'useSampler');
  shaderProgram.alphaCutoff = gl.getUniformLocation(shaderProgram, 'uAlphaCutoff');
  shaderProgram.samplerUniform = gl.getUniformLocation(shaderProgram, 'uSampler');

  shaderProgram.setMatrixUniforms = ({
    scale = null,
    sampler = 0.0,
    alphaCutoff = 0.15,
  } = {}) => {
    const sm = self.shadowManager;
    if (shaderProgram.mMatrixUniform) {
      gl.uniformMatrix4fv(shaderProgram.mMatrixUniform, false, self.uModelMat);
    }
    if (shaderProgram.lightSpaceMatrixUniform && sm?.lightSpaceMatrix) {
      gl.uniformMatrix4fv(shaderProgram.lightSpaceMatrixUniform, false, sm.lightSpaceMatrix);
    }
    if (shaderProgram.scale) {
      const scaleArr = scale
        ? typeof scale.toArray === 'function'
          ? scale.toArray()
          : scale
        : self.scale.toArray();
      gl.uniform3fv(shaderProgram.scale, scaleArr);
    }
    if (shaderProgram.useSampler) {
      gl.uniform1f(shaderProgram.useSampler, sampler);
    }
    if (shaderProgram.alphaCutoff) {
      gl.uniform1f(shaderProgram.alphaCutoff, alphaCutoff);
    }
    if (shaderProgram.samplerUniform) {
      gl.uniform1i(shaderProgram.samplerUniform, 0);
    }
  };

  return shaderProgram;
}
