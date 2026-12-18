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
   * @param {string} path - Path.
   * @returns {string}
   */
  packageRequestUrl: path => `${Resources.basePath}/${String(path).replace(/^\/+/, '')}`,
  /**
   * @param {string} src - Src.
   */
  textureRequestUrl: src => {
    if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(src) || /^(?:data|blob):/i.test(src)) return src;
    if (src.startsWith('/')) return src;
    const path = src.startsWith('textures/') ? src : `textures/${src}`;
    return Resources.packageRequestUrl(path);
  },
  /**
   * @param {string} src - Src.
   */
  audioRequestUrl: src => {
    if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(src) || /^(?:data|blob):/i.test(src)) return src;
    if (src.startsWith('/')) return src;
    const path = src.startsWith('audio/') ? src : `audio/${src}`;
    return Resources.packageRequestUrl(path);
  },
  /**
   * @param {string} id - ID.
   * @returns {string}
   */
  tilesetRequestUrl: id => `${Resources.basePath}/tilesets/${id}/tileset.json`,
  /**
   * @param {string} id - ID.
   * @returns {string}
   */
  zoneRequestUrl: id => `${Resources.basePath}/maps/${id}/map.json`,
  /**
   * @param {string} id - ID.
   * @returns {string}
   */
  cellsRequestUrl: id => `${Resources.basePath}/maps/${id}/cells.json`,
  /**
   * @param {*} art - Art.
   * @returns {string}
   */
  artResourceUrl: art => `${Resources.basePath}/art/${art}`,
};

export default Resources;
