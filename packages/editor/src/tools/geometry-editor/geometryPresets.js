export const DEFAULT_TRIANGLE = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];

export const CAMERA_PRESETS = [
  { id: 'iso', label: 'Iso', angleY: 0.72, angleX: 0.55, zoom: 1 },
  { id: 'top', label: 'Top', angleY: 0, angleX: 1.4, zoom: 1.05 },
  { id: 'front', label: 'Front', angleY: 0, angleX: 0.15, zoom: 1.05 },
  { id: 'side', label: 'Side', angleY: Math.PI / 2, angleX: 0.15, zoom: 1.05 },
];

export const SHAPE_PRESETS = {
  FLAT_ALL: {
    label: 'Flat Floor',
    vertices: [
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
    ],
    surfaces: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    type: 15,
  },
  BLOCK: {
    label: 'Full Cube',
    vertices: [
      [
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 1],
      ],
      [
        [0, 0, 1],
        [1, 1, 1],
        [0, 1, 1],
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 1, 1],
      ],
      [
        [0, 1, 0],
        [1, 1, 1],
        [0, 1, 1],
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
        [1, 1, 1],
      ],
      [
        [1, 0, 0],
        [1, 1, 1],
        [1, 0, 1],
      ],
      [
        [0, 0, 0],
        [0, 0, 1],
        [0, 1, 1],
      ],
      [
        [0, 0, 0],
        [0, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 0, 1],
        [1, 0, 0],
      ],
      [
        [0, 0, 0],
        [0, 0, 1],
        [1, 0, 1],
      ],
    ],
    surfaces: Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0
        ? [
            [0, 0],
            [1, 0],
            [1, 1],
          ]
        : [
            [0, 0],
            [1, 1],
            [0, 1],
          ]
    ),
    type: 0,
  },
  RAMP_N: {
    label: 'Slope / Ramp',
    vertices: [
      [
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 0],
      ],
      [
        [0, 0, 1],
        [1, 1, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
        [1, 0, 1],
      ],
    ],
    surfaces: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 1],
      ],
      [
        [0, 0],
        [0, 1],
        [1, 0],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    ],
    heightProfile: { mode: 'ramp', dir: 'S', minZ: 0, maxZ: 1 },
    cliffEdges: 'auto',
    type: 15,
  },
  WALL_N: {
    label: 'North Wall',
    vertices: [
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 0, 1],
      ],
      [
        [0, 0, 0],
        [1, 0, 1],
        [0, 0, 1],
      ],
    ],
    surfaces: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    type: 0,
  },
  STAIRS_N: (() => {
    const steps = 4;
    const verts = [];
    const surfs = [];
    for (let i = 0; i < steps; i++) {
      const y0 = i / steps;
      const y1 = (i + 1) / steps;
      const z0 = i / steps;
      const z1 = (i + 1) / steps;
      verts.push([
        [0, y0, z1],
        [1, y0, z1],
        [1, y1, z1],
      ]);
      verts.push([
        [0, y0, z1],
        [1, y1, z1],
        [0, y1, z1],
      ]);
      surfs.push(
        [
          [0, y0],
          [1, y0],
          [1, y1],
        ],
        [
          [0, y0],
          [1, y1],
          [0, y1],
        ]
      );
      verts.push([
        [0, y0, z0],
        [1, y0, z0],
        [1, y0, z1],
      ]);
      verts.push([
        [0, y0, z0],
        [1, y0, z1],
        [0, y0, z1],
      ]);
      surfs.push(
        [
          [0, z0],
          [1, z0],
          [1, z1],
        ],
        [
          [0, z0],
          [1, z1],
          [0, z1],
        ]
      );
    }
    return {
      label: 'Stairs (4-step)',
      vertices: verts,
      surfaces: surfs,
      heightProfile: { mode: 'linear', dir: 'N', minZ: 0, maxZ: 1 },
      cliffEdges: 'auto',
      type: 15,
    };
  })(),
  OVERPASS_SLAB: {
    label: 'Overpass / Bridge',
    vertices: [
      [
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 1],
      ],
      [
        [0, 0, 1],
        [1, 1, 1],
        [0, 1, 1],
      ],
      [
        [0, 0, 0.82],
        [1, 1, 0.82],
        [1, 0, 0.82],
      ],
      [
        [0, 0, 0.82],
        [0, 1, 0.82],
        [1, 1, 0.82],
      ],
      [
        [0, 1, 0.82],
        [1, 1, 0.82],
        [1, 1, 1],
      ],
      [
        [0, 1, 0.82],
        [1, 1, 1],
        [0, 1, 1],
      ],
      [
        [0, 0, 0.82],
        [1, 0, 1],
        [1, 0, 0.82],
      ],
      [
        [0, 0, 0.82],
        [0, 0, 1],
        [1, 0, 1],
      ],
    ],
    surfaces: Array.from({ length: 8 }, (_, i) =>
      i % 2 === 0
        ? [
            [0, 0],
            [1, 0],
            [1, 1],
          ]
        : [
            [0, 0],
            [1, 1],
            [0, 1],
          ]
    ),
    type: 15,
  },
  LADDER_N: {
    label: 'Ladder (North)',
    vertices: [
      [
        [0.18, 0.05, 0],
        [0.28, 0.05, 0],
        [0.28, 0.05, 1],
      ],
      [
        [0.18, 0.05, 0],
        [0.28, 0.05, 1],
        [0.18, 0.05, 1],
      ],
      [
        [0.72, 0.05, 0],
        [0.82, 0.05, 0],
        [0.82, 0.05, 1],
      ],
      [
        [0.72, 0.05, 0],
        [0.82, 0.05, 1],
        [0.72, 0.05, 1],
      ],
      [
        [0.25, 0.05, 0.2],
        [0.75, 0.05, 0.2],
        [0.75, 0.05, 0.28],
      ],
      [
        [0.25, 0.05, 0.5],
        [0.75, 0.05, 0.5],
        [0.75, 0.05, 0.58],
      ],
      [
        [0.25, 0.05, 0.8],
        [0.75, 0.05, 0.8],
        [0.75, 0.05, 0.88],
      ],
    ],
    surfaces: Array.from({ length: 7 }, () => [
      [0, 0],
      [1, 0],
      [1, 1],
    ]),
    type: 2,
  },
  PILLAR: {
    label: 'Pillar',
    vertices: [
      [
        [0.25, 0.25, 1],
        [0.75, 0.25, 1],
        [0.75, 0.75, 1],
      ],
      [
        [0.25, 0.25, 1],
        [0.75, 0.75, 1],
        [0.25, 0.75, 1],
      ],
      [
        [0.25, 0.75, 0],
        [0.75, 0.75, 0],
        [0.75, 0.75, 1],
      ],
      [
        [0.25, 0.75, 0],
        [0.75, 0.75, 1],
        [0.25, 0.75, 1],
      ],
      [
        [0.75, 0.25, 0],
        [0.75, 0.75, 0],
        [0.75, 0.75, 1],
      ],
      [
        [0.75, 0.25, 0],
        [0.75, 0.75, 1],
        [0.75, 0.25, 1],
      ],
      [
        [0.25, 0.25, 0],
        [0.25, 0.25, 1],
        [0.25, 0.75, 1],
      ],
      [
        [0.25, 0.25, 0],
        [0.25, 0.75, 1],
        [0.25, 0.75, 0],
      ],
      [
        [0.25, 0.25, 0],
        [0.75, 0.25, 1],
        [0.75, 0.25, 0],
      ],
      [
        [0.25, 0.25, 0],
        [0.25, 0.25, 1],
        [0.75, 0.25, 1],
      ],
    ],
    surfaces: Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0
        ? [
            [0, 0],
            [1, 0],
            [1, 1],
          ]
        : [
            [0, 0],
            [1, 1],
            [0, 1],
          ]
    ),
    type: 0,
  },
  HALF_SLAB: {
    label: 'Half Slab',
    vertices: [
      [
        [0, 0, 0.5],
        [1, 0, 0.5],
        [1, 1, 0.5],
      ],
      [
        [0, 0, 0.5],
        [1, 1, 0.5],
        [0, 1, 0.5],
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 1, 0.5],
      ],
      [
        [0, 1, 0],
        [1, 1, 0.5],
        [0, 1, 0.5],
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
        [1, 1, 0.5],
      ],
      [
        [1, 0, 0],
        [1, 1, 0.5],
        [1, 0, 0.5],
      ],
      [
        [0, 0, 0],
        [0, 0, 0.5],
        [0, 1, 0.5],
      ],
      [
        [0, 0, 0],
        [0, 1, 0.5],
        [0, 1, 0],
      ],
    ],
    surfaces: Array.from({ length: 8 }, (_, i) =>
      i % 2 === 0
        ? [
            [0, 0],
            [1, 0],
            [1, 1],
          ]
        : [
            [0, 0],
            [1, 1],
            [0, 1],
          ]
    ),
    type: 15,
  },
};

