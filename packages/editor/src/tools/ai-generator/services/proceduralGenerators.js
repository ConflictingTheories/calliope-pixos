/**
 * ---------------------------------------------------------------
 *      AI Generator - Zero-RAM Offline Procedural Generators
 * ---------------------------------------------------------------
 * Deterministic, 0 MB RAM offline generators for:
 *  - Binary GLTF 2.0 (.glb) 3D meshes ready for the 3D Sprite Baker
 *  - PixoSpritz Map & Level JSON (`maps/<id>/map.json`)
 *  - Compatible Sprite Overlay Sheets (`sprites/overlays/<slot>/<id>.json` + PNG)
 *  - Character Builds (`characters/<id>.json`)
 *  - Multiplayer / Network Configs (`network.json`)
 */

import { CHARACTER_SCHEMA_PRESETS, RIG_PROFILES } from 'pixospritz-specs';

// ---------------------------------------------------------------------------
// Parametric Binary GLTF 2.0 (.glb) Synthesizer
// ---------------------------------------------------------------------------

/**
 * Creates box primitive.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @param {number} cz - Cz.
 * @param {number} sx - Sx.
 * @param {number} sy - Sy.
 * @param {number} sz - Sz.
 * @returns {{ positions: Array<any>, normals: Array<any>, uvs: Array<any>, indices: Array<any> }}
 */
function makeBoxPrimitive(cx, cy, cz, sx, sy, sz) {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const faces = [
    // +Z front
    {
      n: [0, 0, 1],
      v: [
        [-hx, -hy, hz],
        [hx, -hy, hz],
        [hx, hy, hz],
        [-hx, hy, hz],
      ],
    },
    // -Z back
    {
      n: [0, 0, -1],
      v: [
        [hx, -hy, -hz],
        [-hx, -hy, -hz],
        [-hx, hy, -hz],
        [hx, hy, -hz],
      ],
    },
    // +X right
    {
      n: [1, 0, 0],
      v: [
        [hx, -hy, hz],
        [hx, -hy, -hz],
        [hx, hy, -hz],
        [hx, hy, hz],
      ],
    },
    // -X left
    {
      n: [-1, 0, 0],
      v: [
        [-hx, -hy, -hz],
        [-hx, -hy, hz],
        [-hx, hy, hz],
        [-hx, hy, -hz],
      ],
    },
    // +Y top
    {
      n: [0, 1, 0],
      v: [
        [-hx, hy, hz],
        [hx, hy, hz],
        [hx, hy, -hz],
        [-hx, hy, -hz],
      ],
    },
    // -Y bottom
    {
      n: [0, -1, 0],
      v: [
        [-hx, -hy, -hz],
        [hx, -hy, -hz],
        [hx, -hy, hz],
        [-hx, -hy, hz],
      ],
    },
  ];

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  let vBase = 0;
  for (const f of faces) {
    for (let i = 0; i < 4; i++) {
      positions.push(f.v[i][0] + cx, f.v[i][1] + cy, f.v[i][2] + cz);
      normals.push(f.n[0], f.n[1], f.n[2]);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  }
  return { positions, normals, uvs, indices };
}

/**
 * Merges primitives.
 * @param {*} parts - Parts.
 * @returns {{ positions: Array<any>, normals: Array<any>, uvs: Array<any>, indices: Array<any> }}
 */
function mergePrimitives(parts) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;
  for (const p of parts) {
    for (let i = 0; i < p.positions.length; i++) positions.push(p.positions[i]);
    for (let i = 0; i < p.normals.length; i++) normals.push(p.normals[i]);
    for (let i = 0; i < p.uvs.length; i++) uvs.push(p.uvs[i]);
    for (let i = 0; i < p.indices.length; i++) indices.push(p.indices[i] + offset);
    offset += p.positions.length / 3;
  }
  return { positions, normals, uvs, indices };
}

/**
 * Executes hex to rgba01.
 * @param {string} [hex] - Hex.
 * @returns {Array<any>|number[]}
 */
