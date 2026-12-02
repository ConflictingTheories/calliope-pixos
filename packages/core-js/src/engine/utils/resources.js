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

const Resources = {
  basePath: '/pixospritz',
  setBasePath: path => {
    Resources.basePath = path.replace(/\/$/, '');
  },
  packageRequestUrl: path =>
    `${Resources.basePath}/${String(path).replace(/^\/+/, '')}`,
  textureRequestUrl: src => {
    if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(src) || /^(?:data|blob):/i.test(src)) return src;
    if (src.startsWith('/')) return src;
    const path = src.startsWith('textures/') ? src : `textures/${src}`;
    return Resources.packageRequestUrl(path);
  },
  audioRequestUrl: src => {
    if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(src) || /^(?:data|blob):/i.test(src)) return src;
    if (src.startsWith('/')) return src;
    const path = src.startsWith('audio/') ? src : `audio/${src}`;
    return Resources.packageRequestUrl(path);
  },
  tilesetRequestUrl: id => `${Resources.basePath}/tilesets/${id}/tileset.json`,
  zoneRequestUrl: id => `${Resources.basePath}/maps/${id}/map.json`,
  cellsRequestUrl: id => `${Resources.basePath}/maps/${id}/cells.json`,
  artResourceUrl: art => `${Resources.basePath}/art/${art}`,
};

export default Resources;
