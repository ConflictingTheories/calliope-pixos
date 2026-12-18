/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

const Resources = {
  basePath: '/pixospritz',
  /**
   * Sets base path.
   * @param {string} path - Path.
   */
  setBasePath: path => {
    Resources.basePath = path.replace(/\/$/, '');
  },
  /**
   * Handles package request URL.
   * @param {string} path - Path.
   * @returns {string}
   */
  packageRequestUrl: path => `${Resources.basePath}/${String(path).replace(/^\/+/, '')}`,
  /**
   * Handles texture request URL.
   * @param {string} src - Src.
   */
  textureRequestUrl: src => {
    if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(src) || /^(?:data|blob):/i.test(src)) return src;
    if (src.startsWith('/')) return src;
    const path = src.startsWith('textures/') ? src : `textures/${src}`;
    return Resources.packageRequestUrl(path);
  },
  /**
   * Handles audio request URL.
   * @param {string} src - Src.
   */
  audioRequestUrl: src => {
    if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(src) || /^(?:data|blob):/i.test(src)) return src;
    if (src.startsWith('/')) return src;
    const path = src.startsWith('audio/') ? src : `audio/${src}`;
    return Resources.packageRequestUrl(path);
  },
  /**
   * Handles tileset request URL.
   * @param {string} id - ID.
   * @returns {string}
   */
  tilesetRequestUrl: id => `${Resources.basePath}/tilesets/${id}/tileset.json`,
  /**
   * Handles zone request URL.
   * @param {string} id - ID.
   * @returns {string}
   */
  zoneRequestUrl: id => `${Resources.basePath}/maps/${id}/map.json`,
  /**
   * Handles cells request URL.
   * @param {string} id - ID.
   * @returns {string}
   */
  cellsRequestUrl: id => `${Resources.basePath}/maps/${id}/cells.json`,
  /**
   * Handles art resource URL.
   * @param {*} art - Art.
   * @returns {string}
   */
  artResourceUrl: art => `${Resources.basePath}/art/${art}`,
};

export default Resources;
