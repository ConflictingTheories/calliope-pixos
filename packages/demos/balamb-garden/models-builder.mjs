/**
 * Deterministic procedural Wavefront OBJ + MTL + colormap PNG generator
 * for Final Fantasy VIII architectural landmarks in PixoSpritz:
 * - balamb_garden_ext: Iconic white-steel circular saucer campus with glowing cyan halo ring & Garden Spire
 * - garden_directory_ring: Central Main Hall futuristic holographic cyan column & floating concentric rings
 * - balamb_town_ext: Coastal Mediterranean harbor buildings & wooden pier
 * - fire_cavern_arch: Jagged dark volcanic basalt cave arch with glowing ember core
 * - world_pine: Layered Balamb forest conifer cluster
 */

import { encodePng } from './art-renderer.mjs';

/**
 * Creates palette texture.
 * @param {*} colors - Colors.
 * @returns {*}
 */
function makePaletteTexture(colors) {
  const w = Math.max(64, colors.length * 32);
  const h = 64;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = Math.min(colors.length - 1, Math.floor((x / w) * colors.length));
      const [r, g, b, a = 255] = colors[idx];
      // Richer 64x64 wood/stone grain + bevel dither variation per material swath
      const bayer = (((x & 1) << 1) | (y & 1)) - 1.5;
      const grain = Math.sin(x * 0.45 + y * 0.18) * 5 + Math.cos(y * 0.72) * 3;
      const vGrad = (1.0 - y / (h - 1)) * 14 - 6;
      const shade = Math.round(bayer * 3.5 + grain + vGrad);
      const o = (y * w + x) * 4;
      rgba[o] = Math.max(0, Math.min(255, r + shade));
      rgba[o + 1] = Math.max(0, Math.min(255, g + shade));
      rgba[o + 2] = Math.max(0, Math.min(255, b + shade));
      rgba[o + 3] = a;
    }
  }
  return encodePng(w, h, rgba);
}

class ObjMeshBuilder {
  /**
   * Creates a new ObjMeshBuilder instance.
   * @param {Object} name - Name.
   * @param {*} materials - Materials.
   */
  constructor(name, materials) {
    this.name = name;
    this.materials = materials;
    this.vertices = [];
    this.normals = [];
    this.uvs = [];
    this.facesByMat = new Map();
    for (const mat of Object.keys(materials)) {
      this.facesByMat.set(mat, []);
    }
  }

  /**
   * Adds tri.
   * @param {Float32Array|number[]} mat - Mat.
   * @param {number} a - A.
   * @param {number} b - B.
   * @param {number} c - C.
   * @param {number} [uvU] - UV u.
   * @param {number} [uvV] - UV v.
   */
  _addTri(mat, a, b, c, uvU = 0.5, uvV = 0.5) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const vStart = this.vertices.length + 1;
    this.vertices.push(a, b, c);
    const nIdx = this.normals.length + 1;
    this.normals.push([nx, ny, nz]);
    const uvIdx = this.uvs.length + 1;
    this.uvs.push([uvU, uvV]);