function hexToRgba01(hex = '#94a3b8') {
  const clean = String(hex || '#94a3b8').replace(/^#/, '');
  if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b, 1];
    }
  }
  return [0.65, 0.72, 0.85, 1];
}

/**
 * Generates a valid binary GLTF 2.0 (`.glb`) buffer for common RPG 3D objects
 * (`sword`, `shield`, `staff`, `axe`, `helmet`, `hat`, `cape`, `chest`, `tree`,
 * `rock`, `pillar`, `potion`, `crystal`, `humanoid`) that parses cleanly in
 * `parse3DModelAsset()` and renders in the 3D Sprite Baker.
 * @param {object} [opts]
 * @returns {{ glbBytes: Uint8Array, kind: string, name: string, vertexCount: number }}
 */
export function generateProceduralGlb(opts = {}) {
  const kind = String(opts.kind || 'sword').toLowerCase();
  const name = String(opts.name || kind).replace(/[^a-zA-Z0-9_-]/g, '_');
  const scale = Number(opts.scale) || 1;
  const baseColor = hexToRgba01(opts.color || '#cbd5e1');

  const parts = [];
  if (kind.includes('sword') || kind.includes('blade')) {
    parts.push(makeBoxPrimitive(0, 0.55 * scale, 0, 0.09 * scale, 0.9 * scale, 0.04 * scale)); // blade
    parts.push(makeBoxPrimitive(0, 0.1 * scale, 0, 0.34 * scale, 0.06 * scale, 0.08 * scale)); // guard
    parts.push(makeBoxPrimitive(0, -0.08 * scale, 0, 0.06 * scale, 0.3 * scale, 0.06 * scale)); // grip
  } else if (kind.includes('shield')) {
    parts.push(makeBoxPrimitive(0, 0.4 * scale, 0, 0.58 * scale, 0.72 * scale, 0.08 * scale));
    parts.push(
      makeBoxPrimitive(0, 0.4 * scale, 0.06 * scale, 0.2 * scale, 0.24 * scale, 0.06 * scale)
    );
  } else if (kind.includes('staff') || kind.includes('wand')) {
    parts.push(makeBoxPrimitive(0, 0.6 * scale, 0, 0.06 * scale, 1.35 * scale, 0.06 * scale));
    parts.push(makeBoxPrimitive(0, 1.34 * scale, 0, 0.22 * scale, 0.22 * scale, 0.22 * scale));
  } else if (kind.includes('axe')) {
    parts.push(makeBoxPrimitive(0, 0.48 * scale, 0, 0.07 * scale, 1.1 * scale, 0.07 * scale));
    parts.push(
      makeBoxPrimitive(0.18 * scale, 0.84 * scale, 0, 0.36 * scale, 0.32 * scale, 0.08 * scale)
    );
  } else if (kind.includes('hat') || kind.includes('helm') || kind.includes('crown')) {
    parts.push(makeBoxPrimitive(0, 0.16 * scale, 0, 0.44 * scale, 0.28 * scale, 0.44 * scale));
    parts.push(makeBoxPrimitive(0, 0.03 * scale, 0, 0.62 * scale, 0.06 * scale, 0.62 * scale));
  } else if (kind.includes('cape') || kind.includes('cloak')) {
    parts.push(
      makeBoxPrimitive(0, 0.48 * scale, -0.16 * scale, 0.56 * scale, 0.88 * scale, 0.06 * scale)
    );
  } else if (kind.includes('chest')) {
    parts.push(makeBoxPrimitive(0, 0.28 * scale, 0, 0.8 * scale, 0.56 * scale, 0.55 * scale));
    parts.push(makeBoxPrimitive(0, 0.58 * scale, 0, 0.82 * scale, 0.14 * scale, 0.57 * scale));
  } else if (kind.includes('tree')) {
    parts.push(makeBoxPrimitive(0, 0.4 * scale, 0, 0.24 * scale, 0.8 * scale, 0.24 * scale));
    parts.push(makeBoxPrimitive(0, 1.05 * scale, 0, 0.9 * scale, 0.65 * scale, 0.9 * scale));
  } else if (kind.includes('pillar')) {
    parts.push(makeBoxPrimitive(0, 0.08 * scale, 0, 0.65 * scale, 0.16 * scale, 0.65 * scale));
    parts.push(makeBoxPrimitive(0, 0.75 * scale, 0, 0.42 * scale, 1.2 * scale, 0.42 * scale));
    parts.push(makeBoxPrimitive(0, 1.42 * scale, 0, 0.65 * scale, 0.16 * scale, 0.65 * scale));
  } else if (kind.includes('potion') || kind.includes('crystal')) {
    parts.push(makeBoxPrimitive(0, 0.25 * scale, 0, 0.36 * scale, 0.48 * scale, 0.36 * scale));
    parts.push(makeBoxPrimitive(0, 0.56 * scale, 0, 0.16 * scale, 0.16 * scale, 0.16 * scale));
  } else if (kind.includes('humanoid') || kind.includes('character')) {
    parts.push(makeBoxPrimitive(0, 0.95 * scale, 0, 0.34 * scale, 0.34 * scale, 0.34 * scale)); // head
    parts.push(makeBoxPrimitive(0, 0.54 * scale, 0, 0.42 * scale, 0.48 * scale, 0.24 * scale)); // torso
    parts.push(
      makeBoxPrimitive(-0.12 * scale, 0.16 * scale, 0, 0.15 * scale, 0.32 * scale, 0.18 * scale)
    ); // leg L
    parts.push(
      makeBoxPrimitive(0.12 * scale, 0.16 * scale, 0, 0.15 * scale, 0.32 * scale, 0.18 * scale)
    ); // leg R
  } else {
    parts.push(makeBoxPrimitive(0, 0.35 * scale, 0, 0.6 * scale, 0.6 * scale, 0.6 * scale));
  }

  const mesh = mergePrimitives(parts);
  const posArr = new Float32Array(mesh.positions);
  const normArr = new Float32Array(mesh.normals);
  const uvArr = new Float32Array(mesh.uvs);
  const idxArr = new Uint16Array(mesh.indices);

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < posArr.length; i += 3) {
    if (posArr[i] < minX) minX = posArr[i];
    if (posArr[i + 1] < minY) minY = posArr[i + 1];
    if (posArr[i + 2] < minZ) minZ = posArr[i + 2];
    if (posArr[i] > maxX) maxX = posArr[i];
    if (posArr[i + 1] > maxY) maxY = posArr[i + 1];
    if (posArr[i + 2] > maxZ) maxZ = posArr[i + 2];
  }

  const pad4 = len => (4 - (len % 4)) % 4;
  const posBytes = posArr.byteLength;
  const normBytes = normArr.byteLength;
  const uvBytes = uvArr.byteLength;
  const idxBytes = idxArr.byteLength;
  const idxPad = pad4(idxBytes);
  const binLen = posBytes + normBytes + uvBytes + idxBytes + idxPad;

  const binBuf = new Uint8Array(binLen);
  let off = 0;
  binBuf.set(new Uint8Array(posArr.buffer), off);
  const posOffset = off;
  off += posBytes;
  binBuf.set(new Uint8Array(normArr.buffer), off);
  const normOffset = off;
  off += normBytes;
  binBuf.set(new Uint8Array(uvArr.buffer), off);
  const uvOffset = off;
  off += uvBytes;
  binBuf.set(new Uint8Array(idxArr.buffer), off);
  const idxOffset = off;

  const gltf = {
    asset: { version: '2.0', generator: 'PixoSpritz Procedural GLB Synthesizer' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    materials: [
      {
        name: `${name}_mat`,
        pbrMetallicRoughness: {
          baseColorFactor: baseColor,
          metallicFactor: kind.includes('sword') || kind.includes('axe') ? 0.45 : 0.1,
          roughnessFactor: 0.65,
        },
      },
    ],
    meshes: [
      {
        name,
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: posOffset, byteLength: posBytes, target: 34962 },
      { buffer: 0, byteOffset: normOffset, byteLength: normBytes, target: 34962 },
      { buffer: 0, byteOffset: uvOffset, byteLength: uvBytes, target: 34962 },
      { buffer: 0, byteOffset: idxOffset, byteLength: idxBytes, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: posArr.length / 3,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      { bufferView: 1, componentType: 5126, count: normArr.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: uvArr.length / 2, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: idxArr.length, type: 'SCALAR' },
    ],
  };

  const jsonStr = JSON.stringify(gltf);
  const encoder = new TextEncoder();
  const jsonRaw = encoder.encode(jsonStr);
  const jsonPad = pad4(jsonRaw.byteLength);
  const jsonChunkLen = jsonRaw.byteLength + jsonPad;
  const totalBytes = 12 + 8 + jsonChunkLen + 8 + binLen;

  const out = new Uint8Array(totalBytes);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalBytes, true);

  // JSON chunk
  dv.setUint32(12, jsonChunkLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(jsonRaw, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonRaw.byteLength + i] = 0x20;

  // BIN chunk
  const binHdr = 20 + jsonChunkLen;
  dv.setUint32(binHdr, binLen, true);
  dv.setUint32(binHdr + 4, 0x004e4942, true); // 'BIN\0'
  out.set(binBuf, binHdr + 8);

  return {
    glbBytes: out,
    kind,
    name,
    vertexCount: posArr.length / 3,
  };
}

// ---------------------------------------------------------------------------
// Procedural Map & Level Design Generator
// ---------------------------------------------------------------------------

/**
 * Executes generate procedural map.
 * @param {{ id?: string, name?: string, width?: number, height?: number, [key: string]: any }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function generateProceduralMap({
  id = 'generated_zone',
  name = 'Generated Zone',
  width = 16,
  height = 16,
  theme = 'forest',
  style = 'overworld',
  seed = 42,
} = {}) {
  const w = Math.max(8, Math.min(64, Number(width) || 16));
  const h = Math.max(8, Math.min(64, Number(height) || 16));
  let rngState = Math.abs(Number(seed) || 42) + 1;
  const rand = () => {
    rngState = (rngState * 16807) % 2147483647;
    return (rngState - 1) / 2147483646;
  };

  const tiles = [];
  const cells = [];
  const heightmap = [];
  const isDungeon = /dungeon|cave|crypt|castle|ruin/i.test(`${theme} ${style}`);

  for (let y = 0; y < h; y++) {
    const row = [];
    const cellRow = [];
    const hRow = [];
    for (let x = 0; x < w; x++) {
      const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      const noise = Math.sin(x * 0.45 + seed) * Math.cos(y * 0.45) + rand() * 0.4;
      if (isDungeon) {
        const isWall = border || (noise > 0.72 && Math.abs(x - w / 2) > 2);
        row.push(isWall ? 2 : 1);
        cellRow.push(isWall ? 'WALL' : 'FLOOR');
        hRow.push(isWall ? 2 : 0);
      } else {
        const elev = border ? 1 : noise > 0.68 ? 1 : 0;
        const tileId = elev > 0 ? 3 : noise < -0.55 ? 4 : 1;
        row.push(tileId);
        cellRow.push(tileId === 4 ? 'WATER' : elev > 0 ? 'CLIFF' : 'FLOOR');
        hRow.push(elev);
      }
    }
    tiles.push(row);
    cells.push(cellRow);
    heightmap.push(hRow);
  }

  const spawn = {
    x: Math.floor(w / 2),
    y: Math.floor(h / 2),
    z: heightmap[Math.floor(h / 2)][Math.floor(w / 2)],
  };

  return {
    id: String(id).replace(/[^a-zA-Z0-9_-]/g, '_'),
    name,
    theme,
    bounds: [w, h],
    tileset: 'default',
    spawn,
    cells,
    heights: heightmap,
    layers: [
      {
        name: 'ground',
        tiles,
      },
    ],
    heightmap,
    portals: [
      {
        id: 'exit_portal',
        x: Math.max(1, w - 2),
        y: Math.floor(h / 2),
        targetZone: 'hub',
        targetX: 2,
        targetY: 2,
      },
    ],
    sprites: [],
    lights: [
      {
        id: 'sun_key',
        type: 'directional',
        color: isDungeon ? [0.55, 0.62, 0.88] : [1.0, 0.95, 0.85],
        intensity: isDungeon ? 0.6 : 1.0,
      },
      {
        id: 'spawn_lantern',
        type: 'point',
        position: [spawn.x, spawn.y, spawn.z + 1.5],
        color: [1.0, 0.82, 0.5],
        attenuation: [0.1, 0.08, 0.02],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Procedural Compatible Overlay Sprite Sheet Generator
// ---------------------------------------------------------------------------

// Minimal 1x1 transparent PNG bytes fallback for headless Node environments
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * Executes generate procedural overlay sheet.
 * @param {{ id?: string, slot?: string, primaryColor?: string, secondaryColor?: string, rigProfileId?: string }} [options] - Options object.
 * @returns {{ config: Record<string, any>, image: any, path: string, imagePath: string }}
 */
export function generateProceduralOverlaySheet({
  id = 'overlay_part',
  slot = 'outfit',
  primaryColor = '#3b82f6',
  secondaryColor = '#fbbf24',
  rigProfileId = 'hd2d_96x128_8dir',
} = {}) {
  const rig = RIG_PROFILES[rigProfileId] || RIG_PROFILES.hd2d_96x128_8dir;
  const [cellW, cellH] = rig.cellSize;
  const dirs = rig.directions || ['S', 'W', 'E', 'N'];
  const actions = rig.actions || ['idle', 'walk'];
  const fpc = rig.framesPerClip || 4;
  const totalCols = actions.length * fpc;
  const totalRows = dirs.length;

  const cleanId = String(id).replace(/[^a-zA-Z0-9_-]/g, '_');
  const srcPath = `sprites/overlays/${slot}/${cleanId}.png`;

  const frames = {};
  const directions = {};
  for (let r = 0; r < dirs.length; r++) {
    const coords = Array.from({ length: totalCols }, (_, c) => [c * cellW, r * cellH]);
    frames[dirs[r]] = coords;
    directions[dirs[r]] = coords;
  }

  const animations = {};
  actions.forEach((act, idx) => {
    const start = idx * fpc;
    animations[act] = {
      frames: Array.from({ length: fpc }, (_, k) => start + k),
      speed: 8,
      loop: !['attack', 'skill', 'hit', 'die'].includes(act),
    };
  });

  const config = {
    type: 'sprite',
    src: srcPath,
    sheetSize: [totalCols * cellW, totalRows * cellH],
    tileSize: [cellW, cellH],
    defaultAnimation: animations.idle ? 'idle' : actions[0],
    billboard: true,
    layerSlot: slot,
    rigProfile: {
      id: rig.id,
      cellSize: rig.cellSize,
      directions: dirs.length,
      actions,
      framesPerClip: fpc,
      anchor: rig.anchor,
      cameraPitch: rig.cameraPitch,
    },
    directions,
    frames,
    animations,
  };

  let image = TINY_PNG_BASE64;
  const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
  if (typeof document !== 'undefined' && !isJsdom) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = totalCols * cellW;
      canvas.height = totalRows * cellH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        for (let r = 0; r < totalRows; r++) {
          for (let c = 0; c < totalCols; c++) {
            const x = c * cellW;
            const y = r * cellH;
            const bob = (c % fpc) % 2 === 1 ? -2 : 0;
            ctx.fillStyle = primaryColor;
            if (slot === 'hair' || slot === 'hat') {
              ctx.fillRect(x + cellW * 0.32, y + cellH * 0.14 + bob, cellW * 0.36, cellH * 0.18);
            } else if (slot === 'weapon') {
              ctx.fillStyle = secondaryColor;
              ctx.fillRect(x + cellW * 0.66, y + cellH * 0.35 + bob, cellW * 0.1, cellH * 0.35);
            } else if (slot === 'back') {
              ctx.fillRect(x + cellW * 0.28, y + cellH * 0.34 + bob, cellW * 0.44, cellH * 0.42);
            } else {
              ctx.fillRect(x + cellW * 0.3, y + cellH * 0.34 + bob, cellW * 0.4, cellH * 0.36);
              ctx.fillStyle = secondaryColor;
              ctx.fillRect(x + cellW * 0.34, y + cellH * 0.48 + bob, cellW * 0.32, cellH * 0.08);
            }
          }
        }
        const url = canvas.toDataURL('image/png');
        if (url && url.startsWith('data:image/png;base64,')) {
          image = url.replace(/^data:image\/png;base64,/, '');
        }
      }
    } catch {
      image = TINY_PNG_BASE64;
    }
  }

  return {
    config,
    image,
    path: `sprites/overlays/${slot}/${cleanId}.json`,
    imagePath: `textures/${srcPath}`,
  };
}