/**
 * @param {number} v - V.
 * @returns {number}
 */
export const roundCoord = v => Math.round(v * 1000) / 1000;

export const GEOMETRY_TYPE_OPTIONS = [
  { value: 0, label: '0 — Solid / Blocking' },
  { value: 2, label: '2 — North / Slope (Up)' },
  { value: 15, label: '15 — Walkable Floor (All)' },
];

export const WALKABILITY_BITS = [
  { bit: 1, label: 'E (Right)', short: 'E' },
  { bit: 2, label: 'N (Up)', short: 'N' },
  { bit: 4, label: 'W (Left)', short: 'W' },
  { bit: 8, label: 'S (Down)', short: 'S' },
];

/**
 * Extract upward-facing triangles from shape vertices to build a default walkPoly.
 * @param {Array} [vertices] - Vertices.
 * @returns {Array<any>}
 */
export function deriveWalkPolyFromVertices(vertices = []) {
  if (!Array.isArray(vertices)) return [];
  const walkTris = [];
  for (const tri of vertices) {
    if (!Array.isArray(tri) || tri.length < 3) continue;
    const [a, b, c] = tri;
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6 && Math.abs(nz) / len >= 0.35) {
      walkTris.push(
        tri.slice(0, 3).map(p => [roundCoord(p[0]), roundCoord(p[1]), roundCoord(p[2])])
      );
    }
  }
  return walkTris;
}

