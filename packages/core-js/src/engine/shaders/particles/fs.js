/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export default function () {
  return `
    precision mediump float;

    varying vec2 vTextureCoord;
    varying vec3 vColor;
    varying float vAlpha;

    void main(void) {
      // Soft circular falloff without sqrt() or discard (preserves TBDR tile HSR)
      vec2 center = vTextureCoord - vec2(0.5);
      float d2 = dot(center, center);
      float softEdge = 1.0 - smoothstep(0.0, 0.25, d2);
      float alpha = softEdge * vAlpha;
      vec3 glowColor = vColor * (1.0 + softEdge * 0.5);
      gl_FragColor = vec4(glowColor, alpha);
    }
  `;
}