    if (!this.facesByMat.has(mat)) this.facesByMat.set(mat, []);
    this.facesByMat.get(mat).push([
      [vStart, uvIdx, nIdx],
      [vStart + 1, uvIdx, nIdx],
      [vStart + 2, uvIdx, nIdx],
    ]);
  }

  /**
   * Adds quad.
   * @param {Float32Array|number[]} mat - Mat.
   * @param {number} a - A.
   * @param {number} b - B.
   * @param {number} c - C.
   * @param {number} d - D.
   * @param {number} [uvU] - UV u.
   * @param {number} [uvV] - UV v.
   */
  addQuad(mat, a, b, c, d, uvU = 0.5, uvV = 0.5) {
    this._addTri(mat, a, b, c, uvU, uvV);
    this._addTri(mat, a, c, d, uvU, uvV);
  }

  /**
   * Adds box.
   * @param {Float32Array|number[]} mat - Mat.
   * @param {number} cx - Cx.
   * @param {number} cy - Cy.
   * @param {number} cz - Cz.
   * @param {number} sx - Sx.
   * @param {number} sy - Sy.
   * @param {number} sz - Sz.
   * @param {number} [uvU] - UV u.
   */
  addBox(mat, cx, cy, cz, sx, sy, sz, uvU = 0.5) {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const x0 = cx - hx;
    const x1 = cx + hx;
    const y0 = cy - hy;
    const y1 = cy + hy;
    const z0 = cz - hz;
    const z1 = cz + hz;
    this.addQuad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uvU);
    this.addQuad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uvU);
    this.addQuad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uvU);
    this.addQuad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uvU);
    this.addQuad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], uvU);
    this.addQuad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], uvU);
  }

  /**
   * Adds cylinder frustum.
   * @param {Float32Array|number[]} mat - Mat.
   * @param {number} cx - Cx.
   * @param {number} y0 - Y0.
   * @param {number} cz - Cz.
   * @param {number} r0 - R0.
   * @param {number} r1 - R1.
   * @param {number} height - Height.
   * @param {number} [segments] - Segments.
   * @param {number} [uvU] - UV u.
   * @param {boolean} [capTop] - Cap top.
   * @param {boolean} [capBot] - Cap bot.
   */
  addCylinderFrustum(mat, cx, y0, cz, r0, r1, height, segments = 16, uvU = 0.5, capTop = true, capBot = true) {
    const y1 = y0 + height;
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const p00 = [cx + c0 * r0, y0, cz + s0 * r0];
      const p10 = [cx + c1 * r0, y0, cz + s1 * r0];
      const p11 = [cx + c1 * r1, y1, cz + s1 * r1];
      const p01 = [cx + c0 * r1, y1, cz + s0 * r1];
      this.addQuad(mat, p00, p10, p11, p01, uvU);
      if (capTop && r1 > 0.001) {
        this._addTri(mat, [cx, y1, cz], p11, p01, uvU);
      }
      if (capBot && r0 > 0.001) {
        this._addTri(mat, [cx, y0, cz], p00, p10, uvU);
      }
    }
  }

  /**
   * Adds ring.
   * @param {Float32Array|number[]} mat - Mat.
   * @param {number} cx - Cx.
   * @param {number} y0 - Y0.
   * @param {number} cz - Cz.
   * @param {number} rInner - R inner.
   * @param {number} rOuter - R outer.
   * @param {number} height - Height.
   * @param {number} [segments] - Segments.
   * @param {number} [uvU] - UV u.
   */
  addRing(mat, cx, y0, cz, rInner, rOuter, height, segments = 20, uvU = 0.5) {
    const y1 = y0 + height;
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const o00 = [cx + c0 * rOuter, y0, cz + s0 * rOuter];
      const o10 = [cx + c1 * rOuter, y0, cz + s1 * rOuter];
      const o11 = [cx + c1 * rOuter, y1, cz + s1 * rOuter];
      const o01 = [cx + c0 * rOuter, y1, cz + s0 * rOuter];
      const i00 = [cx + c0 * rInner, y0, cz + s0 * rInner];
      const i10 = [cx + c1 * rInner, y0, cz + s1 * rInner];
      const i11 = [cx + c1 * rInner, y1, cz + s1 * rInner];
      const i01 = [cx + c0 * rInner, y1, cz + s0 * rInner];
      this.addQuad(mat, o00, o10, o11, o01, uvU);
      this.addQuad(mat, i10, i00, i01, i11, uvU);
      this.addQuad(mat, i01, o01, o11, i11, uvU);
      this.addQuad(mat, o00, i00, i10, o10, uvU);
    }
  }

  /**
   * Handles to outputs.
   * @returns {Record<string, any>}
   */
  toOutputs() {
    const mtlName = `${this.name}.mtl`;
    const texName = `${this.name}_tex.png`;
    const objLines = [`# PixoSpritz FF8 Procedural OBJ: ${this.name}`, `mtllib ${mtlName}`, `o ${this.name}`];
    for (const [x, y, z] of this.vertices) {
      objLines.push(`v ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
    }
    for (const [u, v] of this.uvs) {
      objLines.push(`vt ${u.toFixed(4)} ${v.toFixed(4)}`);
    }
    for (const [nx, ny, nz] of this.normals) {
      objLines.push(`vn ${nx.toFixed(4)} ${ny.toFixed(4)} ${nz.toFixed(4)}`);
    }
    for (const [mat, faces] of this.facesByMat.entries()) {
      if (faces.length === 0) continue;
      objLines.push(`usemtl ${mat}`);
      for (const tri of faces) {
        const fmt = tri.map(([vi, ti, ni]) => `${vi}/${ti}/${ni}`).join(' ');
        objLines.push(`f ${fmt}`);
      }
    }

    const mtlLines = [`# PixoSpritz FF8 Material Library: ${this.name}`];
    const paletteColors = [];
    for (const [mat, def] of Object.entries(this.materials)) {
      paletteColors.push(def.rgb);
      const kd = def.rgb.map((v) => (v / 255).toFixed(3)).join(' ');
      const ke = (def.ke || [0, 0, 0]).map((v) => v.toFixed(3)).join(' ');
      mtlLines.push(`newmtl ${mat}`);
      mtlLines.push(`Ka 0.25 0.25 0.28`);
      mtlLines.push(`Kd ${kd}`);
      mtlLines.push(`Ks 0.20 0.22 0.25`);
      mtlLines.push(`Ke ${ke}`);
      mtlLines.push(`d ${def.alpha ?? 1}`);
      mtlLines.push(`map_Kd ${texName}`);
    }

    return {
      objPath: `models/${this.name}.obj`,
      objText: `${objLines.join('\n')}\n`,
      mtlPath: `models/${mtlName}`,
      mtlText: `${mtlLines.join('\n')}\n`,
      texPath: `models/${texName}`,
      texPng: makePaletteTexture(paletteColors),
    };
  }
}

/**
 * Builds balamb garden ext.
 * @returns {*}
 */
function buildBalambGardenExt() {
  const m = new ObjMeshBuilder('balamb_garden_ext', {
    steel_white: { rgb: [222, 232, 240] },
    steel_trim: { rgb: [112, 134, 156] },
    cyan_halo: { rgb: [82, 224, 244], ke: [0.35, 0.85, 0.95] },
    garden_dome: { rgb: [168, 212, 236], alpha: 0.92 },
    gold_crest: { rgb: [232, 192, 92], ke: [0.18, 0.12, 0.02] },
  });
  // Base saucer platform & multi-tiered circular campus wings
  m.addCylinderFrustum('steel_trim', 0, 0, 0, 1.85, 1.72, 0.26, 20, 0.3);
  m.addRing('steel_white', 0, 0.26, 0, 0.92, 1.72, 0.24, 20, 0.1);
  // Signature floating/glowing cyan Garden outer ring
  m.addRing('cyan_halo', 0, 0.42, 0, 1.32, 1.54, 0.12, 24, 0.5);
  // Radial hangar / dorm spoke wings
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const wx = Math.cos(a) * 1.15;
    const wz = Math.sin(a) * 1.15;
    m.addBox('steel_white', wx, 0.38, wz, 0.55, 0.36, 0.55, 0.1);
    m.addBox('steel_trim', wx, 0.58, wz, 0.42, 0.06, 0.42, 0.3);
  }
  // Central translucent dome and towering Garden Bridge spire
  m.addCylinderFrustum('garden_dome', 0, 0.48, 0, 0.95, 0.56, 0.38, 18, 0.7);
  m.addCylinderFrustum('steel_white', 0, 0.86, 0, 0.32, 0.18, 0.82, 12, 0.1);
  m.addRing('cyan_halo', 0, 1.18, 0, 0.28, 0.44, 0.08, 16, 0.5);
  m.addCylinderFrustum('gold_crest', 0, 1.68, 0, 0.12, 0.02, 0.42, 8, 0.9);
  return m.toOutputs();
}

