/*
 * ---------------------------------------------------------------
 *      PixoSpritz – Editor – map perf tests (P3-11)
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 */

import { describe, it } from 'vitest';
import {
  parseMapDocument,
  attachSidecars,
  serializeMapDocument,
} from '../../src/tools/map-editor/model/mapDocument.js';
import { expectWithinBudget } from './budgets.js';

const W = 128;
const H = 128;

function makeTrio() {
  const cells = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) => ((x + y) % 4 === 0 ? 1 : 0))
  );
  const heights = Array.from({ length: H }, () => Array(W).fill(0));
  return {
    mapJson: JSON.stringify({ width: W, height: H, tileSize: 16 }),
    cellsJson: JSON.stringify(cells),
    heightsJson: JSON.stringify(heights),
  };
}

describe('map performance', () => {
  it('round-trips a 128x128 trio within budget', () => {
    const { mapJson, cellsJson, heightsJson } = makeTrio();
    expectWithinBudget('map.document.roundTrip', () => {
      const doc = attachSidecars(parseMapDocument(mapJson), { cellsJson, heightsJson });
      serializeMapDocument(doc);
    });
  });
});