/**
 * @param {number[]} vertices - Vertices.
 * @returns {Array}
 */
export function autoBoxUvs(vertices) {
  return vertices.map(tri => {
    if (!Array.isArray(tri) || tri.length < 3) {
      return [
        [0, 0],
        [1, 0],
        [0, 1],
      ];
    }
    const [a, b, c] = tri;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = Math.abs(uy * vz - uz * vy);
    const ny = Math.abs(uz * vx - ux * vz);
    const nz = Math.abs(ux * vy - uy * vx);
    if (nz >= nx && nz >= ny) return tri.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
    if (nx >= ny) return tri.map(([, y, z]) => [roundCoord(y), roundCoord(1 - z)]);
    return tri.map(([x, , z]) => [roundCoord(x), roundCoord(1 - z)]);
  });
}

/**
 * Generate a clean Z-up block, ramp, or stepped geometry mesh from parametric sliders
 * with automatic box-projected UVs so creators do not need to edit raw vertices.
 * @param {{ mode?: string, widthX?: number, depthY?: number, heightZ?: number, [key: string]: any }} [options] - Options object.
 * @returns {{ vertices: Array<any>, surfaces: any, type: number }}
 */
export function buildParametricShape({
  mode = 'box',
  widthX = 1,
  depthY = 1,
  heightZ = 1,
  baseZ = 0,
  steps = 4,
} = {}) {
  const w = Math.max(0.1, Math.min(1, Number(widthX) || 1));
  const d = Math.max(0.1, Math.min(1, Number(depthY) || 1));
  const hRaw = Number(heightZ);
  const h = Math.max(0, Math.min(2, Number.isFinite(hRaw) ? hRaw : 1));
  const z0 = roundCoord(Math.max(0, Math.min(1, Number(baseZ) || 0)));
  const z1 = roundCoord(z0 + h);
  const x0 = roundCoord((1 - w) / 2);
  const x1 = roundCoord(x0 + w);
  const y0 = roundCoord((1 - d) / 2);
  const y1 = roundCoord(y0 + d);
  const vertices = [];

  const pushQuad = (a, b, c, dd) => {
    vertices.push([a, b, c], [a, c, dd]);
  };

  if (mode === 'box') {
    pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (h > 0.001) {
      pushQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
      pushQuad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
      pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
      pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    }
    return {
      vertices,
      surfaces: autoBoxUvs(vertices),
      type: h <= 0.001 ? 15 : 0,
    };
  }

  if (mode === 'steps') {
    const count = Math.max(2, Math.min(6, Math.round(Number(steps) || 4)));
    for (let i = 0; i < count; i++) {
      const sy0 = roundCoord(y0 + (d * i) / count);
      const sy1 = roundCoord(y0 + (d * (i + 1)) / count);
      const sz0 = roundCoord(z0 + (h * i) / count);
      const sz1 = roundCoord(z0 + (h * (i + 1)) / count);
      pushQuad([x0, sy0, sz1], [x1, sy0, sz1], [x1, sy1, sz1], [x0, sy1, sz1]);
      pushQuad([x0, sy0, sz0], [x1, sy0, sz0], [x1, sy0, sz1], [x0, sy0, sz1]);
    }
    return {
      vertices,
      surfaces: autoBoxUvs(vertices),
      heightProfile: { mode: 'linear', dir: 'N', minZ: z0, maxZ: z1 },
      cliffEdges: 'auto',
      type: 15,
    };
  }

  if (mode === 'ramp_s') {
    pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]);
    vertices.push(
      [
        [x0, y0, z0],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
      ]
    );
    pushQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
  } else if (mode === 'ramp_e') {
    pushQuad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]);
    vertices.push(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
      ],
      [
        [x0, y1, z0],
        [x1, y1, z1],
        [x1, y1, z0],
      ]
    );
    pushQuad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
  } else if (mode === 'ramp_w') {
    pushQuad([x0, y0, z1], [x1, y0, z0], [x1, y1, z0], [x0, y1, z1]);
    vertices.push(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x0, y0, z1],
      ],
      [
        [x0, y1, z0],
        [x0, y1, z1],
        [x1, y1, z0],
      ]
    );
    pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  } else {
    pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z0], [x0, y1, z0]);
    vertices.push(
      [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z0],
      ],
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y0, z1],
      ]
    );
    pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  const rampDir = mode === 'ramp_s' ? 'N' : mode === 'ramp_e' ? 'E' : mode === 'ramp_w' ? 'W' : 'S';
  return {
    vertices,
    surfaces: autoBoxUvs(vertices),
    heightProfile: { mode: 'ramp', dir: rampDir, minZ: z0, maxZ: z1 },
    cliffEdges: 'auto',
    type: 15,
  };
}