/**
 * Builds garden directory ring.
 * @returns {*}
 */
function buildGardenDirectoryRing() {
  const m = new ObjMeshBuilder('garden_directory_ring', {
    plinth_marble: { rgb: [212, 224, 234] },
    holo_cyan: { rgb: [92, 236, 250], ke: [0.45, 0.92, 1.0] },
    gold_bevel: { rgb: [224, 184, 86] },
  });
  m.addCylinderFrustum('plinth_marble', 0, 0, 0, 0.72, 0.62, 0.28, 16, 0.15);
  m.addRing('gold_bevel', 0, 0.28, 0, 0.48, 0.64, 0.08, 16, 0.85);
  m.addCylinderFrustum('holo_cyan', 0, 0.36, 0, 0.16, 0.12, 1.18, 12, 0.5);
  m.addRing('holo_cyan', 0, 0.84, 0, 0.38, 0.52, 0.06, 18, 0.5);
  m.addRing('holo_cyan', 0, 1.24, 0, 0.24, 0.36, 0.05, 16, 0.5);
  return m.toOutputs();
}

/**
 * Builds balamb town ext.
 * @returns {*}
 */
function buildBalambTownExt() {
  const m = new ObjMeshBuilder('balamb_town_ext', {
    stucco_wall: { rgb: [236, 228, 212] },
    terracotta_roof: { rgb: [188, 92, 62] },
    harbor_wood: { rgb: [132, 94, 58] },
    sea_trim: { rgb: [72, 132, 164] },
  });
  // Seaside hotel & station houses + wooden Balamb harbor dock
  m.addBox('stucco_wall', -0.45, 0.36, -0.15, 0.68, 0.72, 0.56, 0.15);
  m.addCylinderFrustum('terracotta_roof', -0.45, 0.72, -0.15, 0.48, 0.04, 0.34, 4, 0.4);
  m.addBox('stucco_wall', 0.38, 0.28, -0.22, 0.58, 0.56, 0.48, 0.15);
  m.addCylinderFrustum('terracotta_roof', 0.38, 0.56, -0.22, 0.42, 0.04, 0.28, 4, 0.4);
  m.addBox('harbor_wood', 0.05, 0.08, 0.48, 1.15, 0.14, 0.36, 0.65);
  m.addBox('sea_trim', -0.35, 0.24, 0.48, 0.08, 0.32, 0.08, 0.9);
  m.addBox('sea_trim', 0.45, 0.24, 0.48, 0.08, 0.32, 0.08, 0.9);
  return m.toOutputs();
}

