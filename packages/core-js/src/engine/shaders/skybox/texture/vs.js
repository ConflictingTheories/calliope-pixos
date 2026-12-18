/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Executes vs.
 * @returns {string}
 */
export default function vs() {
  return `
  attribute vec4 aPosition;
  varying vec4 vPosition;
  void main() {
    vPosition = aPosition;
    gl_Position = aPosition;
  }
`;
}
