/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * referenced from https://webgl2fundamentals.org/webgl/lessons/webgl-picking.html
 * @returns {string}
 */
export default function fs() {
  return `
    precision highp float;
    
    uniform vec4 u_id;
    uniform float useSampler;
    uniform sampler2D uSampler;

    varying vec2 vTextureCoord;

    void main() {
        if(useSampler == 1.0) { // sampler
            vec4 texelColors = texture2D(uSampler, vTextureCoord);
            if (texelColors.a < 0.5) discard;
            gl_FragColor = vec4(vec3(u_id), 1.0);
        } else {
            gl_FragColor = vec4(vec3(u_id), 1.0);
        }
    }
  `;
}
