import { describe, it, expect } from 'vitest';
import { deriveWalkPolyFromVertices } from '../lib/geometryPresets.js';

describe('deriveWalkPolyFromVertices', () => {
  it('extracts upward-facing triangles and ignores vertical walls', () => {
    const vertices = [
      // Top tri 1 (horizontal at z = 1)
      [
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 1],
      ],
      // Top tri 2 (horizontal at z = 1)
      [
        [0, 0, 1],
        [1, 1, 1],
        [0, 1, 1],
      ],
      // Vertical wall (y = 0, nz = 0 -> should be ignored)
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 0, 1],
      ],
    ];

    const poly = deriveWalkPolyFromVertices(vertices);
    expect(poly).toHaveLength(2);
    expect(poly[0]).toEqual([
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
    ]);
    expect(poly[1]).toEqual([
      [0, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ]);
  });

  it('extracts sloped ramp triangles with non-vertical Z normal', () => {
    const ramp = [
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 1],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [0, 1, 1],
      ],
    ];
    const poly = deriveWalkPolyFromVertices(ramp);
    expect(poly).toHaveLength(2);
    expect(poly[0][2][2]).toBe(1);
  });

  it('returns empty array for empty or non-array input', () => {
    expect(deriveWalkPolyFromVertices([])).toEqual([]);
    expect(deriveWalkPolyFromVertices(null)).toEqual([]);
  });
});
