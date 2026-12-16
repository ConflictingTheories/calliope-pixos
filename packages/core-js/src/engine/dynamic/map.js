/*                                                 *\
** ----------------------------------------------- **
**             Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2021 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { Direction } from '@Engine/utils/enums.js';
import { Vector } from '@Engine/utils/math/vector.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { debug } from '@Engine/utils/debug-logger.js';

/**
 * Loads map information from JSON, cells, and zip data.
 * @param {{ sprites?: any, scenes?: any, scripts?: any, objects?: any, [key: string]: any }} json - The JSON configuration.
 * @param {Array|string} cells - The cells data.
 * @param {JSZip} zip - The zip file data.
 * @param {Array} heights - Optional heights data for tile elevation.
 * @returns {Promise<Record<string, any>>} The loaded map data.
 */
export async function loadMap(json, cells, zip, heights = null) {
  debug('Map', 'loading map....');
  if (heights) {
    debug('Map', 'Using heights data:', heights.length, 'rows');
  }

  // read sprites & handle functions
  let $sprites =
    typeof json.sprites === 'string'
      ? json.sprites
      : (json.sprites ?? []).map(sprite => {
          return {
            ...sprite,
            id: sprite.id,
            type: sprite.type,
            pos: new Vector(...sprite.pos),
            facing: Direction.normalize
              ? Direction.normalize(sprite.facing)
              : (Direction[sprite.facing] ?? sprite.facing),
            zones: sprite.zones ?? null,
          };
        });

  let $scenes = (json.scenes ?? []).map(scene => {
    return {
      id: scene.id,
      actions: scene.actions.map(action => {
        if (action.trigger) {
          return { trigger: action.trigger, scope: this };
        } else {
          return {
            sprite: action.sprite,
            action: action.action,
            args: action.args,
            scope: this,
          };
        }
      }),
      scope: this,
    };
  });

  let $scripts = (
    await Promise.all(
      (json.scripts ?? []).map(async script => {
        // Lua Scripting
        try {
          let luaScript = null;
          const candidates = [`triggers/${script.trigger}.pxs`, `scripts/${script.trigger}.pxs`];
          for (const candidate of candidates) {
            try {
              const file = zip.file(candidate);
              if (file && typeof file.async === 'function') {
                const text = await file.async('string');
                if (text != null) {
                  luaScript = text;
                  break;
                }
              }
            } catch {
              // RemotePackage may throw on missing candidate; try next
            }
          }
          if (!luaScript) return null;
          debug('Map', 'lua script', luaScript);

          // defer execution of lua until trigger is called
          let result = (_this => {
            let interpreter = new PixoScriptInterpreter(_this.engine);
            interpreter.setScope({ _this, zone: this, subject: _this });
            interpreter.initLibrary();
            interpreter.run('print("hello world lua - zone")');
            return {
              id: script.id,
              trigger: async () => {
                debug('Map', 'running actual trigger');
                return interpreter.run(luaScript);
              },
            };
          }).bind(this)(this);
          debug('Map', 'zone trigger Lua eval response', result);

          return result;
        } catch (e) {
          console.error(e);
          return null;
        }
      })
    )
  ).filter(Boolean);

  let $objects = (json.objects ?? []).map(object => {
    const rawUseScale = object.useScale;
    const useScaleVec = Array.isArray(rawUseScale)
      ? new Vector(...rawUseScale)
      : typeof rawUseScale === 'number'
        ? new Vector(rawUseScale, rawUseScale, rawUseScale)
        : null;
    const rawScale = object.scale;
    const scaleArr = Array.isArray(rawScale)
      ? [Number(rawScale[0] ?? 1), Number(rawScale[1] ?? 1), Number(rawScale[2] ?? 1)]
      : typeof rawScale === 'number'
        ? [rawScale, rawScale, rawScale]
        : null;
    return {
      ...object,
      id: object.id,
      type: object.type,
      mtl: object.mtl,
      ...(scaleArr ? { scale: scaleArr } : {}),
      ...(useScaleVec ? { useScale: useScaleVec } : {}),
      pos: object.pos ? new Vector(...object.pos) : null,
      rotation: object.rotation ? new Vector(...object.rotation) : null,
    };
  });

  return {
    // size of map
    bounds: json.bounds,
    // Determines the tileset to load
    tileset: json.tileset,
    // (0,0) -> (17,19) (X, Y) (20 Rows x 17 Column)
    cells: cells,
    // Heights data for each cell (optional)
    heights: heights,
    // Sprites and Objects to be Loaded in the Scene & their Starting Points (includes effect tiles)
    sprites: $sprites,
    // Scenes + Scenarios
    scenes: $scenes,
    // Scripts / Triggers for the Zone
    scripts: $scripts,
    // objects // 3d
    objects: $objects,
    // lights
    lights: json.lights,
    // atmosphere (sun, sky/ground ambient, fog, rimLight)
    atmosphere: json.atmosphere ?? null,
    // persistent zone particle emitters
    emitters: json.emitters ?? null,
    // zone portals metadata
    portals: json.portals ?? null,
    // select Trigger
    selectTrigger: json.selectTrigger,
  };
}

/**
 * Generates map cells from a tileset.
 * @param {Array|string} cells - The cells data.
 * @param {Object} Tileset - The tileset mapping.
 * @returns {Array|string} The generated cells.
 */
export function dynamicCells(cells, Tileset) {
  // handle cells generator
  if (typeof cells === 'string') {
    return cells;
  }

  // Guard: Check if Tileset is valid
  if (!Tileset || typeof Tileset !== 'object') {
    console.error(
      '[dynamicCells] Tileset is undefined or invalid - tiles.json may be missing from tileset'
    );
    return [];
  }

  let result = [];
  let missingTiles = new Set();

  // Unwrap { cells: [...] } wrapper format
  let rawCells = cells;
  if (rawCells && !Array.isArray(rawCells) && Array.isArray(rawCells.cells)) {
    rawCells = rawCells.cells;
  }
  if (!Array.isArray(rawCells)) {
    console.warn('[dynamicCells] Expected cells array, got:', typeof rawCells);
    return [];
  }

  // Handle flat tuple array: [[height, tileKey, geoFlags], ...]
  const isFlatTupleArray =
    rawCells.length > 0 &&
    Array.isArray(rawCells[0]) &&
    rawCells[0].length === 3 &&
    typeof rawCells[0][0] === 'number' &&
    typeof rawCells[0][1] === 'string';

  if (isFlatTupleArray) {
    rawCells.forEach((cellTuple, idx) => {
      const tileKey = cellTuple[1];
      const tileData = Tileset[tileKey];
      if (!tileData) {
        missingTiles.add(tileKey);
        result[idx] = ['FLAT_ALL', 'FLOOR', 0];
      } else {
        result[idx] = tileData;
      }
    });
  } else {
    rawCells.forEach((row, i) => {
      if (!Array.isArray(row)) return;
      let len = row.length;
      row.forEach((cell, j) => {
        const tileKey = Array.isArray(cell) ? cell[1] : cell;
        const tileData = Tileset[tileKey];
        if (!tileData) {
          missingTiles.add(tileKey);
          // Provide a fallback empty tile
          result[i * len + j] = ['FLAT_ALL', 'FLOOR', 0];
        } else {
          result[i * len + j] = tileData;
        }
      });
    });
  }

  // Log missing tiles once
  if (missingTiles.size > 0) {
    console.warn('[dynamicCells] Missing tile definitions:', Array.from(missingTiles).join(', '));
  }

  return result;
}