/**
 * Builds fire cavern arch.
 * @returns {*}
 */
function buildFireCavernArch() {
  const m = new ObjMeshBuilder('fire_cavern_arch', {
    basalt_dark: { rgb: [64, 52, 54] },
    basalt_mid: { rgb: [98, 72, 64] },
    ember_core: { rgb: [255, 112, 34], ke: [0.95, 0.38, 0.06] },
  });
  m.addBox('basalt_dark', -0.62, 0.68, 0, 0.44, 1.36, 0.64, 0.15);
  m.addBox('basalt_dark', 0.62, 0.68, 0, 0.44, 1.36, 0.64, 0.15);
  m.addBox('basalt_mid', 0, 1.38, 0, 1.54, 0.42, 0.68, 0.5);
  m.addCylinderFrustum('basalt_dark', -0.28, 1.56, 0, 0.24, 0.04, 0.48, 6, 0.15);
  m.addCylinderFrustum('basalt_dark', 0.28, 1.56, 0, 0.22, 0.04, 0.42, 6, 0.15);
  m.addBox('ember_core', 0, 0.54, -0.05, 0.72, 0.96, 0.22, 0.85);
  return m.toOutputs();
}

/**
 * Builds world pine.
 * @returns {*}
 */
function buildWorldPine() {
  const m = new ObjMeshBuilder('world_pine', {
    trunk_bark: { rgb: [92, 64, 42] },
    pine_dark: { rgb: [38, 92, 54] },
    pine_light: { rgb: [64, 128, 74] },
  });
  m.addCylinderFrustum('trunk_bark', 0, 0, 0, 0.12, 0.08, 0.48, 8, 0.15);
  m.addCylinderFrustum('pine_dark', 0, 0.36, 0, 0.58, 0.14, 0.58, 9, 0.5);
  m.addCylinderFrustum('pine_light', 0, 0.72, 0, 0.44, 0.10, 0.52, 9, 0.85);
  m.addCylinderFrustum('pine_light', 0, 1.06, 0, 0.26, 0.02, 0.42, 8, 0.85);
  return m.toOutputs();
}

