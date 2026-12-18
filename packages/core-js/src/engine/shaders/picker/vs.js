/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * referenced from https://webgl2fundamentals.org/webgl/lessons/webgl-picking.html
 * @returns {string}
 */
export default function vs() {
  return `
    attribute vec3 aVertexPosition;
    attribute vec2 aTextureCoord;
    
    uniform mat4 uModelMatrix;
    uniform mat4 uViewMatrix;
    uniform mat4 uProjectionMatrix;
  
    varying vec4 vWorldVertex;
    varying vec4 vPosition;
    varying vec2 vTextureCoord;

    uniform vec3 u_scale;
    
    void main() {
        // Multiply the position by the matrix.
        vec3 scaledPosition = aVertexPosition * u_scale;
        vTextureCoord = aTextureCoord;
        
        vWorldVertex = uModelMatrix * vec4(aVertexPosition, 1.0);
        vPosition = uModelMatrix * vec4(scaledPosition, 1.0);

        gl_Position = uProjectionMatrix * uViewMatrix * vPosition;
    }
  `;
}