/**
 * @param {number} px - Px.
 * @param {number} py - Py.
 * @param {number} a - A.
 * @param {number} b - B.
 * @param {number} c - C.
 * @returns {boolean}
 */
export function pointInTriangle2D(px, py, a, b, c) {
  const d1 = (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1]);
  const d2 = (px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (py - c[1]);
  const d3 = (px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1]);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Formats tri summary.
 * @param {*} tri - Tri.
 * @returns {string}
 */
export function formatTriSummary(tri) {
  if (!Array.isArray(tri)) return '';
  return tri
    .slice(0, 3)
    .map(p => `(${p[0] ?? 0},${p[1] ?? 0},${p[2] ?? 0})`)
    .join(' ');
}

/**
 * @param {{ shape: Record<string, any>, highlightedTriangle?: number, onSelectTriangle?: Function, tilesetData?: Record<string, any>, atlasImage?: Record<string, any> }} props - Component props.
 * @returns {JSX.Element}
 */

export const PRIMITIVE_PRESET_KEYS = ['FLAT_ALL', 'BLOCK', 'RAMP_N', 'WALL_N'];
export const ARCH_PRESET_KEYS = ['STAIRS_N', 'OVERPASS_SLAB', 'LADDER_N', 'PILLAR', 'HALF_SLAB'];
