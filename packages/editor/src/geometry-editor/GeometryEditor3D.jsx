import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, InputNumber } from '@pixospritz/ui/studio';
import TilesetSiblingSwitcher from '../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../shared/hooks/useToolUndoRegistration.js';
import { buildTileTriangles, paintTileTriangles } from '../tileset-editor/tileGeometry.js';
import './GeometryEditor3D.css';

const DEFAULT_TRIANGLE = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];

const CAMERA_PRESETS = [
  { id: 'iso', label: 'Iso', angleY: 0.72, angleX: 0.55, zoom: 1 },
  { id: 'top', label: 'Top', angleY: 0, angleX: 1.4, zoom: 1.05 },
  { id: 'front', label: 'Front', angleY: 0, angleX: 0.15, zoom: 1.05 },
  { id: 'side', label: 'Side', angleY: Math.PI / 2, angleX: 0.15, zoom: 1.05 },
];

const SHAPE_PRESETS = {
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
    type: 2,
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
    return { label: 'Stairs (4-step)', vertices: verts, surfaces: surfs, type: 2 };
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
 * Handles round coord.
 * @param {number} v - V.
 * @returns {number}
 */
const roundCoord = v => Math.round(v * 1000) / 1000;

const GEOMETRY_TYPE_OPTIONS = [
  { value: 0, label: '0 — Solid / Blocking' },
  { value: 2, label: '2 — North / Slope (Up)' },
  { value: 15, label: '15 — Walkable Floor (All)' },
];

const WALKABILITY_BITS = [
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
 * Handles auto box uvs.
 * @param {number[]} vertices - Vertices.
 * @returns {Array}
 */
function autoBoxUvs(vertices) {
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
    return { vertices, surfaces: autoBoxUvs(vertices), type: 2 };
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
  return { vertices, surfaces: autoBoxUvs(vertices), type: 2 };
}

/**
 * Handles point in triangle2 d.
 * @param {number} px - Px.
 * @param {number} py - Py.
 * @param {number} a - A.
 * @param {number} b - B.
 * @param {number} c - C.
 * @returns {boolean}
 */
function pointInTriangle2D(px, py, a, b, c) {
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
function formatTriSummary(tri) {
  if (!Array.isArray(tri)) return '';
  return tri
    .slice(0, 3)
    .map(p => `(${p[0] ?? 0},${p[1] ?? 0},${p[2] ?? 0})`)
    .join(' ');
}

/**
 * Renders the GeometryPreview component.
 * @param {{ shape: Record<string, any>, highlightedTriangle?: number, onSelectTriangle?: Function, tilesetData?: Record<string, any>, atlasImage?: Record<string, any> }} props - Component props.
 * @returns {JSX.Element}
 */
function GeometryPreview({
  shape,
  highlightedTriangle = null,
  onSelectTriangle = null,
  tilesetData = null,
  atlasImage = null,
}) {
  const canvasRef = useRef(null);
  const [angleY, setAngleY] = useState(0.72);
  const [angleX, setAngleX] = useState(0.55);
  const [zoom, setZoom] = useState(1);
  const textureNames = useMemo(() => Object.keys(tilesetData?.textures || {}), [tilesetData]);
  const [previewTexture, setPreviewTexture] = useState(() => textureNames[0] || '');
  const [showTextured, setShowTextured] = useState(true);
  const [showWalkPoly, setShowWalkPoly] = useState(true);
  const dragRef = useRef(null);
  const projectedTrisRef = useRef([]);

  useEffect(() => {
    if (textureNames.length > 0 && !textureNames.includes(previewTexture)) {
      setPreviewTexture(textureNames[0]);
    }
  }, [textureNames, previewTexture]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const scale = 115 * zoom;
    const cx = width / 2;
    const cy = height * 0.58;
    const cosY = Math.cos(angleY);
    const sinY = Math.sin(angleY);
    const sinX = Math.sin(angleX);
    const cosX = Math.cos(angleX);

    const project = ([x, y, z]) => {
      const px = x - 0.5;
      const py = y - 0.5;
      const pz = z - 0.35;
      const rx = px * cosY - py * sinY;
      const ry = px * sinY + py * cosY;
      const rz = pz * cosX - ry * sinX;
      const depth = pz * sinX + ry * cosX;
      return [cx + rx * scale, cy - rz * scale, depth];
    };

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ].forEach((pt, idx) => {
      const [sx, sy] = project(pt);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.stroke();

    const projectedTris = (shape?.vertices || [])
      .map((tri, index) => {
        if (!Array.isArray(tri) || tri.length < 3) return null;
        const projected = tri.slice(0, 3).map(project);
        const depth = (projected[0][2] + projected[1][2] + projected[2][2]) / 3;
        return { projected, depth, index };
      })
      .filter(Boolean)
      .sort((a, b) => a.depth - b.depth);
    projectedTrisRef.current = projectedTris;

    const canRenderTextured =
      showTextured && atlasImage && tilesetData && previewTexture && shape?.vertices?.length > 0;

    if (canRenderTextured) {
      const tempGeo = { __preview: shape };
      const texturedTris = buildTileTriangles(
        ['__preview', previewTexture, 0],
        tempGeo,
        tilesetData,
        {
          imageSize: [atlasImage.naturalWidth, atlasImage.naturalHeight],
        }
      );
      paintTileTriangles(ctx, texturedTris, {
        image: atlasImage,
        project: p => {
          const [sx, sy, d] = project(p);
          return [(sx - cx) / scale, -(sy - cy) / scale, d];
        },
        cx,
        cy,
        scale,
      });
      if (highlightedTriangle !== null && shape?.vertices?.[highlightedTriangle]) {
        const tri = shape.vertices[highlightedTriangle];
        if (Array.isArray(tri) && tri.length >= 3) {
          const pts = tri.slice(0, 3).map(project);
          ctx.beginPath();
          pts.forEach(([sx, sy], vi) => {
            if (vi === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }
    } else {
      for (const { projected, index } of projectedTris) {
        const isHighlighted = highlightedTriangle === index;
        ctx.beginPath();
        projected.forEach(([sx, sy], vi) => {
          if (vi === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.closePath();
        ctx.fillStyle = isHighlighted
          ? 'rgba(78, 205, 196, 0.55)'
          : `hsla(${(index * 47 + 190) % 360}, 65%, 56%, 0.34)`;
        ctx.strokeStyle = isHighlighted ? '#fde047' : '#60a5fa';
        ctx.lineWidth = isHighlighted ? 2.5 : 1.4;
        ctx.fill();
        ctx.stroke();
      }
    }

    // Optional walkPoly overlay (emerald dashed triangles)
    if (showWalkPoly && Array.isArray(shape?.walkPoly) && shape.walkPoly.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#22c55e';
      ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      for (const tri of shape.walkPoly) {
        if (!Array.isArray(tri) || tri.length < 3) continue;
        const pts = tri.slice(0, 3).map(project);
        ctx.beginPath();
        pts.forEach(([sx, sy], vi) => {
          if (vi === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    const [ox, oy] = project([0, 0, 0]);
    const axes = [
      { pt: [0.35, 0, 0], color: '#f87171', label: 'X' },
      { pt: [0, 0.35, 0], color: '#4ade80', label: 'Y' },
      { pt: [0, 0, 0.35], color: '#60a5fa', label: 'Z' },
    ];
    for (const ax of axes) {
      const [ex, ey] = project(ax.pt);
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = ax.color;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(ax.label, ex + 3, ey);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(
      canRenderTextured
        ? `Textured (${previewTexture}) · Click face to select · Drag to orbit`
        : 'Click face to select · Drag to orbit · Scroll to zoom',
      10,
      height - 10
    );
  }, [
    shape,
    angleX,
    angleY,
    zoom,
    highlightedTriangle,
    atlasImage,
    tilesetData,
    previewTexture,
    showTextured,
    showWalkPoly,
  ]);

  return (
    <div className="geo-editor__preview-card">
      <canvas
        ref={canvasRef}
        width={460}
        height={300}
        className="geo-editor__canvas"
        aria-label="Projected geometry preview"
        onPointerDown={e => {
          dragRef.current = {
            x: e.clientX,
            y: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
          };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={e => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = {
            ...dragRef.current,
            x: e.clientX,
            y: e.clientY,
          };
          setAngleY(a => a - dx * 0.01);
          setAngleX(a => Math.max(-1.4, Math.min(1.4, a + dy * 0.01)));
        }}
        onPointerUp={e => {
          const drag = dragRef.current;
          dragRef.current = null;
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          if (
            drag &&
            onSelectTriangle &&
            Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4
          ) {
            const canvas = canvasRef.current;
            if (canvas) {
              const rect = canvas.getBoundingClientRect();
              const px = ((e.clientX - rect.left) * canvas.width) / rect.width;
              const py = ((e.clientY - rect.top) * canvas.height) / rect.height;
              const tris = projectedTrisRef.current;
              for (let i = tris.length - 1; i >= 0; i--) {
                const { projected, index } = tris[i];
                if (pointInTriangle2D(px, py, projected[0], projected[1], projected[2])) {
                  onSelectTriangle(index);
                  break;
                }
              }
            }
          }
        }}
        onWheel={e => {
          e.preventDefault();
          setZoom(z => Math.max(0.5, Math.min(2.4, z * (e.deltaY > 0 ? 0.9 : 1.1))));
        }}
      />
      <div className="geo-editor__cam-bar">
        <span className="geo-editor__bar-label">Camera</span>
        {CAMERA_PRESETS.map(cam => (
          <Button
            key={cam.id}
            size="xs"
            appearance="ghost"
            onClick={() => {
              setAngleY(cam.angleY);
              setAngleX(cam.angleX);
              setZoom(cam.zoom);
            }}
          >
            {cam.label}
          </Button>
        ))}
        <Button
          size="xs"
          appearance="subtle"
          onClick={() => {
            setAngleY(0.72);
            setAngleX(0.55);
            setZoom(1);
          }}
        >
          Reset view
        </Button>
        {Array.isArray(shape?.walkPoly) && shape.walkPoly.length > 0 && (
          <Button
            size="xs"
            appearance={showWalkPoly ? 'primary' : 'ghost'}
            onClick={() => setShowWalkPoly(v => !v)}
            title="Toggle walkable height polygon (walkPoly) overlay"
          >
            WalkPoly ({shape.walkPoly.length})
          </Button>
        )}
        {atlasImage && textureNames.length > 0 && (
          <>
            <select
              aria-label="Preview atlas texture"
              className="ps-input"
              style={{ width: 110, padding: '2px 4px', fontSize: 11, marginLeft: 'auto' }}
              value={previewTexture}
              onChange={e => {
                setPreviewTexture(e.target.value);
                setShowTextured(true);
              }}
            >
              {textureNames.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <Button
              size="xs"
              appearance={showTextured ? 'primary' : 'ghost'}
              onClick={() => setShowTextured(v => !v)}
            >
              {showTextured ? 'Textured' : 'Wireframe'}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

const PRIMITIVE_PRESET_KEYS = ['FLAT_ALL', 'BLOCK', 'RAMP_N', 'WALL_N'];
const ARCH_PRESET_KEYS = ['STAIRS_N', 'OVERPASS_SLAB', 'LADDER_N', 'PILLAR', 'HALF_SLAB'];

/**
 * Live 2D wireframe preview of the shape's 0..1 surface UV layout.
 * @param {{ surfaces?: Array<any>, highlightedTriangle?: number }} props - Component props.
 * @returns {JSX.Element}
 */
function UvMapPreview({ surfaces = [], highlightedTriangle = null }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const pad = 12;
    const span = size - pad * 2;
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, size, size);

    // 4x4 UV grid inside 0..1 unit square
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const pos = Math.round(pad + (span * i) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(pos, pad);
      ctx.lineTo(pos, pad + span);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, pos);
      ctx.lineTo(pad + span, pos);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(pad + 0.5, pad + 0.5, span, span);

    surfaces.forEach((tri, idx) => {
      if (!Array.isArray(tri) || tri.length < 3) return;
      const isHi = highlightedTriangle === idx;
      ctx.beginPath();
      tri.slice(0, 3).forEach(([u, v], vi) => {
        const sx = pad + (Number(u) || 0) * span;
        const sy = pad + (Number(v) || 0) * span;
        if (vi === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = isHi ? 'rgba(253, 224, 71, 0.28)' : 'rgba(96, 165, 250, 0.16)';
      ctx.strokeStyle = isHi ? '#fde047' : '#60a5fa';
      ctx.lineWidth = isHi ? 2 : 1;
      ctx.fill();
      ctx.stroke();
    });
  }, [surfaces, highlightedTriangle]);

  return (
    <canvas
      ref={canvasRef}
      width={128}
      height={128}
      className="geo-editor__uv-canvas"
      aria-label="Surface UV wireframe preview"
    />
  );
}

/**
 * Edit the package geometry JSON while previewing its triangles in 3D.
 * @param {{ content: string, documentPath?: string, tilesetData?: Record<string, any>, atlasSrc?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function GeometryEditor3D({
  content,
  documentPath = null,
  tilesetData = null,
  atlasSrc = null,
  onSave,
  siblingLinks = null,
  onOpenSibling = null,
  onRegisterUndoHandler = null,
}) {
  const [atlasImage, setAtlasImage] = useState(null);
  useEffect(() => {
    if (!atlasSrc) {
      setAtlasImage(null);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setAtlasImage(img);
    };
    img.src = atlasSrc;
    return () => {
      cancelled = true;
    };
  }, [atlasSrc]);
  const [geometry, setGeometry] = useState({});
  const [wrapperMeta, setWrapperMeta] = useState(null);
  const [historyState, setHistoryState] = useState({ entries: [], index: -1 });
  const history = historyState.entries;
  const historyIndex = historyState.index;
  const [selectedName, setSelectedName] = useState('');
  const [selectedTriangle, setSelectedTriangle] = useState(0);
  const [shapeFilter, setShapeFilter] = useState('');
  const [newShapeName, setNewShapeName] = useState('');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [surfacesText, setSurfacesText] = useState('[]');
  const [walkPolyText, setWalkPolyText] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const rootRef = useRef(null);
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;

  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      const isWrapped =
        parsed &&
        typeof parsed === 'object' &&
        parsed.geometry &&
        typeof parsed.geometry === 'object' &&
        !Array.isArray(parsed.geometry);
      const source = isWrapped ? parsed.geometry : parsed;
      if (isWrapped) {
        const rest = { ...parsed };
        delete rest.geometry;
        setWrapperMeta(rest);
      } else {
        setWrapperMeta(null);
      }
      geometryRef.current = source;
      setGeometry(source);
      setHistoryState({ entries: [JSON.parse(JSON.stringify(source))], index: 0 });
      setSelectedName(Object.keys(source)[0] || '');
      setSelectedTriangle(0);
      setError('');
      setDirty(false);
    } catch (cause) {
      setError(`Invalid geometry JSON: ${cause.message}`);
      geometryRef.current = {};
      setGeometry({});
      setWrapperMeta(null);
      setHistoryState({ entries: [], index: -1 });
      setSelectedName('');
    }
  }, [content]);

  const commitGeometry = useCallback(updater => {
    const next = typeof updater === 'function' ? updater(geometryRef.current) : updater;
    geometryRef.current = next;
    setGeometry(next);
    setHistoryState(prev => {
      const trimmed = prev.entries.slice(0, prev.index + 1);
      const updated = [...trimmed, JSON.parse(JSON.stringify(next))].slice(-40);
      return { entries: updated, index: updated.length - 1 };
    });
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    const snapshot = JSON.parse(JSON.stringify(history[nextIdx]));
    geometryRef.current = snapshot;
    setGeometry(snapshot);
    setHistoryState(prev => ({ ...prev, index: nextIdx }));
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    const snapshot = JSON.parse(JSON.stringify(history[nextIdx]));
    geometryRef.current = snapshot;
    setGeometry(snapshot);
    setHistoryState(prev => ({ ...prev, index: nextIdx }));
    setDirty(true);
  }, [history, historyIndex]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `geo_u_${historyIndex - i}`,
        label: `Geometry edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `geo_r_${historyIndex + 1 + i}`,
        label: `Geometry edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: '3D Geometry',
    canUndo: historyIndex > 0,
    canRedo: historyIndex < history.length - 1,
    undoLabel: historyIndex > 0 ? 'Geometry edit' : null,
    redoLabel: historyIndex < history.length - 1 ? 'Geometry edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('geometry.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('geometry.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: isActive,
      }),
      keymap.register('geometry.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  const names = Object.keys(geometry);
  const filteredNames = useMemo(() => {
    const q = shapeFilter.trim().toLowerCase();
    if (!q) return names;
    return names.filter(n => n.toLowerCase().includes(q));
  }, [names, shapeFilter]);

  const shape = geometry[selectedName];

  useEffect(() => {
    setSurfacesText(JSON.stringify(shape?.surfaces || [], null, 2));
    setWalkPolyText(shape?.walkPoly ? JSON.stringify(shape.walkPoly, null, 2) : '');
    setRenameDraft(selectedName || '');
    setSelectedTriangle(prev =>
      shape?.vertices?.length ? Math.min(prev, shape.vertices.length - 1) : 0
    );
  }, [selectedName, shape?.surfaces, shape?.walkPoly, shape?.vertices?.length]);

  const renameShape = () => {
    const clean = renameDraft.trim().toUpperCase().replace(/\s+/g, '_');
    if (!clean || clean === selectedName || !shape) {
      setRenameDraft(selectedName || '');
      return;
    }
    if (clean in geometry) {
      setError(`Geometry shape "${clean}" already exists.`);
      return;
    }
    setError('');
    commitGeometry(current => {
      const next = {};
      for (const [k, v] of Object.entries(current)) {
        next[k === selectedName ? clean : k] = v;
      }
      return next;
    });
    setSelectedName(clean);
  };

  const updateShape = (nextShape, name = selectedName) => {
    commitGeometry(current => ({ ...current, [name]: nextShape }));
  };

  const updateVertex = (triangleIndex, vertexIndex, axis, value) => {
    const vertices = (shape.vertices || []).map((triangle, ti) =>
      ti === triangleIndex
        ? triangle.map((point, vi) =>
            vi === vertexIndex
              ? point.map((coordinate, ai) => (ai === axis ? value : coordinate))
              : point
          )
        : triangle
    );
    updateShape({ ...shape, vertices });
  };

  const transformShape = mode => {
    if (!shape?.vertices) return;
    const vertices = shape.vertices.map(tri => {
      const mapped = tri.map(([x, y, z]) => {
        if (mode === 'rot90') return [roundCoord(1 - y), roundCoord(x), roundCoord(z)];
        if (mode === 'mirrorX') return [roundCoord(1 - x), roundCoord(y), roundCoord(z)];
        if (mode === 'mirrorY') return [roundCoord(x), roundCoord(1 - y), roundCoord(z)];
        if (mode === 'scaleZHalf') return [x, y, roundCoord(z * 0.5)];
        if (mode === 'shiftZUp') return [x, y, roundCoord(z + 0.25)];
        if (mode === 'shiftZDown') return [x, y, roundCoord(z - 0.25)];
        return [x, y, z];
      });
      if (mode === 'mirrorX' || mode === 'mirrorY' || mode === 'flip') {
        return [mapped[0], mapped[2], mapped[1]];
      }
      return mapped;
    });
    updateShape({ ...shape, vertices });
  };

  const projectUVs = mode => {
    if (!shape?.vertices) return;
    if (mode === 'rot90' || mode === 'flipU') {
      const current = Array.isArray(shape.surfaces) ? shape.surfaces : [];
      const next = current.map(tri =>
        (Array.isArray(tri) ? tri : []).map(([u, v]) =>
          mode === 'rot90' ? [roundCoord(1 - v), roundCoord(u)] : [roundCoord(1 - u), roundCoord(v)]
        )
      );
      updateShape({ ...shape, surfaces: next });
      return;
    }
    const surfaces = shape.vertices.map(tri => {
      if (!Array.isArray(tri) || tri.length < 3)
        return [
          [0, 0],
          [1, 0],
          [0, 1],
        ];
      if (mode === 'planarTop') {
        return tri.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
      }
      const [a, b, c] = tri;
      const ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2];
      const vx = c[0] - a[0],
        vy = c[1] - a[1],
        vz = c[2] - a[2];
      const nx = Math.abs(uy * vz - uz * vy);
      const ny = Math.abs(uz * vx - ux * vz);
      const nz = Math.abs(ux * vy - uy * vx);
      if (nz >= nx && nz >= ny) {
        return tri.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
      }
      if (nx >= ny) {
        return tri.map(([, y, z]) => [roundCoord(y), roundCoord(1 - z)]);
      }
      return tri.map(([x, , z]) => [roundCoord(x), roundCoord(1 - z)]);
    });
    updateShape({ ...shape, surfaces });
  };

  const duplicateShape = () => {
    if (!shape || !selectedName) return;
    let suffix = 2;
    let nextName = `${selectedName}_COPY`;
    while (nextName in geometry) nextName = `${selectedName}_COPY_${suffix++}`;
    commitGeometry(current => ({
      ...current,
      [nextName]: JSON.parse(JSON.stringify(shape)),
    }));
    setSelectedName(nextName);
  };

  const handleSave = useCallback(async () => {
    if (!names.length) {
      setError('Add at least one geometry shape before saving.');
      return;
    }
    if (error) return;
    const payload = wrapperMeta ? { ...wrapperMeta, geometry } : geometry;
    await onSave?.(payload);
    setDirty(false);
  }, [names.length, error, wrapperMeta, geometry, onSave]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useEffect(() => {
    const onShellSave = e => {
      const tabId = e?.detail?.tabId;
      if (tabId && documentPath && tabId !== documentPath) return;
      if (dirty) handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, documentPath, handleSave]);

  const addShape = (presetKey = null) => {
    let suffix = names.length + 1;
    const raw = newShapeName.trim().toUpperCase().replace(/\s+/g, '_');
    let name = raw || (presetKey ? presetKey : `SHAPE_${suffix}`);
    while (name in geometry) name = `${raw || presetKey || 'SHAPE'}_${++suffix}`;
    const preset = presetKey ? SHAPE_PRESETS[presetKey] : null;
    const nextShape = preset
      ? {
          vertices: JSON.parse(JSON.stringify(preset.vertices)),
          surfaces: JSON.parse(JSON.stringify(preset.surfaces)),
          type: preset.type,
        }
      : {
          vertices: [DEFAULT_TRIANGLE.map(point => [...point])],
          surfaces: [
            [
              [0, 0],
              [1, 0],
              [0, 1],
            ],
          ],
          type: 0,
        };
    commitGeometry({ ...geometry, [name]: nextShape });
    setSelectedName(name);
    setSelectedTriangle(0);
    setNewShapeName('');
  };

  return (
    <main ref={rootRef} className="geo-editor" aria-label="Geometry editor">
      <header className="geo-editor__header">
        <div>
          <h2 className="geo-editor__title">Tile Geometry ({names.length} shapes)</h2>
          <p className="geo-editor__subtitle">
            Build 3D block meshes from presets or custom triangles with Z-up coordinates.
          </p>
        </div>
        <div className="geo-editor__header-actions">
          <TilesetSiblingSwitcher
            active="geometry"
            siblingLinks={siblingLinks}
            onOpenSibling={onOpenSibling}
          />
          <Button size="xs" appearance="ghost" disabled={historyIndex <= 0} onClick={undo}>
            Undo
          </Button>
          <Button
            size="xs"
            appearance="ghost"
            disabled={historyIndex >= history.length - 1}
            onClick={redo}
          >
            Redo
          </Button>
          <span className={`geo-editor__status${dirty ? ' is-dirty' : ''}`}>
            {dirty ? '● Unsaved' : '✓ Saved'}
          </span>
          <Button
            appearance="primary"
            size="sm"
            disabled={!names.length || !!error}
            onClick={handleSave}
          >
            Save geometry
          </Button>
        </div>
      </header>

      {error && (
        <p role="alert" className="geo-editor__error">
          {error}
        </p>
      )}

      <div className="geo-editor__body">
        <aside className="geo-editor__sidebar">
          <div className="geo-editor__create-row">
            <Input
              size="xs"
              value={newShapeName}
              onChange={e => setNewShapeName(e.target.value)}
              placeholder="NEW_SHAPE"
              onKeyDown={e => e.key === 'Enter' && addShape()}
            />
            <Button size="xs" appearance="primary" onClick={() => addShape()}>
              +
            </Button>
          </div>

          <div className="geo-editor__preset-group">
            <span className="geo-editor__bar-label">Primitives</span>
            <div className="geo-editor__presets">
              {PRIMITIVE_PRESET_KEYS.map(key => (
                <Button key={key} size="xs" appearance="ghost" onClick={() => addShape(key)}>
                  + {SHAPE_PRESETS[key].label}
                </Button>
              ))}
            </div>
          </div>

          <div className="geo-editor__preset-group">
            <span className="geo-editor__bar-label">Multi-Level &amp; Architecture</span>
            <div className="geo-editor__presets">
              {ARCH_PRESET_KEYS.map(key => (
                <Button key={key} size="xs" appearance="ghost" onClick={() => addShape(key)}>
                  + {SHAPE_PRESETS[key].label}
                </Button>
              ))}
            </div>
          </div>

          <input
            type="search"
            className="ps-input geo-editor__filter"
            value={shapeFilter}
            onChange={e => setShapeFilter(e.target.value)}
            placeholder="Filter shapes…"
            aria-label="Filter geometry shapes"
          />

          <div className="geo-editor__shape-list">
            {filteredNames.map(name => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setSelectedName(name);
                  setSelectedTriangle(0);
                }}
                className={`geo-editor__shape-btn${name === selectedName ? ' is-selected' : ''}`}
              >
                <span>{name}</span>
                <span className="geo-editor__shape-count">
                  {geometry[name]?.vertices?.length || 0} tri
                </span>
              </button>
            ))}
          </div>
        </aside>

        {shape ? (
          <div className="geo-editor__workspace">
            <div className="geo-editor__stage-col">
              <GeometryPreview
                shape={shape}
                highlightedTriangle={selectedTriangle}
                onSelectTriangle={setSelectedTriangle}
                tilesetData={tilesetData}
                atlasImage={atlasImage}
              />

              <ParametricShapeBuilder
                onApply={built => {
                  updateShape({ ...shape, ...built });
                  setSelectedTriangle(0);
                }}
              />

              <div className="geo-editor__meta-card">
                <div className="geo-editor__transform-bar">
                  <span className="geo-editor__bar-label">Transform</span>
                  <Button
                    size="xs"
                    appearance="default"
                    onClick={() => transformShape('rot90')}
                    title="Rotate 90° clockwise around Z axis"
                  >
                    Rotate 90° Z
                  </Button>
                  <Button size="xs" appearance="default" onClick={() => transformShape('mirrorX')}>
                    Mirror X
                  </Button>
                  <Button size="xs" appearance="default" onClick={() => transformShape('mirrorY')}>
                    Mirror Y
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('flip')}>
                    Flip winding
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('scaleZHalf')}>
                    Z ×0.5
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('shiftZUp')}>
                    Z +0.25
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('shiftZDown')}>
                    Z -0.25
                  </Button>
                </div>

                <div className="geo-editor__meta-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Input
                      size="xs"
                      aria-label="Shape name"
                      value={renameDraft}
                      onChange={e => setRenameDraft(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && renameShape()}
                      style={{ width: 150 }}
                    />
                    <Button
                      size="xs"
                      appearance="subtle"
                      disabled={
                        !renameDraft.trim() ||
                        renameDraft.trim().toUpperCase().replace(/\s+/g, '_') === selectedName
                      }
                      onClick={renameShape}
                    >
                      Rename
                    </Button>
                  </div>
                  <div className="geo-editor__row-actions">
                    <Button
                      size="sm"
                      appearance="subtle"
                      aria-label="Duplicate shape"
                      onClick={duplicateShape}
                    >
                      Duplicate
                    </Button>
                    <Button
                      size="sm"
                      appearance="primary"
                      color="red"
                      aria-label={`Remove ${selectedName}`}
                      onClick={() => {
                        const next = { ...geometry };
                        delete next[selectedName];
                        commitGeometry(next);
                        setSelectedName(Object.keys(next)[0] || '');
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>

                <div className="geo-editor__meta-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <label className="geo-editor__type-field">
                    <span>Walkability Mask</span>
                    <select
                      aria-label="Collision type preset"
                      className="ps-input"
                      style={{ width: 175, fontSize: 12, padding: '3px 6px' }}
                      value={
                        GEOMETRY_TYPE_OPTIONS.some(o => o.value === (shape.type ?? 0))
                          ? String(shape.type ?? 0)
                          : 'custom'
                      }
                      onChange={e => {
                        if (e.target.value !== 'custom') {
                          updateShape({ ...shape, type: Number(e.target.value) });
                        }
                      }}
                    >
                      {GEOMETRY_TYPE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      {!GEOMETRY_TYPE_OPTIONS.some(o => o.value === (shape.type ?? 0)) && (
                        <option value="custom">Custom ({shape.type})</option>
                      )}
                    </select>
                    <InputNumber
                      aria-label="Type"
                      value={shape.type ?? 0}
                      onChange={type => updateShape({ ...shape, type })}
                    />
                  </label>
                  <div
                    role="group"
                    aria-label="Directional walkability flags"
                    style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}
                  >
                    {WALKABILITY_BITS.map(({ bit, label }) => {
                      const mask = Number(shape.type ?? 0) | 0;
                      const checked = (mask & bit) !== 0;
                      return (
                        <label
                          key={bit}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e => {
                              const nextMask = e.target.checked ? mask | bit : mask & ~bit;
                              updateShape({ ...shape, type: nextMask });
                            }}
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    border: '1px solid var(--color-border-subtle)',
                    borderRadius: 6,
                    padding: '8px 10px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div className="geo-editor__transform-bar">
                    <span className="geo-editor__bar-label">
                      Walk Surface (walkPoly){' '}
                      {Array.isArray(shape.walkPoly)
                        ? `· ${shape.walkPoly.length} tri`
                        : '· default'}
                    </span>
                    <Button
                      size="xs"
                      appearance="default"
                      onClick={() => {
                        const derived = deriveWalkPolyFromVertices(shape.vertices || []);
                        if (derived.length > 0) updateShape({ ...shape, walkPoly: derived });
                      }}
                      title="Generate walkPoly from upward-facing mesh triangles"
                    >
                      Auto from Top Faces
                    </Button>
                    <Button
                      size="xs"
                      appearance="ghost"
                      onClick={() =>
                        updateShape({
                          ...shape,
                          walkPoly: [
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
                        })
                      }
                    >
                      Flat 0..1
                    </Button>
                    {shape.walkPoly && (
                      <Button
                        size="xs"
                        appearance="ghost"
                        onClick={() => {
                          const next = { ...shape };
                          delete next.walkPoly;
                          updateShape(next);
                        }}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                  <details className="geo-editor__advanced">
                    <summary>Edit walkPoly JSON (height interpolation triangles)</summary>
                    <textarea
                      aria-label="walkPoly JSON"
                      value={walkPolyText}
                      placeholder="[[[0,0,0],[1,0,0],[1,1,0]], [[0,0,0],[1,1,0],[0,1,0]]]"
                      onChange={event => {
                        const raw = event.target.value;
                        setWalkPolyText(raw);
                        if (!raw.trim()) {
                          const next = { ...shape };
                          delete next.walkPoly;
                          updateShape(next);
                          setError('');
                          return;
                        }
                        try {
                          const parsed = JSON.parse(raw);
                          if (Array.isArray(parsed)) {
                            updateShape({ ...shape, walkPoly: parsed });
                            setError('');
                          }
                        } catch {
                          // validated onBlur
                        }
                      }}
                      onBlur={() => {
                        if (!walkPolyText.trim()) return;
                        try {
                          const parsed = JSON.parse(walkPolyText);
                          if (!Array.isArray(parsed)) throw new Error('walkPoly must be an array');
                          updateShape({ ...shape, walkPoly: parsed });
                          setError('');
                        } catch (cause) {
                          setError(`Invalid walkPoly JSON: ${cause.message}`);
                        }
                      }}
                      rows={4}
                      spellCheck="false"
                      className="geo-editor__uv-textarea"
                    />
                  </details>
                </div>

                <div className="geo-editor__uv-panel">
                  <UvMapPreview
                    surfaces={shape.surfaces || []}
                    highlightedTriangle={selectedTriangle}
                  />
                  <div className="geo-editor__uv-controls">
                    <span className="geo-editor__bar-label">UV Projection</span>
                    <div className="geo-editor__transform-bar">
                      <Button
                        size="xs"
                        appearance="default"
                        onClick={() => projectUVs('box')}
                        title="Auto-project box UVs based on each triangle normal"
                      >
                        Auto Box UV
                      </Button>
                      <Button
                        size="xs"
                        appearance="default"
                        onClick={() => projectUVs('planarTop')}
                      >
                        Planar Top
                      </Button>
                      <Button size="xs" appearance="ghost" onClick={() => projectUVs('rot90')}>
                        Rotate 90°
                      </Button>
                      <Button size="xs" appearance="ghost" onClick={() => projectUVs('flipU')}>
                        Flip U
                      </Button>
                    </div>
                    <span className="geo-editor__subtitle">
                      Selected triangle is highlighted in yellow on the 0..1 UV grid.
                    </span>
                  </div>
                </div>

                <details className="geo-editor__advanced">
                  <summary>Advanced: Raw Surface UV JSON</summary>
                  <textarea
                    value={surfacesText}
                    onChange={event => {
                      const raw = event.target.value;
                      setSurfacesText(raw);
                      try {
                        const parsed = JSON.parse(raw);
                        if (Array.isArray(parsed)) {
                          updateShape({ ...shape, surfaces: parsed });
                          setError('');
                        }
                      } catch {
                        // Allow intermediate typing; validated onBlur
                      }
                    }}
                    onBlur={() => {
                      try {
                        updateShape({ ...shape, surfaces: JSON.parse(surfacesText) });
                        setError('');
                      } catch (cause) {
                        setError(`Invalid surface UV JSON: ${cause.message}`);
                      }
                    }}
                    rows={5}
                    spellCheck="false"
                    className="geo-editor__uv-textarea"
                  />
                </details>
              </div>
            </div>

            <section className="geo-editor__triangles-panel" aria-label="Geometry vertices">
              <div className="geo-editor__triangles-head">
                <strong>Triangles ({shape.vertices?.length || 0})</strong>
                <Button
                  size="sm"
                  onClick={() => {
                    const nextVerts = [
                      ...(shape.vertices || []),
                      DEFAULT_TRIANGLE.map(point => [...point]),
                    ];
                    updateShape({ ...shape, vertices: nextVerts });
                    setSelectedTriangle(nextVerts.length - 1);
                  }}
                >
                  + Add triangle
                </Button>
              </div>
              {(shape.vertices || []).map((triangle, triangleIndex) => {
                const isOpen = selectedTriangle === triangleIndex;
                return (
                  <div
                    key={triangleIndex}
                    className={`geo-editor__tri-card${isOpen ? ' is-selected' : ''}`}
                  >
                    <button
                      type="button"
                      className="geo-editor__tri-summary"
                      aria-expanded={isOpen}
                      onClick={() => setSelectedTriangle(isOpen ? -1 : triangleIndex)}
                    >
                      <span className="geo-editor__tri-title">
                        {isOpen ? '▾' : '▸'} Triangle {triangleIndex + 1}
                      </span>
                      <span className="geo-editor__tri-coords">{formatTriSummary(triangle)}</span>
                    </button>
                    {isOpen && (
                      <div className="geo-editor__tri-body">
                        {triangle.map((point, vertexIndex) => (
                          <div key={vertexIndex} className="geo-editor__vertex-row">
                            <span className="geo-editor__vertex-label">
                              Vertex {vertexIndex + 1}
                            </span>
                            {['X', 'Y', 'Z'].map((axis, axisIndex) => (
                              <label key={axis} className="geo-editor__axis-field">
                                {axis}
                                <InputNumber
                                  step={0.05}
                                  value={point[axisIndex] ?? 0}
                                  onChange={value =>
                                    updateVertex(triangleIndex, vertexIndex, axisIndex, value)
                                  }
                                />
                              </label>
                            ))}
                          </div>
                        ))}
                        <div className="geo-editor__tri-actions">
                          <Button
                            appearance="subtle"
                            size="xs"
                            onClick={() => {
                              const copy = JSON.parse(JSON.stringify(triangle));
                              const nextVerts = [...shape.vertices];
                              nextVerts.splice(triangleIndex + 1, 0, copy);
                              updateShape({ ...shape, vertices: nextVerts });
                              setSelectedTriangle(triangleIndex + 1);
                            }}
                          >
                            Duplicate triangle
                          </Button>
                          <Button
                            appearance="danger"
                            size="xs"
                            onClick={() => {
                              const nextVerts = shape.vertices.filter(
                                (_, index) => index !== triangleIndex
                              );
                              updateShape({ ...shape, vertices: nextVerts });
                              setSelectedTriangle(Math.max(0, triangleIndex - 1));
                            }}
                          >
                            Remove triangle
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          </div>
        ) : (
          <div className="geo-editor__empty">Select or create a geometry shape to begin.</div>
        )}
      </div>
    </main>
  );
}

/**
 * Renders the ParametricShapeBuilder component.
 * @param {{ onApply: Function }} props - Component props.
 * @returns {JSX.Element}
 */
function ParametricShapeBuilder({ onApply }) {
  const [mode, setMode] = useState('box');
  const [widthX, setWidthX] = useState(1);
  const [depthY, setDepthY] = useState(1);
  const [heightZ, setHeightZ] = useState(1);
  const [baseZ, setBaseZ] = useState(0);
  const [steps, setSteps] = useState(4);

  return (
    <div
      className="geo-editor__meta-card geo-editor__builder"
      aria-label="Parametric shape builder"
    >
      <div className="geo-editor__meta-row">
        <span className="geo-editor__bar-label">Visual Block / Slope Builder</span>
        <Button
          size="xs"
          appearance="primary"
          onClick={() =>
            onApply(buildParametricShape({ mode, widthX, depthY, heightZ, baseZ, steps }))
          }
        >
          Apply to Shape
        </Button>
      </div>
      <div className="geo-editor__builder-grid">
        <label className="geo-editor__builder-field">
          <span>Mode</span>
          <select
            aria-label="Builder shape mode"
            className="ps-input"
            value={mode}
            onChange={e => setMode(e.target.value)}
          >
            <option value="box">Box / Platform</option>
            <option value="ramp_n">Ramp (North)</option>
            <option value="ramp_s">Ramp (South)</option>
            <option value="ramp_e">Ramp (East)</option>
            <option value="ramp_w">Ramp (West)</option>
            <option value="steps">Steps / Stairs</option>
          </select>
        </label>
        <label className="geo-editor__builder-field">
          <span>Width X: {widthX.toFixed(2)}</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={widthX}
            onChange={e => setWidthX(Number(e.target.value))}
          />
        </label>
        <label className="geo-editor__builder-field">
          <span>Depth Y: {depthY.toFixed(2)}</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={depthY}
            onChange={e => setDepthY(Number(e.target.value))}
          />
        </label>
        <label className="geo-editor__builder-field">
          <span>Height Z: {heightZ.toFixed(2)}</span>
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={heightZ}
            onChange={e => setHeightZ(Number(e.target.value))}
          />
        </label>
        <label className="geo-editor__builder-field">
          <span>Base Z: {baseZ.toFixed(2)}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={baseZ}
            onChange={e => setBaseZ(Number(e.target.value))}
          />
        </label>
        {mode === 'steps' && (
          <label className="geo-editor__builder-field">
            <span>Steps: {steps}</span>
            <input
              type="range"
              min={2}
              max={6}
              step={1}
              value={steps}
              onChange={e => setSteps(Number(e.target.value))}
            />
          </label>
        )}
      </div>
    </div>
  );
}

ParametricShapeBuilder.propTypes = {
  onApply: PropTypes.func.isRequired,
};

GeometryPreview.propTypes = {
  shape: PropTypes.object,
  highlightedTriangle: PropTypes.number,
  onSelectTriangle: PropTypes.func,
  tilesetData: PropTypes.object,
  atlasImage: PropTypes.object,
};

UvMapPreview.propTypes = {
  surfaces: PropTypes.array,
  highlightedTriangle: PropTypes.number,
};

GeometryEditor3D.propTypes = {
  content: PropTypes.string,
  documentPath: PropTypes.string,
  tilesetData: PropTypes.object,
  atlasSrc: PropTypes.string,
  onSave: PropTypes.func,
  siblingLinks: PropTypes.array,
  onOpenSibling: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