// ---------------------------------------------------------------------------
// Network & Character Build Offline Generators
// ---------------------------------------------------------------------------

/**
 * Executes generate network config.
 * @param {{ mode?: string, maxPlayers?: number, tickRate?: number, serverUrl?: string, [key: string]: any }} [options] - Options object.
 * @returns {{ config: Record<string, any>, script: string }}
 */
export function generateNetworkConfig({
  mode = 'coop-zones',
  maxPlayers = 16,
  tickRate = 20,
  serverUrl = 'ws://localhost:8080',
  authMode = 'jwt-optional',
  zones = ['hub', 'field_1'],
} = {}) {
  const config = {
    enabled: true,
    mode,
    serverUrl,
    maxPlayers: Math.max(2, Number(maxPlayers) || 16),
    tickRateHz: Math.max(5, Number(tickRate) || 20),
    authMode,
    syncChannels: ['player_pos', 'sprite_appearance', 'equipment_change', 'status_effects', 'chat'],
    zones,
  };

  const script = [
    `-- Auto-generated multiplayer zone sync handler (${mode})`,
    `function on_player_join(player)`,
    `  local char = pixos.get_character(player.id)`,
    `  if char and pixos.send_action then`,
    `    pixos.send_action({ type = "sync_appearance", id = player.id, appearance = char.appearance })`,
    `  end`,
    `end`,
    ``,
  ].join('\n');

  return { config, script };
}

/**
 * Executes generate character build offline.
 * @param {{ id?: string, name?: string, role?: string, preset?: string, sprite?: Sprite }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function generateCharacterBuildOffline({
  id = 'hero_custom',
  name = 'Aurelia',
  role = 'fighter',
  preset = 'classic-rpg',
  sprite = 'sprites/hero.json',
} = {}) {
  const schema = CHARACTER_SCHEMA_PRESETS[preset] || CHARACTER_SCHEMA_PRESETS['classic-rpg'];
  const stats = {};
  for (const st of schema.stats) {
    stats[st.id] = st.default ?? 10;
  }
  return {
    id: String(id).replace(/[^a-zA-Z0-9_-]/g, '_'),
    name,
    title: role,
    classId: role,
    level: 1,
    exp: 0,
    sprite,
    appearance: {
      bodyType: 'default',
      skinTint: '#f6d2b8',
      hairStyle: 'default',
      hairTint: '#3b82f6',
      eyeStyle: 'default',
      eyeTint: '#2563eb',
      layers: [],
    },
    stats,
    equipment: {},
    inventory: [],
    statuses: [],
    skills: ['normal_attack'],
    tags: [preset],
  };
}