/**
 * Builds balamb harbor ship.
 * @returns {*}
 */
function buildBalambHarborShip() {
  // Multi-tiered Octopath-inspired caravel docked at Balamb Harbor pier
  const m = new ObjMeshBuilder('balamb_harbor_ship', {
    hull_oak: { rgb: [134, 92, 58] },
    hull_trim: { rgb: [216, 206, 186] },
    crimson_stern: { rgb: [168, 38, 48] },
    sail_cream: { rgb: [236, 228, 208] },
    gold_rail: { rgb: [224, 182, 82] },
    lantern_glow: { rgb: [255, 206, 98], ke: [0.95, 0.72, 0.25] },
  });
  const col = (i) => (i + 0.5) / 6;
  // Lower hull + white-oak upper planking + crimson quarterdeck rail
  m.addBox('hull_oak', 0, 0.22, 0, 2.1, 0.44, 0.78, col(0));
  m.addBox('hull_trim', 0, 0.50, 0, 1.95, 0.16, 0.74, col(1));
  // Raised stern castle & crimson ornamental gallery + lantern pods
  m.addBox('crimson_stern', 0.78, 0.76, 0, 0.64, 0.36, 0.72, col(2));
  m.addBox('gold_rail', 0.78, 0.96, 0.34, 0.64, 0.08, 0.05, col(4));
  m.addBox('gold_rail', 0.78, 0.96, -0.34, 0.64, 0.08, 0.05, col(4));
  m.addBox('lantern_glow', 1.08, 0.86, 0.24, 0.12, 0.18, 0.12, col(5));
  m.addBox('lantern_glow', 1.08, 0.86, -0.24, 0.12, 0.18, 0.12, col(5));
  // Raised forecastle + bowsprit spar
  m.addBox('crimson_stern', -0.82, 0.68, 0, 0.48, 0.24, 0.62, col(2));
  m.addBox('hull_oak', -1.25, 0.74, 0, 0.56, 0.08, 0.08, col(0));
  // Foremast & mainmast + cross-yards + billowing cream sails
  for (const [mx, h_m, w_s] of [
    [-0.25, 1.65, 0.66],
    [0.28, 1.85, 0.74],
  ]) {
    m.addCylinderFrustum('hull_oak', mx, 0.56, 0, 0.055, 0.035, h_m, 8, col(0));
    m.addBox('hull_oak', mx, 0.56 + h_m * 0.68, 0, 0.07, 0.06, w_s * 1.15, col(0));
    m.addBox('sail_cream', mx - 0.06, 0.56 + h_m * 0.46, 0, 0.08, h_m * 0.44, w_s, col(3));
    m.addBox('crimson_stern', mx + 0.08, 0.56 + h_m * 0.94, 0, 0.22, 0.09, 0.04, col(2));
  }
  return m.toOutputs();
}

/**
 * Handles generate ff8 models.
 * @returns {Array<any>}
 */
export function generateFF8Models() {
  return [
    buildBalambGardenExt(),
    buildGardenDirectoryRing(),
    buildBalambTownExt(),
    buildFireCavernArch(),
    buildWorldPine(),
    buildBalambHarborShip(),
  ];
}
