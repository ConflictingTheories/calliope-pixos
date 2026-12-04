// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resolveZoneExtensions } from '../src/engine/core/scene/zone.js';

describe('resolveZoneExtensions', () => {
  it('preserves declared map and cell extension order when reads finish out of order', async () => {
    const files = {
      'maps/first/map.json': { sprites: [{ id: 'first' }] },
      'maps/second/map.json': { sprites: [{ id: 'second' }] },
      'maps/first/cells.json': { cells: [['first']] },
      'maps/second/cells.json': { cells: [['second']] },
    };
    const zip = {
      file: filePath => ({
        async: async () => {
          await new Promise(resolve => setTimeout(resolve, filePath.includes('first') ? 10 : 0));
          return JSON.stringify(files[filePath]);
        },
      }),
    };

    const { zoneJson, cellJson } = await resolveZoneExtensions(
      { extends: ['first', 'second'], bounds: [0, 0, 1, 2] },
      { extends: ['first', 'second'], cells: [['current']] },
      zip
    );

    expect(zoneJson.sprites.map(sprite => sprite.id)).toEqual(['first', 'second']);
    expect(cellJson).toEqual([['first'], ['second'], ['current']]);
  });
});
