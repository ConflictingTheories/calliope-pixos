/*
 * ---------------------------------------------------------------
 *      PixoSpritz – Editor – mapDocument tests (P3-01)
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Golden maps round-trip; malformed cells produce typed issues.
 */

import { describe, it, expect } from 'vitest';
import {
  emptyMap,
  parseMapDocument,
  attachSidecars,
  normalizeMapDocument,
  validateMapDocument,
  serializeMapDocument,
  buildMapSaveDocument,
  mergeMapPortalsIntoSprites,
  normalizeLight,
  normalizeDecal,
  rgbToHex,
} from '../mapDocument.js';

const GOLDEN = {
  tileset: 'dungeon',
  width: 3,
  height: 2,
  sprites: [{ id: 'hero', x: 1, y: 1 }],
  objects: [],
  cells: [
    [1, 2, 3],
    [4, 5, 6],
  ],
  heights: [
    [0, 0, 1],
    [0, 1, 1],
  ],
};

describe('mapDocument', () => {
  it('round-trips a golden map through the three-file layout', () => {
    const doc = parseMapDocument(JSON.stringify(GOLDEN));
    expect(validateMapDocument(doc)).toEqual([]);
    const files = serializeMapDocument(doc);
    expect(Object.keys(files).sort()).toEqual([
      'attributes',
      'cells.json',
      'heights.json',
      'map.json',
    ]);

    // Reassemble as the app shell does and compare.
    const reassembled = attachSidecars(parseMapDocument(files['map.json']), {
      cellsJson: files['cells.json'],
      heightsJson: files['heights.json'],
    });
    expect(reassembled.cells).toEqual(GOLDEN.cells);
    expect(reassembled.heights).toEqual(GOLDEN.heights);
    expect(reassembled.meta.tileset).toBe('dungeon');
    expect(reassembled.meta.sprites).toHaveLength(1);
  });

  it('accepts the legacy bare-array form', () => {
    const doc = parseMapDocument([
      [1, 2],
      [3, 4],
    ]);
    expect(doc.cells).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(doc.meta.width).toBe(2);
  });

  it('normalizes ragged rows to rectangular grids', () => {
    const doc = normalizeMapDocument({ ...emptyMap(), cells: [[1, 2, 3], [4]] });
    expect(doc.cells[1]).toEqual([4, 0, 0]);
  });

  it('reports typed issues for malformed cells without throwing', () => {
    const doc = parseMapDocument(JSON.stringify({ cells: [[1, undefined], 'nope'] }));
    const issues = validateMapDocument(doc);
    expect(issues.some(i => i.code === 'malformed-row')).toBe(true);
    // Note: functions can't survive JSON.stringify (become null), so pass the object directly
    const badCell = parseMapDocument({ cells: [[() => {}]] });
    expect(validateMapDocument(badCell).some(i => i.code === 'malformed-cell')).toBe(true);
  });

  it('flags invalid JSON as a typed parse issue', () => {
    const doc = parseMapDocument('{oops');
    expect(validateMapDocument(doc).some(i => i.code === 'parse-error')).toBe(true);
  });

  it('warns on heights/cells dimension mismatch', () => {
    const doc = parseMapDocument(JSON.stringify({ cells: [[1, 2]], heights: [[1]] }));
    // normalizeMapDocument repairs heights; construct mismatch post-normalization
    doc.heights = [[1, 2, 3]];
    expect(validateMapDocument(doc).some(i => i.code === 'heights-mismatch')).toBe(true);
  });

  it('attaches sidecars and reports corrupt ones', () => {
    const doc = attachSidecars(parseMapDocument('{"tileset":"t"}'), {
      cellsJson: '[[9]]',
      heightsJson: 'nope',
    });
    expect(doc.cells).toEqual([[9]]);
    expect(validateMapDocument(doc).every(i => i.severity !== 'error')).toBe(true);
    expect(doc.meta.heightsParseError).toBe('invalid heights.json');
  });

  it('preserves [1,1,1] normalized white light color in normalizeLight and rgbToHex', () => {
    expect(normalizeLight({ id: 'sun', color: [1, 1, 1] }).color).toEqual([255, 255, 255]);
    expect(normalizeLight({ id: 'red', color: [1, 0, 0] }).color).toEqual([255, 0, 0]);
    expect(normalizeLight({ id: 'black', color: [0, 0, 0] }).color).toEqual([0, 0, 0]);
    expect(normalizeLight({ id: 'warm', color: [255, 180, 90] }).color).toEqual([255, 180, 90]);
    expect(rgbToHex([1, 1, 1])).toBe('#ffffff');
    expect(rgbToHex([1, 0, 0])).toBe('#ff0000');
    expect(rgbToHex([0, 0, 0])).toBe('#000000');
    expect(rgbToHex([255, 128, 0])).toBe('#ff8000');
  });

  it('preserves triggerVolumes through buildMapSaveDocument', () => {
    const triggerVolumes = [
      {
        id: 'ambush',
        shape: 'aabb',
        min: [2, 2, 0],
        max: [5, 5, 2],
        onEnter: 'scripts/ambush.pxs',
      },
    ];
    const saved = buildMapSaveDocument({ tileset: 'dungeon', triggerVolumes }, { cells: [[1]] });
    expect(saved.triggerVolumes).toEqual(triggerVolumes);
  });

  it('round-trips map.portals[] + atmosphere + postProcessing without injecting fake portal sprites', () => {
    const mapJson = {
      tileset: 'yuletide',
      bounds: [12, 12],
      sprites: [{ id: 'santa', type: 'npc_santa', pos: [4, 4, 0] }],
      portals: [
        {
          id: 'to_workshop',
          pos: [9, 2, 1],
          targetMap: 'santas_workshop',
          targetPortal: 'from_square',
          label: 'Workshop',
        },
      ],
      atmosphere: { preset: 'dusk', sunIntensity: 0.7 },
      postProcessing: { bloom: { enabled: true, intensity: 0.35 } },
    };

    const editorSprites = mergeMapPortalsIntoSprites(mapJson);
    expect(editorSprites).toHaveLength(2);
    expect(editorSprites[1]._fromMapPortals).toBe(true);
    expect(editorSprites[1].targetMap).toBe('santas_workshop');

    // Simulate editing atmosphere & postProcessing and saving
    const editedMeta = {
      ...mapJson,
      atmosphere: { preset: 'night', fogDensity: 0.4, sunIntensity: 0.2 },
      postProcessing: {
        bloom: { enabled: true, intensity: 0.5 },
        ssao: { enabled: true, intensity: 0.4 },
      },
    };
    const saved = buildMapSaveDocument(editedMeta, {
      cells: [['FLOOR']],
      sprites: editorSprites,
    });

    // No nonexistent `type: "portal"` sprite leaked into sprites[]
    expect(saved.sprites).toHaveLength(1);
    expect(saved.sprites[0].id).toBe('santa');
    expect(saved.sprites.some(s => s.type === 'portal')).toBe(false);
    // Original portal metadata preserved intact
    expect(saved.portals).toHaveLength(1);
    expect(saved.portals[0].id).toBe('to_workshop');
    expect(saved.portals[0].targetMap).toBe('santas_workshop');
    expect(saved.portals[0].targetPortal).toBe('from_square');
    // Atmosphere and postProcessing edits survived
    expect(saved.atmosphere).toEqual(editedMeta.atmosphere);
    expect(saved.postProcessing).toEqual(editedMeta.postProcessing);
  });

  it('normalizes and round-trips declarative ground decals[] through buildMapSaveDocument', () => {
    const normalized = normalizeDecal(
      { shape: 'puddle', pos: [4, 5, 0], size: 2.5, color: [51, 102, 255], wetness: 0.9 },
      0
    );
    expect(normalized.id).toBe('decal_1');
    expect(normalized.shape).toBe('puddle');
    expect(normalized.color[0]).toBeCloseTo(0.2, 2);
    expect(normalized.color[2]).toBeCloseTo(1, 2);
    expect(normalized.wetness).toBe(0.9);

    const saved = buildMapSaveDocument(
      { tileset: 'dungeon', decals: [normalized] },
      { cells: [[1]] }
    );
    expect(saved.decals).toHaveLength(1);
    expect(saved.decals[0].shape).toBe('puddle');

    const cleaned = buildMapSaveDocument({ tileset: 'dungeon', decals: [] }, { cells: [[1]] });
    expect(cleaned.decals).toBeUndefined();
  });
});
