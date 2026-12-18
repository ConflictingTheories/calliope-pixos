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
