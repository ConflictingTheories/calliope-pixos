/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Lossless Aseprite JSON + Sprite Sheet importer for PixoSpritz.
 * Supports both Hash (`frames: { "hero 0.ase": { frame, duration } }`) and
 * Array (`frames: [{ filename, frame, duration }]`) Aseprite JSON export formats,
 * preserving `meta.frameTags` as named PixoSpritz animations.
 * @param {string} name - Name.
 * @param {string} [fallback] - Fallback.
 * @returns {string}
 */

function slugify(name, fallback = 'aseprite_sprite') {
  const s = String(name || '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

/**
 * Imports an Aseprite JSON metadata file into a PixoSpritz `sprites/<id>.json` definition.
 * @param {object|string} aseJsonInput
 * @param {{ spriteId?: string, texturePath?: string }} [options]
 * @returns {{ spriteId: string, spriteJson: object, files: Record<string, string>, summary: object }}
 */
export function importAsepriteSprite(aseJsonInput, options = {}) {
  const doc = typeof aseJsonInput === 'string' ? JSON.parse(aseJsonInput) : aseJsonInput;
  if (!doc || typeof doc !== 'object' || !doc.frames) {
    throw new Error('Invalid Aseprite JSON: expected an object with a "frames" field.');
  }

  const meta = doc.meta || {};
  const imageName = String(meta.image || 'sprite.png')
    .split('/')
    .pop();
  const spriteId = slugify(options.spriteId || imageName, 'aseprite_sprite');
  const texturePath = options.texturePath || `textures/sprites/${imageName}`;

  // Normalize frames (supports both Array and Hash export modes)
  const rawFrames = Array.isArray(doc.frames)
    ? doc.frames
    : Object.entries(doc.frames).map(([filename, data]) => ({ filename, ...data }));

  if (rawFrames.length === 0) {
    throw new Error('Aseprite JSON contains zero frames.');
  }

  const firstRect = rawFrames[0].frame || { x: 0, y: 0, w: 32, h: 32 };
  const tileW = Number(firstRect.w) || 32;
  const tileH = Number(firstRect.h) || 32;
  const sheetW = Number(meta.size?.w) || tileW * rawFrames.length;
  const sheetH = Number(meta.size?.h) || tileH;

  const animations = {};
  const frameTags = Array.isArray(meta.frameTags) ? meta.frameTags : [];

  const buildTagFrames = (fromIdx, toIdx, direction = 'forward') => {
    const slice = [];
    for (let i = fromIdx; i <= toIdx && i < rawFrames.length; i++) {
      const f = rawFrames[i];
      slice.push([f.frame?.x ?? 0, f.frame?.y ?? 0]);
    }
    if (direction === 'reverse') slice.reverse();
    else if (direction === 'pingpong' && slice.length > 2) {
      const back = slice.slice(1, -1).reverse();
      slice.push(...back);
    }
    return slice;
  };

  if (frameTags.length > 0) {
    for (const tag of frameTags) {
      const tagName = slugify(tag.name || 'anim', 'anim');
      const from = Math.max(0, Number(tag.from) || 0);
      const parsedTo = Number(tag.to);
      const to = Math.min(rawFrames.length - 1, Number.isFinite(parsedTo) ? parsedTo : from);
      const coords = buildTagFrames(from, to, tag.direction || 'forward');
      const avgDur =
        Math.round(
          rawFrames.slice(from, to + 1).reduce((acc, f) => acc + (Number(f.duration) || 120), 0) /
            Math.max(1, to - from + 1)
        ) || 120;

      animations[tagName] = {
        frameTime: avgDur,
        loop: true,
        direction: tag.direction || 'forward',
        frames: {
          S: coords,
          N: coords,
          E: coords,
          W: coords,
        },
      };
    }
  } else {
    const coords = rawFrames.map(f => [f.frame?.x ?? 0, f.frame?.y ?? 0]);
    const avgDur =
      Math.round(
        rawFrames.reduce((acc, f) => acc + (Number(f.duration) || 120), 0) / rawFrames.length
      ) || 120;
    animations.idle = {
      frameTime: avgDur,
      loop: true,
      frames: { S: coords, N: coords, E: coords, W: coords },
    };
  }

  const defaultAnimation = animations.idle ? 'idle' : Object.keys(animations)[0] || 'idle';
  const defaultFrames = animations[defaultAnimation].frames;

  const spriteJson = {
    id: spriteId,
    src: texturePath,
    sheetSize: [sheetW, sheetH],
    tileSize: [tileW, tileH],
    defaultAnimation,
    animations,
    frames: defaultFrames,
  };

  return {
    spriteId,
    spriteJson,
    files: {
      [`sprites/${spriteId}.json`]: JSON.stringify(spriteJson, null, 2),
    },
    summary: {
      spriteId,
      frameCount: rawFrames.length,
      animations: Object.keys(animations),
      tileSize: [tileW, tileH],
      sheetSize: [sheetW, sheetH],
    },
  };
}

export default { importAsepriteSprite };
