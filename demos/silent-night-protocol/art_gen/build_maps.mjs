#!/usr/bin/env node
/**
 * Silent Night Protocol v3.0 — Moody Midnight Holiday Noir & Compact Diorama Maps
 *
 * Key upgrades over v2.0:
 * - Moody Christmas Eve midnight lighting (sunIntensity 0.14-0.18, cool indigo ambient)
 *   so amber streetlamps, glowing Tudor cottages, red alert beacons, and cyan aurora
 *   canals dramatically carve the dark snow.
 * - Softened focalShift (focusRange 0.44, blurAmount 0.35, bokehBoost 0.28) keeps
 *   distant cottages, spires, and foreground details crisp.
 * - Compact cinematic 22x18 aurora_plaza with unclipped lantern spire [5.8], natural
 *   SNOW_DRIFT base (scattered SNOW_HOLLY accents + snow-pile drifts), 3D diorama-parapet
 *   balustrades replacing slatted RAIL_WALL cubes on BOTH aurora_plaza & grand_workshop,
 *   and inset south/west parapets so zero floating outer void wall strip appears.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO = path.resolve(__dirname, '..');

const SSAO = { enabled: true, intensity: 0.46, radius: 2.2, bias: 0.08, maxDistance: 4.5 };
const CRISP_DOF = { enabled: true, focusY: 0.5, focusRange: 0.44, blurAmount: 0.35, bokehBoost: 0.28 };

function writeMap(id, w, h, builder) {
  const cells = Array.from({ length: h }, () => Array(w).fill('VOID'));
  const heights = Array.from({ length: h }, () => Array(w).fill(0));
  const attrs = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => ({ walkable: false, invisible: true }))
  );

  const inBounds = (x, y) => x >= 0 && y >= 0 && x < w && y < h;

  const setTile = (x, y, tile, z = 1.0, walkable = true, extra = null) => {
    if (!inBounds(x, y)) return;
    cells[y][x] = tile;
    heights[y][x] = z;
    attrs[y][x] = { walkable, ...(extra || {}) };
    if (tile === 'VOID') attrs[y][x].invisible = true;
  };

  const fillRect = (x0, y0, x1, y1, tile, z = 1.0, walkable = true, extra = null) => {
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
        setTile(x, y, tile, z, walkable, extra);
      }
    }
  };

  const clearVoid = (x0, y0, x1, y1) => {
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
        cells[y][x] = 'VOID';
        heights[y][x] = 0;
        attrs[y][x] = { walkable: false, invisible: true };
      }
    }
  };

  const carveOctagon = (cx, cy, rx, ry, tile, z = 1.0, walkable = true) => {
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, Math.ceil(cy + ry)); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(w - 1, Math.ceil(cx + rx)); x++) {
        const dx = Math.abs(x - cx) / rx;
        const dy = Math.abs(y - cy) / ry;
        if (dx + dy <= 1.48 && dx <= 1.0 && dy <= 1.0) {
          setTile(x, y, tile, z, walkable);
        }
      }
    }
  };

  const stairCell = (x, y, tile, z, stairsDir, upperZ) => {
    setTile(x, y, tile, z, true, { elevationType: 'stairs', stairsDir, upperZ });
  };

  const bridgeCell = (x, y, tile = 'AURORA_WATER', z = 0.25, upperZ = 1.0) => {
    setTile(x, y, tile, z, true, { elevationType: 'bridge', upperZ, invisible: true, underpassWalkable: false });
  };

  const mapJson = builder({ cells, heights, attrs, fillRect, clearVoid, carveOctagon, setTile, stairCell, bridgeCell, w, h });
  mapJson.tileset = 'silent_night';
  mapJson.bounds = [0, 0, w, h];
  mapJson.voidZ = 0.0;
  mapJson.mode = 'noir_stealth';

  for (const sp of mapJson.sprites || []) {
    const [sx, sy] = sp.pos;
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) {
      throw new Error(`[${id}] sprite ${sp.id} OOB [${sx},${sy}]`);
    }
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);
    if (cells[iy][ix] === 'VOID') {
      throw new Error(`[${id}] sprite ${sp.id} placed on VOID at [${ix},${iy}]`);
    }
    const a = attrs[iy][ix];
    if (!a.walkable) {
      throw new Error(`[${id}] sprite ${sp.id} placed on unwalkable ${cells[iy][ix]} at [${ix},${iy}]`);
    }
    const groundZ = a.elevationType === 'bridge' ? a.upperZ : heights[iy][ix];
    sp.pos = [sx, sy, groundZ];
  }

  for (const p of mapJson.portals || []) {
    const [px, py] = p.pos;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    if (!inBounds(ix, iy) || cells[iy][ix] === 'VOID' || !attrs[iy][ix].walkable) {
      throw new Error(`[${id}] portal ${p.id} on invalid cell [${ix},${iy}] (${cells[iy]?.[ix]})`);
    }
    p.pos = [px, py, heights[iy][ix]];
  }

  if ((mapJson.lights || []).length > 20) {
    throw new Error(`[${id}] light cap exceeded (${mapJson.lights.length})`);
  }

  const dir = path.join(DEMO, 'maps', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cells.json'), JSON.stringify(cells, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'heights.json'), JSON.stringify(heights, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'attributes.json'), JSON.stringify(attrs, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'map.json'), JSON.stringify(mapJson, null, 2) + '\n');
  let activeCells = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (cells[y][x] !== 'VOID') activeCells++;
  console.log(`[map] ${id} (${w}x${h}, ${activeCells}/${w * h} active cells, ${mapJson.sprites.length} sprites, ${mapJson.objects.length} models, ${mapJson.lights.length} lights)`);
}

// ============================================================================
// ZONE 1: AURORA PLAZA (22x18) — Compact Cinematic Midnight Noir Diorama
// ============================================================================
writeMap('aurora_plaza', 22, 18, ({ fillRect, setTile, stairCell, bridgeCell }) => {
  // Seamless deep frozen aurora moat/lake perimeter — ZERO ugly void edges or dangling skirts!
  fillRect(0, 0, 21, 17, 'AURORA_WATER', 0.25, false);
  // Natural SNOW_DRIFT alpine island rising cleanly out of the aurora lake
  fillRect(3, 5, 18, 15, 'SNOW_DRIFT', 1.0, true);
  fillRect(1, 6, 4, 13, 'SNOW_DRIFT', 1.0, true);     // West Express Courtyard
  fillRect(17, 5, 20, 12, 'SNOW_DRIFT', 1.0, true);   // East Clockmaker Alley
  fillRect(7, 15, 15, 16, 'SNOW_DRIFT', 1.0, true);   // South entry apron
  // Round island corners gently back into AURORA_WATER lake
  setTile(1, 6, 'AURORA_WATER', 0.25, false); setTile(1, 13, 'AURORA_WATER', 0.25, false);
  setTile(20, 5, 'AURORA_WATER', 0.25, false); setTile(20, 12, 'AURORA_WATER', 0.25, false);
  setTile(7, 16, 'AURORA_WATER', 0.25, false); setTile(15, 16, 'AURORA_WATER', 0.25, false);
  // Sparse individual SNOW_HOLLY accent clusters only
  setTile(7, 14, 'SNOW_HOLLY', 1.0, true);
  setTile(15, 14, 'SNOW_HOLLY', 1.0, true);
  setTile(10, 15, 'SNOW_HOLLY', 1.0, true);
  setTile(13, 15, 'SNOW_HOLLY', 1.0, true);
  setTile(3, 13, 'SNOW_HOLLY', 1.0, true);
  // Central cobblestone square + ornate Solstice Astrolabe Fountain medallion
  fillRect(8, 6, 15, 14, 'ICY_COBBLE', 1.0, true);
  fillRect(10, 9, 13, 12, 'ASTROLABE_FLOOR', 1.0, true);
  fillRect(11, 13, 12, 16, 'ICY_COBBLE', 1.0, true);
  // Elevated North Workshop Terrace (z=2.0) + Rocky North Ridge (z=2.5)
  fillRect(4, 1, 17, 4, 'ICY_COBBLE', 2.0, true);
  fillRect(5, 0, 16, 1, 'SNOW_DRIFT', 2.5, true);
  setTile(4, 1, 'AURORA_WATER', 0.25, false); setTile(17, 1, 'AURORA_WATER', 0.25, false);
  // Twin stone stairs up to Workshop Terrace (z=1.0 -> 2.0)
  stairCell(9, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(10, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(9, 4, 'STAIR_N', 1.67, 'N', 2.0);
  stairCell(10, 4, 'STAIR_N', 1.67, 'N', 2.0);
  stairCell(13, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(14, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(13, 4, 'STAIR_N', 1.67, 'N', 2.0);
  stairCell(14, 4, 'STAIR_N', 1.67, 'N', 2.0);
  // Curving diagonal western Aurora Canal (z=0.25)
  fillRect(5, 5, 6, 9, 'AURORA_WATER', 0.25, false);
  fillRect(4, 9, 5, 14, 'AURORA_WATER', 0.25, false);
  // Twin 3D Bridges spanning the canal
  bridgeCell(4, 11, 'AURORA_WATER', 0.25, 1.0);
  bridgeCell(5, 11, 'AURORA_WATER', 0.25, 1.0);
  bridgeCell(4, 12, 'AURORA_WATER', 0.25, 1.0);
  bridgeCell(5, 12, 'AURORA_WATER', 0.25, 1.0);
  bridgeCell(5, 7, 'AURORA_WATER', 0.25, 1.0);
  bridgeCell(6, 7, 'AURORA_WATER', 0.25, 1.0);
  // West Express Courtyard landing
  fillRect(2, 7, 3, 12, 'ICY_COBBLE', 1.0, true);
  // East Clockmaker's Alley paved courtyard + brick cover wall with flanking gap
  fillRect(17, 6, 19, 11, 'ICY_COBBLE', 1.0, true);
  setTile(17, 8, 'BRICK_WALL', 1.0, false);
  // Soft moonlit-shaded cobblestone cover pockets (no harsh black boxes!)
  setTile(8, 12, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(8, 13, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(14, 12, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(15, 12, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(18, 10, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(18, 11, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(2, 10, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(7, 7, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  // Alert beacon tiles flanking Workshop arch
  setTile(8, 3, 'ALERT_BEACON', 2.0, true);
  setTile(15, 3, 'ALERT_BEACON', 2.0, true);

  return {
    name: 'Aurora Plaza — Lockdown Sector 01',
    onLoad: 'zone/aurora_plaza_load',
    audioSrc: 'audio/music/aurora_plaza.ogg',
    skyboxShader: 'texture',
    skyboxTexture: 'textures/skybox_aurora_alert.png',
    atmosphere: {
      sunDirection: [-0.28, 0.48, 0.82], sunColor: [0.46, 0.64, 0.96], sunIntensity: 0.16,
      skyAmbient: [0.1, 0.14, 0.28], groundAmbient: [0.05, 0.06, 0.12],
      fogColor: [0.06, 0.09, 0.2], fogDensity: 0.0085, fogNear: 38, fogFar: 112,
      rimLightColor: [0.58, 0.78, 1.0], rimLightStrength: 0.48, wetness: 0.36, windStrength: 0.26,
      shadows: { enabled: true, softness: 0.55, bias: 0.0045, resolution: 1024 },
    },
    postProcessing: {
      ssao: SSAO,
      toneMap: { enabled: true, mode: 'aces', exposure: 1.04, contrast: 1.2, saturation: 1.12 },
      bloom: { enabled: true, threshold: 0.78, intensity: 0.26, radius: 1.5 },
      focalShift: CRISP_DOF,
      vignette: { enabled: true, intensity: 0.28, softness: 0.72 },
    },
    emitters: [
      { id: 'plaza_snow', position: [11, 9, 5.8], preset: 'snow', rate: 22, area: [20, 16, 4.2] },
      { id: 'canal_mist', position: [5.0, 10, 0.6], preset: 'mist', rate: 6, area: [2.2, 9, 0.45] },
      { id: 'chimney_smoke', position: [8.0, 1.8, 5.4], preset: 'smoke', rate: 4 },
      { id: 'memorial_embers', position: [11.5, 11.4, 2.0], preset: 'embers', rate: 4, area: [0.6, 0.6, 0.4] },
      { id: 'watch_glint_fx', position: [13.2, 10.8, 1.6], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'ribbon_glint_fx', position: [3.2, 12.2, 1.6], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'toy_1_fx', position: [2.8, 6.8, 1.5], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
    ],
    decals: [
      { id: 'crime_ring', pos: [11.5, 10.9, 1.02], shape: 'ring', size: 2.0, color: [0.96, 0.2, 0.24], opacity: 0.65 },
      { id: 'watch_glint', pos: [13.2, 10.8, 1.02], shape: 'circle', size: 0.52, color: [1.0, 0.84, 0.32], opacity: 0.55 },
    ],
    lights: [
      { id: 'alert_west', type: 'point', pos: [8.2, 3.0, 3.8], color: [1.0, 0.16, 0.2], intensity: 2.1, range: 7.5, flicker: { amount: 0.45, speed: 6 } },
      { id: 'alert_east', type: 'point', pos: [15.2, 3.0, 3.8], color: [1.0, 0.16, 0.2], intensity: 2.1, range: 7.5, flicker: { amount: 0.45, speed: 6 } },
      { id: 'fountain_gold', type: 'point', pos: [11.5, 10.2, 3.6], color: [1.0, 0.78, 0.38], intensity: 2.4, range: 9.0 },
      { id: 'station_cyan', type: 'point', pos: [2.8, 9.8, 3.2], color: [0.36, 0.88, 1.0], intensity: 1.9, range: 7.0 },
      { id: 'alley_amber', type: 'point', pos: [18.6, 10.4, 3.4], color: [1.0, 0.7, 0.28], intensity: 2.0, range: 7.0 },
      { id: 'gate_lantern', type: 'point', pos: [11.5, 2.8, 4.2], color: [1.0, 0.82, 0.42], intensity: 2.2, range: 7.5 },
      { id: 'lamp_w_glow', type: 'point', pos: [8.6, 13.6, 3.4], color: [1.0, 0.72, 0.3], intensity: 2.0, range: 6.5 },
      { id: 'lamp_e_glow', type: 'point', pos: [14.8, 13.6, 3.4], color: [1.0, 0.72, 0.3], intensity: 2.0, range: 6.5 },
      { id: 'spire_glow', type: 'point', pos: [5.6, 2.4, 6.2], color: [1.0, 0.78, 0.34], intensity: 2.2, range: 9.5 },
      { id: 'memorial_glow', type: 'point', pos: [11.5, 11.4, 2.4], color: [1.0, 0.78, 0.34], intensity: 1.8, range: 4.5 },
      { id: 'watch_glow', type: 'point', pos: [13.2, 10.8, 2.0], color: [1.0, 0.88, 0.45], intensity: 1.4, range: 3.5 },
      { id: 'fusebox_light', type: 'point', pos: [19.4, 7.6, 2.2], color: [1.0, 0.25, 0.2], intensity: 1.8, range: 4.5, flicker: { amount: 0.4, speed: 7 } },
    ],
    portals: [
      { id: 'to_workshop', pos: [11.5, 2.8, 2.0], targetMap: 'grand_workshop', targetPortal: 'from_plaza' },
    ],
    objects: [
      // Hero North Terrace Skyline — spire scaled to 5.8 so peak stays UNCLIPPED!
      { id: 'lantern_spire', type: 'diorama-lantern-tower', pos: [5.6, 2.4, 2.0], scale: [5.8, 5.8, 5.8], emissiveStrength: 1.25, contactFootprint: [0.35, 0.35] },
      { id: 'workshop_arch', type: 'diorama-stone-arch', pos: [11.5, 2.4, 2.0], scale: [3.9, 3.9, 3.9], blocking: false, contactMode: 'none' },
      { id: 'cottage_nw', type: 'diorama-cottage-mid', pos: [8.0, 1.8, 2.0], scale: [3.8, 3.8, 3.8], emissiveStrength: 1.25, contactFootprint: [0.42, 0.28] },
      { id: 'cottage_ne', type: 'diorama-cottage-slate', pos: [15.2, 1.8, 2.0], scale: [3.9, 3.9, 3.9], emissiveStrength: 1.25, contactFootprint: [0.42, 0.28] },
      { id: 'crag_nw', type: 'diorama-rock-crag', pos: [10.0, 0.5, 2.5], scale: [2.5, 2.5, 2.5], contactFootprint: [0.45, 0.4] },
      { id: 'crag_ne', type: 'diorama-rock-crag', pos: [13.2, 0.5, 2.5], scale: [2.6, 2.6, 2.6], contactFootprint: [0.45, 0.4] },
      // Real 3D stone parapets replacing slatted RAIL_WALL cubes on terrace ledges!
      { id: 'terrace_rail_w1', type: 'diorama-parapet', pos: [6.4, 4.3, 2.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'terrace_rail_w2', type: 'diorama-parapet', pos: [8.1, 4.3, 2.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'terrace_rail_e1', type: 'diorama-parapet', pos: [15.8, 4.3, 2.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      // East Alley Tudor cottages
      { id: 'alley_cottage_n', type: 'diorama-cottage-thatch', pos: [19.8, 6.2, 1.0], rotation: [0, -90, 0], scale: [3.6, 3.6, 3.6], emissiveStrength: 1.25, contactFootprint: [0.35, 0.35] },
      { id: 'alley_cottage_s', type: 'diorama-cottage-mid', pos: [19.8, 11.4, 1.0], rotation: [0, -90, 0], scale: [3.5, 3.5, 3.5], emissiveStrength: 1.25, contactFootprint: [0.35, 0.35] },
      // Central Plaza Fountain & Flanking Hero Trees
      { id: 'plaza_fountain', type: 'diorama-fountain', pos: [11.5, 10.2, 1.0], scale: [2.35, 2.35, 2.35], contactFootprint: [0.65, 0.65] },
      { id: 'memorial_pedestal', type: 'velvet-vitrine-pedestal', pos: [11.5, 11.4, 1.0], scale: [1.15, 1.15, 1.15], blocking: false, contactMode: 'none' },
      { id: 'memorial_wreath', type: 'wreath-decorated', pos: [11.5, 11.4, 1.55], scale: [1.25, 1.25, 1.25], blocking: false, contactMode: 'none' },
      { id: 'memorial_lantern', type: 'lantern', pos: [11.5, 11.4, 1.0], scale: [1.35, 1.35, 1.35], emissiveStrength: 1.4, blocking: false, contactMode: 'none' },
      { id: 'clue_watch_obj', type: 'lampRoundTable', pos: [13.2, 10.8, 1.0], scale: [0.95, 0.95, 0.95], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'clue_ribbon_obj', type: 'chest', pos: [3.2, 12.2, 1.0], scale: [0.85, 0.85, 0.85], emissiveStrength: 1.25, blocking: false, contactMode: 'none' },
      { id: 'toy_1_obj', type: 'present-a-cube', pos: [2.8, 6.8, 1.0], scale: [0.64, 0.64, 0.64], emissiveStrength: 1.3, blocking: false, contactMode: 'none' },
      { id: 'fusebox_obj', type: 'ashen-gothic-brazier', pos: [19.4, 7.6, 1.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.4, blocking: false, contactMode: 'none' },
      { id: 'workshop_gate_obj', type: 'velvet-vitrine-pedestal', pos: [11.5, 2.8, 2.0], scale: [1.15, 1.15, 1.15], blocking: false, contactMode: 'none' },
      { id: 'workshop_gate_lantern', type: 'lantern', pos: [11.5, 2.8, 2.0], scale: [1.45, 1.45, 1.45], emissiveStrength: 1.5, blocking: false, contactMode: 'none' },
      { id: 'locker_plaza_crate', type: 'diorama-crate', pos: [7.9, 13.0, 1.0], scale: [0.78, 0.78, 0.78], blocking: false },
      { id: 'locker_plaza_barrel', type: 'diorama-barrel', pos: [8.5, 13.2, 1.0], scale: [0.76, 0.76, 0.76], blocking: false },
      { id: 'coast_crag_w', type: 'diorama-rock-crag', pos: [2.2, 4.4, 0.25], scale: [2.6, 2.6, 2.6], blocking: false },
      { id: 'coast_crag_e', type: 'diorama-rock-crag', pos: [19.4, 3.8, 0.25], scale: [2.8, 2.8, 2.8], blocking: false },
      { id: 'coast_pine_nw', type: 'tree-snow-a', pos: [1.4, 3.2, 0.25], scale: [3.2, 3.2, 3.2], swayWeight: 0.14, blocking: false },
      { id: 'coast_pine_ne', type: 'tree-snow-b', pos: [20.2, 2.8, 0.25], scale: [3.4, 3.4, 3.4], swayWeight: 0.14, blocking: false },
      { id: 'tree_hero_w', type: 'tree-decorated-snow', pos: [7.8, 8.6, 1.0], scale: [3.2, 3.2, 3.2], swayWeight: 0.14, contactFootprint: [0.28, 0.28] },
      { id: 'tree_hero_e', type: 'tree-decorated-snow', pos: [15.6, 8.6, 1.0], scale: [3.2, 3.2, 3.2], swayWeight: 0.14, contactFootprint: [0.28, 0.28] },
      { id: 'pine_sw', type: 'tree-snow-a', pos: [6.8, 14.2, 1.0], scale: [2.8, 2.8, 2.8], swayWeight: 0.18, blocking: false },
      { id: 'pine_se', type: 'tree-snow-b', pos: [16.4, 14.0, 1.0], scale: [2.9, 2.9, 2.9], swayWeight: 0.18, blocking: false },
      // Twin 3D Canal Bridges
      { id: 'bridge_south_stone', type: 'diorama-stone-bridge', pos: [5.0, 12.0, 1.0], scale: [3.0, 3.0, 3.0], blocking: false, contactMode: 'none' },
      { id: 'bridge_north_wood', type: 'diorama-wood-bridge', pos: [6.0, 7.5, 1.0], scale: [3.0, 3.0, 3.0], blocking: false, contactMode: 'none' },
      // West Express Courtyard
      { id: 'express_wagon', type: 'diorama-covered-wagon', pos: [2.4, 8.0, 1.0], rotation: [0, 72, 0], scale: [2.6, 2.6, 2.6], contactFootprint: [0.42, 0.34] },
      { id: 'station_stall', type: 'diorama-stall', pos: [2.4, 11.8, 1.0], rotation: [0, 90, 0], scale: [1.3, 1.3, 1.3], contactFootprint: [0.65, 0.55] },
      // Inset parapets & fences (>= 0.5 tiles inside solid ground — ZERO floating void strip!)
      { id: 'parapet_s1', type: 'diorama-parapet', pos: [8.8, 14.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'parapet_s2', type: 'diorama-parapet', pos: [14.6, 14.8, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      // Human-scale Streetlamps
      { id: 'lamp_sw', type: 'diorama-streetlamp', pos: [8.6, 13.6, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 1.2, contactFootprint: [0.14, 0.14] },
      { id: 'lamp_se', type: 'diorama-streetlamp', pos: [14.8, 13.6, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 1.2, contactFootprint: [0.14, 0.14] },
      { id: 'lamp_nw', type: 'diorama-streetlamp', pos: [8.4, 6.2, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 1.2, contactFootprint: [0.14, 0.14] },
      { id: 'lamp_ne', type: 'diorama-streetlamp', pos: [15.4, 6.2, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 1.2, contactFootprint: [0.14, 0.14] },
      // Props & natural snow drifts
      { id: 'bench_w', type: 'diorama-bench', pos: [9.0, 10.6, 1.0], rotation: [0, 90, 0], scale: [1.8, 1.8, 1.8], blocking: false, contactMode: 'none' },
      { id: 'bench_e', type: 'diorama-bench', pos: [14.6, 10.6, 1.0], rotation: [0, -90, 0], scale: [1.8, 1.8, 1.8], blocking: false, contactMode: 'none' },
      { id: 'crate_w', type: 'diorama-crate', pos: [8.0, 12.2, 1.0], scale: [0.72, 0.72, 0.72] },
      { id: 'crate_e', type: 'diorama-crate', pos: [15.4, 12.2, 1.0], scale: [0.72, 0.72, 0.72] },
      { id: 'barrel_alley', type: 'diorama-barrel', pos: [18.4, 9.8, 1.0], scale: [0.7, 0.7, 0.7] },
      { id: 'sacks_w', type: 'diorama-sacks', pos: [3.6, 9.2, 1.0], scale: [0.78, 0.78, 0.78], blocking: false },
      { id: 'snow_pile_1', type: 'snow-pile', pos: [7.6, 14.6, 1.0], scale: [1.0, 1.0, 1.0], blocking: false },
      { id: 'snow_pile_2', type: 'snow-pile', pos: [15.6, 14.6, 1.0], scale: [1.0, 1.0, 1.0], blocking: false },
      { id: 'present_1', type: 'present-a-cube', pos: [10.4, 10.6, 1.0], scale: [0.46, 0.46, 0.46], blocking: false, contactMode: 'none' },
      { id: 'present_2', type: 'present-b-round', pos: [12.6, 10.4, 1.0], scale: [0.44, 0.44, 0.44], blocking: false, contactMode: 'none' },
    ],
    sprites: [
      { id: 'avatar', type: 'holly', pos: [11.5, 14.5, 1.0], facing: 'N' },
      { id: 'tinsel_npc', type: 'tinsel', pos: [18.6, 11.4, 1.0], facing: 'W', scripts: { onInteract: 'sprite/tinsel_talk' } },
      { id: 'pip_npc', type: 'pip', pos: [2.8, 10.2, 1.0], facing: 'E', scripts: { onInteract: 'sprite/pip_talk' } },
    ],
  };
});

// ============================================================================
// ZONE 2: GRAND WORKSHOP (26x22) — L-Wing Factory Forge & Die-Hard Study
// ============================================================================
writeMap('grand_workshop', 26, 22, ({ fillRect, clearVoid, setTile, stairCell }) => {
  fillRect(2, 6, 18, 20, 'WORKSHOP_PARQUET', 1.0, true);
  fillRect(7, 8, 16, 13, 'CLOCKWORK_GEARS', 1.0, true);
  fillRect(11, 6, 12, 20, 'VELVET_RUNNER', 1.0, true);
  fillRect(2, 1, 24, 4, 'WORKSHOP_PARQUET', 2.0, true);
  clearVoid(2, 1, 2, 1); clearVoid(24, 1, 24, 1);
  stairCell(8, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(9, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(8, 4, 'STAIR_N', 1.67, 'N', 2.0);
  stairCell(9, 4, 'STAIR_N', 1.67, 'N', 2.0);
  stairCell(15, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(16, 5, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(15, 4, 'STAIR_N', 1.67, 'N', 2.0);
  stairCell(16, 4, 'STAIR_N', 1.67, 'N', 2.0);
  setTile(11, 1, 'HEARTH_WALL', 2.0, false);
  setTile(12, 1, 'HEARTH_WALL', 2.0, false);
  setTile(11, 2, 'HEARTH_FIRE', 2.0, false);
  setTile(12, 2, 'HEARTH_FIRE', 2.0, false);
  fillRect(19, 6, 24, 17, 'CLOCKWORK_GRATE', 1.0, true);
  fillRect(19, 6, 19, 12, 'PIPE_WALL', 1.0, false);
  fillRect(19, 12, 24, 12, 'PIPE_WALL', 1.0, false);
  fillRect(21, 7, 23, 10, 'FESTIVE_RUG', 1.0, true);
  setTile(22, 14, 'VENT_GRATE', 1.0, true);
  setTile(22, 10, 'VENT_GRATE', 1.0, true);
  setTile(22, 2, 'VENT_GRATE', 2.0, true);
  setTile(7, 9, 'LASER_EMITTER_PAD', 1.0, true);
  setTile(16, 9, 'LASER_EMITTER_PAD', 1.0, true);
  setTile(7, 11, 'LASER_EMITTER_PAD', 1.0, true);
  setTile(16, 11, 'LASER_EMITTER_PAD', 1.0, true);
  clearVoid(2, 20, 3, 20); clearVoid(17, 20, 18, 20);
  setTile(4, 15, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(4, 16, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(4, 8, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(16, 15, 'SHADOW_ALCOVE', 1.0, true, { cover: true });

  return {
    name: 'Grand Workshop — Forge & Ducts',
    onLoad: 'zone/grand_workshop_load',
    audioSrc: 'audio/music/workshop_stealth.ogg',
    skyboxShader: 'night',
    atmosphere: {
      sunDirection: [-0.2, 0.35, 0.9], sunColor: [1.0, 0.72, 0.44], sunIntensity: 0.16,
      skyAmbient: [0.14, 0.11, 0.16], groundAmbient: [0.07, 0.05, 0.07],
      fogColor: [0.09, 0.06, 0.09], fogDensity: 0.008, fogNear: 34, fogFar: 102,
      rimLightColor: [1.0, 0.66, 0.34], rimLightStrength: 0.46, wetness: 0.2,
      shadows: { enabled: true, softness: 0.55, bias: 0.0045, resolution: 1024 },
    },
    postProcessing: {
      ssao: SSAO,
      toneMap: { enabled: true, mode: 'aces', exposure: 1.05, contrast: 1.2, saturation: 1.12 },
      bloom: { enabled: true, threshold: 0.78, intensity: 0.28, radius: 1.5 },
      focalShift: CRISP_DOF,
      vignette: { enabled: true, intensity: 0.32, softness: 0.7 },
    },
    emitters: [
      { id: 'forge_embers', position: [11.5, 2.2, 2.8], preset: 'embers', rate: 8, area: [2.2, 0.8, 0.6] },
      { id: 'wrench_fx', position: [21.6, 8.8, 1.6], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'blueprint_fx', position: [17.8, 2.6, 2.6], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'toy_2_fx', position: [23.2, 8.8, 1.5], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'toy_3_fx', position: [3.2, 18.4, 1.5], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'vent_boiler_fx', position: [22.0, 14.0, 1.2], preset: 'mist', rate: 5, area: [0.8, 0.8, 0.4] },
      { id: 'vent_study_fx', position: [22.0, 10.2, 1.2], preset: 'mist', rate: 5, area: [0.8, 0.8, 0.4] },
      { id: 'vent_mezz_fx', position: [22.0, 2.6, 2.2], preset: 'mist', rate: 5, area: [0.8, 0.8, 0.4] },
    ],
    lights: [
      { id: 'hearth_glow', type: 'point', pos: [11.5, 2.6, 3.8], color: [1.0, 0.56, 0.22], intensity: 2.5, range: 11.5, flicker: { amount: 0.25, speed: 5 } },
      { id: 'laser_l', type: 'point', pos: [7.5, 10.0, 2.1], color: [1.0, 0.2, 0.24], intensity: 1.8, range: 6.5, flicker: { amount: 0.3, speed: 7 } },
      { id: 'laser_r', type: 'point', pos: [16.5, 10.0, 2.1], color: [1.0, 0.2, 0.24], intensity: 1.8, range: 6.5, flicker: { amount: 0.3, speed: 7 } },
      { id: 'study_lamp', type: 'point', pos: [22.0, 8.8, 2.8], color: [1.0, 0.82, 0.44], intensity: 2.0, range: 7.5 },
      { id: 'forge_west', type: 'point', pos: [5.0, 14.5, 3.2], color: [1.0, 0.76, 0.38], intensity: 1.8, range: 8.0 },
      { id: 'b_red_l', type: 'point', pos: [5.4, 16.4, 2.3], color: [1.0, 0.22, 0.22], intensity: 1.9, range: 4.8 },
      { id: 'b_gold_l', type: 'point', pos: [11.5, 7.2, 2.3], color: [1.0, 0.78, 0.24], intensity: 1.9, range: 4.8 },
      { id: 'b_pine_l', type: 'point', pos: [17.2, 14.4, 2.3], color: [0.24, 0.96, 0.56], intensity: 1.9, range: 4.8 },
    ],
    portals: [
      { id: 'from_plaza', pos: [11.5, 19.2, 1.0], targetMap: 'aurora_plaza', targetPortal: 'to_workshop' },
      { id: 'to_archives', pos: [11.5, 3.0, 2.0], targetMap: 'solstice_archives', targetPortal: 'from_workshop' },
    ],
    objects: [
      { id: 'w_arch', type: 'diorama-stone-arch', pos: [11.5, 19.4, 1.0], scale: [3.9, 3.9, 3.9], blocking: false, contactMode: 'none' },
      // Real 3D stone parapets replacing slatted RAIL_WALL cubes on mezzanine edge!
      { id: 'w_rail_l1', type: 'diorama-parapet', pos: [4.2, 4.3, 2.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'w_rail_l2', type: 'diorama-parapet', pos: [6.2, 4.3, 2.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'w_rail_r1', type: 'diorama-parapet', pos: [18.0, 4.3, 2.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'w_col_1', type: 'column-large', pos: [6.4, 13.4, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'w_col_2', type: 'column-large', pos: [16.4, 13.4, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'w_col_3', type: 'column-large', pos: [6.4, 7.8, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'w_col_4', type: 'column-large', pos: [16.4, 7.8, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'w_brazier_l', type: 'ashen-gothic-brazier', pos: [9.8, 18.2, 1.0], scale: [1.5, 1.5, 1.5], emissiveStrength: 1.2 },
      { id: 'w_brazier_r', type: 'ashen-gothic-brazier', pos: [13.2, 18.2, 1.0], scale: [1.5, 1.5, 1.5], emissiveStrength: 1.2 },
      { id: 'w_desk', type: 'desk', pos: [9.0, 2.6, 2.0], scale: [1.4, 1.4, 1.4] },
      { id: 'w_chair', type: 'chairDesk', pos: [9.0, 1.9, 2.0], scale: [0.95, 0.95, 0.95], blocking: false },
      { id: 'w_study_desk', type: 'desk', pos: [21.6, 7.6, 1.0], scale: [1.4, 1.4, 1.4] },
      { id: 'w_chest', type: 'chest', pos: [23.2, 7.6, 1.0], scale: [0.9, 0.9, 0.9] },
      { id: 'w_tree', type: 'tree-decorated-snow', pos: [4.2, 2.2, 2.0], scale: [3.1, 3.1, 3.1] },
      { id: 'w_crate_1', type: 'diorama-crate', pos: [4.4, 12.2, 1.0], scale: [0.72, 0.72, 0.72] },
      { id: 'w_barrel_1', type: 'diorama-barrel', pos: [17.4, 16.4, 1.0], scale: [0.7, 0.7, 0.7] },
      { id: 'w_sacks', type: 'diorama-sacks', pos: [5.0, 18.0, 1.0], scale: [0.78, 0.78, 0.78] },
      { id: 'w_lamp_l', type: 'diorama-streetlamp', pos: [8.0, 2.6, 2.0], scale: [2.3, 2.3, 2.3], emissiveStrength: 1.2 },
      { id: 'w_lamp_r', type: 'diorama-streetlamp', pos: [15.0, 2.6, 2.0], scale: [2.3, 2.3, 2.3], emissiveStrength: 1.2 },
      { id: 'w_banner_l', type: 'banner-red', pos: [6.4, 1.6, 2.0], scale: [2.2, 2.2, 2.2], blocking: false },
      { id: 'w_banner_r', type: 'banner-green', pos: [16.4, 1.6, 2.0], scale: [2.2, 2.2, 2.2], blocking: false },
      { id: 'breaker_red_obj', type: 'ashen-gothic-brazier', pos: [5.4, 16.4, 1.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.4, blocking: false, contactMode: 'none' },
      { id: 'breaker_gold_obj', type: 'ashen-gothic-brazier', pos: [11.5, 7.2, 1.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.4, blocking: false, contactMode: 'none' },
      { id: 'breaker_pine_obj', type: 'ashen-gothic-brazier', pos: [17.2, 14.4, 1.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.4, blocking: false, contactMode: 'none' },
      { id: 'clue_wrench_obj', type: 'chest', pos: [21.6, 8.8, 1.0], scale: [0.85, 0.85, 0.85], emissiveStrength: 1.25, blocking: false, contactMode: 'none' },
      { id: 'clue_blueprint_obj', type: 'lampRoundTable', pos: [17.8, 2.6, 2.0], scale: [0.95, 0.95, 0.95], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'toy_2_obj', type: 'present-a-rectangle', pos: [23.2, 8.8, 1.0], scale: [0.66, 0.66, 0.66], emissiveStrength: 1.3, blocking: false, contactMode: 'none' },
      { id: 'toy_3_obj', type: 'present-b-round', pos: [3.2, 18.4, 1.0], scale: [0.64, 0.64, 0.64], emissiveStrength: 1.3, blocking: false, contactMode: 'none' },
      { id: 'locker_w1_barrel', type: 'diorama-barrel', pos: [3.5, 15.8, 1.0], scale: [0.78, 0.78, 0.78], blocking: false },
      { id: 'locker_w1_crate', type: 'diorama-crate', pos: [4.1, 15.6, 1.0], scale: [0.76, 0.76, 0.76], blocking: false },
    ],
    sprites: [
      { id: 'avatar', type: 'holly', pos: [11.5, 18.0, 1.0], facing: 'N' },
      { id: 'balthazar_npc', type: 'balthazar', pos: [8.2, 2.6, 2.0], facing: 'S', scripts: { onInteract: 'sprite/balthazar_talk' } },
      { id: 'sentinel_w1', type: 'sentinel', pos: [8.0, 14.0, 1.0], facing: 'E' },
      { id: 'sentinel_w2', type: 'sentinel', pos: [15.2, 7.6, 1.0], facing: 'W' },
    ],
  };
});

// ============================================================================
// ZONE 3: SOLSTICE ARCHIVES (26x20) — Octagonal Cathedral & Bookcase Cloisters
// ============================================================================
writeMap('solstice_archives', 26, 20, ({ fillRect, carveOctagon, setTile, stairCell }) => {
  carveOctagon(12.5, 9.5, 11.5, 8.5, 'WORKSHOP_PARQUET', 1.0, true);
  carveOctagon(12.5, 8.5, 4.6, 3.6, 'ASTROLABE_FLOOR', 2.0, true);
  stairCell(12, 12, 'STAIR_N', 1.5, 'N', 2.0);
  stairCell(13, 12, 'STAIR_N', 1.5, 'N', 2.0);
  stairCell(7, 8, 'STAIR_E', 1.5, 'E', 2.0);
  stairCell(18, 8, 'STAIR_W', 1.5, 'W', 2.0);
  fillRect(12, 13, 13, 17, 'VELVET_RUNNER', 1.0, true);
  fillRect(11, 2, 14, 4, 'ASTROLABE_FLOOR', 1.0, true);
  fillRect(6, 1, 8, 1, 'GLASS_WALL', 2.0, false);
  fillRect(17, 1, 19, 1, 'GLASS_WALL', 2.0, false);
  setTile(3, 8, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(3, 9, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(22, 8, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(22, 9, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(5, 14, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(20, 14, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(7, 11, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(18, 11, 'SHADOW_ALCOVE', 1.0, true, { cover: true });

  return {
    name: 'Solstice Archives — Astrolabe Rotunda',
    onLoad: 'zone/solstice_archives_load',
    audioSrc: 'audio/music/archives_noir.ogg',
    skyboxShader: 'night',
    atmosphere: {
      sunDirection: [0.15, 0.35, 0.9], sunColor: [0.64, 0.8, 1.0], sunIntensity: 0.14,
      skyAmbient: [0.1, 0.14, 0.28], groundAmbient: [0.05, 0.05, 0.1],
      fogColor: [0.06, 0.08, 0.18], fogDensity: 0.0085, fogNear: 32, fogFar: 98,
      rimLightColor: [0.95, 0.78, 0.44], rimLightStrength: 0.52, wetness: 0.22,
      shadows: { enabled: true, softness: 0.55, bias: 0.0045, resolution: 1024 },
    },
    postProcessing: {
      ssao: SSAO,
      toneMap: { enabled: true, mode: 'aces', exposure: 1.04, contrast: 1.2, saturation: 1.08 },
      bloom: { enabled: true, threshold: 0.76, intensity: 0.28, radius: 1.8 },
      focalShift: CRISP_DOF,
      vignette: { enabled: true, intensity: 0.34, softness: 0.68 },
    },
    emitters: [
      { id: 'archive_motes', position: [12.5, 8.5, 3.8], preset: 'fireflies', rate: 8, area: [12, 10, 2.5] },
      { id: 'cryptex_fx', position: [12.5, 3.6, 1.8], preset: 'fireflies', rate: 5, area: [0.6, 0.6, 0.5] },
      { id: 'ledger_fx', position: [20.6, 5.2, 1.6], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'manifest_fx', position: [4.6, 5.2, 1.6], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
      { id: 'toy_4_fx', position: [19.4, 14.6, 1.5], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
    ],
    lights: [
      { id: 'rotunda_gold', type: 'point', pos: [12.5, 8.5, 4.4], color: [1.0, 0.84, 0.44], intensity: 2.5, range: 11.5 },
      { id: 'cryptex_cyan', type: 'point', pos: [12.5, 3.4, 3.0], color: [0.42, 0.92, 1.0], intensity: 2.0, range: 7.5 },
      { id: 'stained_w', type: 'point', pos: [7.0, 2.2, 3.4], color: [0.32, 0.86, 0.82], intensity: 1.7, range: 7.0 },
      { id: 'stained_e', type: 'point', pos: [18.0, 2.2, 3.4], color: [0.32, 0.86, 0.82], intensity: 1.7, range: 7.0 },
      { id: 'emp_glow', type: 'point', pos: [6.0, 14.8, 2.4], color: [0.38, 0.9, 1.0], intensity: 1.8, range: 6.5 },
      { id: 'dial_l1', type: 'point', pos: [9.2, 8.8, 3.2], color: [1.0, 0.72, 0.3], intensity: 1.5, range: 4.2 },
      { id: 'dial_l2', type: 'point', pos: [15.8, 8.8, 3.2], color: [1.0, 0.72, 0.3], intensity: 1.5, range: 4.2 },
      { id: 'dial_l3', type: 'point', pos: [12.5, 6.2, 3.2], color: [1.0, 0.72, 0.3], intensity: 1.5, range: 4.2 },
    ],
    portals: [
      { id: 'from_workshop', pos: [12.5, 16.8, 1.0], targetMap: 'grand_workshop', targetPortal: 'to_archives' },
      { id: 'to_ducts', pos: [12.5, 2.2, 1.0], targetMap: 'subzero_ducts', targetPortal: 'from_archives' },
    ],
    objects: [
      { id: 'a_orrery', type: 'clockwork-pendulum-orrery', pos: [12.5, 8.5, 2.0], scale: [3.2, 3.2, 3.2] },
      { id: 'a_telescope', type: 'conservatory-brass-telescope', pos: [9.6, 6.6, 2.0], scale: [2.4, 2.4, 2.4] },
      { id: 'a_arch', type: 'diorama-stone-arch', pos: [12.5, 2.0, 1.0], scale: [4.0, 4.0, 4.0], blocking: false, contactMode: 'none' },
      { id: 'a_book_w1', type: 'bookcaseClosed', pos: [4.8, 6.8, 1.0], rotation: [0, 90, 0], scale: [2.3, 2.3, 2.3] },
      { id: 'a_book_w2', type: 'bookcaseOpen', pos: [4.8, 10.6, 1.0], rotation: [0, 90, 0], scale: [2.3, 2.3, 2.3] },
      { id: 'a_book_e1', type: 'bookcaseClosed', pos: [20.2, 6.8, 1.0], rotation: [0, -90, 0], scale: [2.3, 2.3, 2.3] },
      { id: 'a_book_e2', type: 'bookcaseOpen', pos: [20.2, 10.6, 1.0], rotation: [0, -90, 0], scale: [2.3, 2.3, 2.3] },
      { id: 'a_lamp_1', type: 'diorama-streetlamp', pos: [9.2, 11.4, 2.0], scale: [2.3, 2.3, 2.3], emissiveStrength: 1.2 },
      { id: 'a_lamp_2', type: 'diorama-streetlamp', pos: [15.8, 11.4, 2.0], scale: [2.3, 2.3, 2.3], emissiveStrength: 1.2 },
      { id: 'a_bench_w', type: 'diorama-bench', pos: [3.2, 12.6, 1.0], scale: [1.85, 1.85, 1.85], blocking: false },
      { id: 'a_bench_e', type: 'diorama-bench', pos: [21.8, 12.6, 1.0], scale: [1.85, 1.85, 1.85], blocking: false },
      { id: 'a_vitrine', type: 'velvet-vitrine-pedestal', pos: [12.5, 3.6, 1.0], scale: [1.3, 1.3, 1.3], blocking: false },
      { id: 'cryptex_obj', type: 'lantern', pos: [12.5, 3.6, 1.0], scale: [1.55, 1.55, 1.55], emissiveStrength: 1.6, blocking: false, contactMode: 'none' },
      { id: 'dial_1_obj', type: 'velvet-vitrine-pedestal', pos: [9.2, 8.8, 2.0], scale: [1.18, 1.18, 1.18], blocking: false, contactMode: 'none' },
      { id: 'dial_1_lantern', type: 'lantern', pos: [9.2, 8.8, 2.0], scale: [1.35, 1.35, 1.35], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'dial_2_obj', type: 'velvet-vitrine-pedestal', pos: [15.8, 8.8, 2.0], scale: [1.18, 1.18, 1.18], blocking: false, contactMode: 'none' },
      { id: 'dial_2_lantern', type: 'lantern', pos: [15.8, 8.8, 2.0], scale: [1.35, 1.35, 1.35], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'dial_3_obj', type: 'velvet-vitrine-pedestal', pos: [12.5, 6.2, 2.0], scale: [1.18, 1.18, 1.18], blocking: false, contactMode: 'none' },
      { id: 'dial_3_lantern', type: 'lantern', pos: [12.5, 6.2, 2.0], scale: [1.35, 1.35, 1.35], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'emp_drop_obj', type: 'candy-cane-red', pos: [6.0, 14.8, 1.0], scale: [1.55, 1.55, 1.55], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'emp_drop_chest', type: 'chest', pos: [6.0, 14.8, 1.0], scale: [0.82, 0.82, 0.82], blocking: false, contactMode: 'none' },
      { id: 'clue_ledger_obj', type: 'lampRoundTable', pos: [20.6, 5.2, 1.0], scale: [0.95, 0.95, 0.95], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'clue_manifest_obj', type: 'chest', pos: [4.6, 5.2, 1.0], scale: [0.85, 0.85, 0.85], emissiveStrength: 1.25, blocking: false, contactMode: 'none' },
      { id: 'toy_4_obj', type: 'present-a-cube', pos: [19.4, 14.6, 1.0], scale: [0.66, 0.66, 0.66], emissiveStrength: 1.3, blocking: false, contactMode: 'none' },
      { id: 'locker_a1_crate', type: 'diorama-crate', pos: [22.0, 11.2, 1.0], scale: [0.78, 0.78, 0.78], blocking: false },
    ],
    sprites: [
      { id: 'avatar', type: 'holly', pos: [12.5, 16.0, 1.0], facing: 'N' },
      { id: 'seraphina_npc', type: 'seraphina', pos: [12.5, 10.2, 2.0], facing: 'S', scripts: { onInteract: 'sprite/seraphina_talk' } },
      { id: 'sentinel_a1', type: 'sentinel', pos: [6.4, 7.2, 1.0], facing: 'S' },
      { id: 'sentinel_a2', type: 'sentinel', pos: [18.6, 7.2, 1.0], facing: 'S' },
      { id: 'sentinel_a3', type: 'sentinel', pos: [12.5, 14.2, 1.0], facing: 'E' },
    ],
  };
});

// ============================================================================
// ZONE 4: SUB-ZERO DUCTS (28x20) — Suspended Steel Catwalks Over Open VOID Abyss
// ============================================================================
writeMap('subzero_ducts', 28, 20, ({ fillRect, setTile, stairCell }) => {
  fillRect(1, 7, 5, 12, 'SECURITY_FLOOR', 1.0, true);
  fillRect(22, 7, 26, 12, 'SECURITY_FLOOR', 1.0, true);
  fillRect(6, 8, 21, 11, 'ICE_VAULT_FLOOR', 1.0, true);
  fillRect(10, 2, 15, 5, 'CLOCKWORK_GRATE', 2.0, true);
  fillRect(10, 14, 15, 17, 'CLOCKWORK_GRATE', 2.0, true);
  fillRect(19, 2, 24, 5, 'CLOCKWORK_GRATE', 2.0, true);
  fillRect(16, 3, 18, 4, 'CLOCKWORK_GRATE', 2.0, true);
  stairCell(10, 7, 'STAIR_N', 1.33, 'N', 1.66);
  stairCell(10, 6, 'STAIR_N', 1.67, 'N', 2.0);
  stairCell(10, 12, 'STAIR_S', 1.33, 'S', 1.66);
  stairCell(10, 13, 'STAIR_S', 1.67, 'S', 2.0);
  stairCell(22, 6, 'STAIR_N', 1.5, 'N', 2.0);
  setTile(7, 9, 'CRYO_VENT_TILE', 1.0, true);
  setTile(11, 10, 'CRYO_VENT_TILE', 1.0, true);
  setTile(15, 9, 'CRYO_VENT_TILE', 1.0, true);
  setTile(19, 10, 'CRYO_VENT_TILE', 1.0, true);
  setTile(3, 8, 'ALERT_BEACON', 1.0, true);
  setTile(24, 8, 'ALERT_BEACON', 1.0, true);
  setTile(9, 11, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(10, 8, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(16, 8, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(17, 11, 'SHADOW_ALCOVE', 1.0, true, { cover: true });
  setTile(20, 11, 'SHADOW_ALCOVE', 1.0, true, { cover: true });

  return {
    name: 'Sub-Zero Utility Catwalks',
    onLoad: 'zone/subzero_ducts_load',
    audioSrc: 'audio/music/ducts_tension.ogg',
    skyboxShader: 'night',
    atmosphere: {
      sunDirection: [-0.35, 0.35, 0.85], sunColor: [0.48, 0.76, 1.0], sunIntensity: 0.14,
      skyAmbient: [0.09, 0.14, 0.28], groundAmbient: [0.04, 0.06, 0.12],
      fogColor: [0.05, 0.1, 0.2], fogDensity: 0.011, fogNear: 28, fogFar: 90,
      rimLightColor: [0.46, 0.88, 1.0], rimLightStrength: 0.56, wetness: 0.44,
      shadows: { enabled: true, softness: 0.55, bias: 0.0045, resolution: 1024 },
    },
    postProcessing: {
      ssao: SSAO,
      toneMap: { enabled: true, mode: 'aces', exposure: 1.04, contrast: 1.22, saturation: 1.08 },
      bloom: { enabled: true, threshold: 0.76, intensity: 0.3, radius: 1.7 },
      focalShift: CRISP_DOF,
      vignette: { enabled: true, intensity: 0.38, softness: 0.68 },
    },
    emitters: [
      { id: 'duct_frost', position: [14, 10, 4.2], preset: 'snow', rate: 16, area: [24, 16, 3.0] },
      { id: 'cryo_mist', position: [14, 9.5, 1.2], preset: 'mist', rate: 7, area: [18, 4, 0.5] },
      { id: 'toy_5_fx', position: [14.8, 15.2, 2.5], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
    ],
    lights: [
      { id: 'duct_alert_w', type: 'point', pos: [3.5, 8.5, 3.0], color: [1.0, 0.2, 0.24], intensity: 2.2, range: 7.5, flicker: { amount: 0.45, speed: 6 } },
      { id: 'duct_alert_e', type: 'point', pos: [24.5, 8.5, 3.0], color: [1.0, 0.2, 0.24], intensity: 2.2, range: 7.5, flicker: { amount: 0.45, speed: 6 } },
      { id: 'cryo_n', type: 'point', pos: [12.5, 3.2, 3.2], color: [0.4, 0.9, 1.0], intensity: 2.0, range: 7.5 },
      { id: 'cryo_s', type: 'point', pos: [12.5, 15.8, 3.2], color: [0.4, 0.9, 1.0], intensity: 2.0, range: 7.5 },
      { id: 'cryo_ne', type: 'point', pos: [21.5, 3.2, 3.2], color: [0.4, 0.9, 1.0], intensity: 2.0, range: 7.5 },
    ],
    portals: [
      { id: 'from_archives', pos: [2.2, 9.5, 1.0], targetMap: 'solstice_archives', targetPortal: 'to_ducts' },
      { id: 'to_hangar', pos: [25.6, 9.5, 1.0], targetMap: 'sleigh_hangar', targetPortal: 'from_ducts' },
    ],
    objects: [
      { id: 'd_arch_w', type: 'diorama-stone-arch', pos: [2.0, 9.5, 1.0], rotation: [0, 90, 0], scale: [3.8, 3.8, 3.8], blocking: false, contactMode: 'none' },
      { id: 'd_arch_e', type: 'diorama-stone-arch', pos: [25.8, 9.5, 1.0], rotation: [0, -90, 0], scale: [3.8, 3.8, 3.8], blocking: false, contactMode: 'none' },
      { id: 'd_crate_1', type: 'diorama-crate', pos: [7.2, 8.2, 1.0], scale: [0.72, 0.72, 0.72] },
      { id: 'd_crate_2', type: 'diorama-crate', pos: [14.8, 10.8, 1.0], scale: [0.72, 0.72, 0.72] },
      { id: 'd_barrel_1', type: 'diorama-barrel', pos: [19.4, 8.4, 1.0], scale: [0.7, 0.7, 0.7] },
      { id: 'd_brazier_1', type: 'ashen-gothic-brazier', pos: [12.5, 4.6, 2.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.2 },
      { id: 'd_brazier_2', type: 'ashen-gothic-brazier', pos: [12.5, 14.4, 2.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.2 },
      { id: 'd_crag_1', type: 'diorama-rock-crag', pos: [14.6, 16.4, 2.0], scale: [2.2, 2.2, 2.2] },
      { id: 'node_1_obj', type: 'velvet-vitrine-pedestal', pos: [12.5, 3.0, 2.0], scale: [1.15, 1.15, 1.15], blocking: false, contactMode: 'none' },
      { id: 'node_1_brazier', type: 'ashen-gothic-brazier', pos: [12.5, 3.0, 2.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'node_2_obj', type: 'velvet-vitrine-pedestal', pos: [12.5, 16.2, 2.0], scale: [1.15, 1.15, 1.15], blocking: false, contactMode: 'none' },
      { id: 'node_2_brazier', type: 'ashen-gothic-brazier', pos: [12.5, 16.2, 2.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'node_3_obj', type: 'velvet-vitrine-pedestal', pos: [21.5, 3.0, 2.0], scale: [1.15, 1.15, 1.15], blocking: false, contactMode: 'none' },
      { id: 'node_3_brazier', type: 'ashen-gothic-brazier', pos: [21.5, 3.0, 2.0], scale: [1.4, 1.4, 1.4], emissiveStrength: 1.45, blocking: false, contactMode: 'none' },
      { id: 'hangar_door_obj', type: 'velvet-vitrine-pedestal', pos: [25.0, 9.5, 1.0], scale: [1.25, 1.25, 1.25], blocking: false, contactMode: 'none' },
      { id: 'hangar_door_lantern', type: 'lantern', pos: [25.0, 9.5, 1.0], scale: [1.45, 1.45, 1.45], emissiveStrength: 1.5, blocking: false, contactMode: 'none' },
      { id: 'toy_5_obj', type: 'present-b-round', pos: [14.8, 15.2, 2.0], scale: [0.66, 0.66, 0.66], emissiveStrength: 1.3, blocking: false, contactMode: 'none' },
      { id: 'locker_d1_crate', type: 'diorama-crate', pos: [8.8, 11.2, 1.0], scale: [0.78, 0.78, 0.78], blocking: false },
    ],
    sprites: [
      { id: 'avatar', type: 'holly', pos: [3.0, 9.5, 1.0], facing: 'E' },
      { id: 'sentinel_d1', type: 'sentinel', pos: [7.5, 9.5, 1.0], facing: 'E' },
      { id: 'sentinel_d2', type: 'sentinel', pos: [13.5, 9.2, 1.0], facing: 'W' },
      { id: 'sentinel_d3', type: 'sentinel', pos: [17.8, 10.6, 1.0], facing: 'N' },
      { id: 'sentinel_d4', type: 'sentinel', pos: [13.0, 4.0, 2.0], facing: 'E' },
    ],
  };
});

// ============================================================================
// ZONE 5: SLEIGH HANGAR (26x22) — Octagonal 3-Phase Krampus-Prime Boss Arena
// ============================================================================
writeMap('sleigh_hangar', 26, 22, ({ fillRect, carveOctagon, setTile, stairCell }) => {
  carveOctagon(12.5, 10.5, 11.5, 9.5, 'SECURITY_FLOOR', 1.0, true);
  fillRect(10, 2, 15, 19, 'SLEIGH_RUNWAY', 1.0, true);
  fillRect(2, 5, 4, 15, 'CLOCKWORK_GRATE', 2.0, true);
  fillRect(21, 5, 23, 15, 'CLOCKWORK_GRATE', 2.0, true);
  stairCell(5, 13, 'STAIR_W', 1.5, 'W', 2.0);
  stairCell(20, 13, 'STAIR_E', 1.5, 'E', 2.0);
  stairCell(5, 7, 'STAIR_W', 1.5, 'W', 2.0);
  stairCell(20, 7, 'STAIR_E', 1.5, 'E', 2.0);
  fillRect(9, 1, 16, 4, 'ICE_VAULT_FLOOR', 1.0, true);
  fillRect(10, 1, 15, 1, 'VAULT_WALL', 2.0, false);
  setTile(7, 6, 'ALERT_BEACON', 1.0, true);
  setTile(18, 6, 'ALERT_BEACON', 1.0, true);
  setTile(7, 15, 'ALERT_BEACON', 1.0, true);
  setTile(18, 15, 'ALERT_BEACON', 1.0, true);

  return {
    name: 'Crimson Sleigh Hangar — Boss Sector',
    onLoad: 'zone/sleigh_hangar_load',
    audioSrc: 'audio/music/krampus_boss.ogg',
    skyboxShader: 'texture',
    skyboxTexture: 'textures/skybox_aurora_alert.png',
    atmosphere: {
      sunDirection: [-0.2, 0.4, 0.88], sunColor: [1.0, 0.42, 0.42], sunIntensity: 0.16,
      skyAmbient: [0.12, 0.08, 0.18], groundAmbient: [0.06, 0.04, 0.09],
      fogColor: [0.1, 0.05, 0.1], fogDensity: 0.0085, fogNear: 32, fogFar: 102,
      rimLightColor: [1.0, 0.36, 0.38], rimLightStrength: 0.58, wetness: 0.36,
      shadows: { enabled: true, softness: 0.55, bias: 0.0045, resolution: 1024 },
    },
    postProcessing: {
      ssao: SSAO,
      toneMap: { enabled: true, mode: 'aces', exposure: 1.05, contrast: 1.22, saturation: 1.14 },
      bloom: { enabled: true, threshold: 0.74, intensity: 0.32, radius: 1.8 },
      focalShift: CRISP_DOF,
      vignette: { enabled: true, intensity: 0.36, softness: 0.68 },
    },
    emitters: [
      { id: 'hangar_sparks', position: [12.5, 10.5, 3.2], preset: 'alarm_sparks', rate: 8, area: [10, 8, 1.8] },
      { id: 'toy_6_fx', position: [22.0, 10.5, 2.5], preset: 'fireflies', rate: 4, area: [0.5, 0.5, 0.4] },
    ],
    decals: [
      { id: 'boss_ring', pos: [12.5, 10.5, 1.02], shape: 'ring', size: 4.5, color: [1.0, 0.2, 0.24], opacity: 0.65 },
    ],
    lights: [
      { id: 'boss_core', type: 'point', pos: [12.5, 10.5, 3.8], color: [1.0, 0.22, 0.26], intensity: 2.6, range: 12.0, flicker: { amount: 0.4, speed: 7 } },
      { id: 'pylon_l1', type: 'point', pos: [6.8, 7.6, 3.0], color: [1.0, 0.42, 0.28], intensity: 1.9, range: 7.0 },
      { id: 'pylon_l2', type: 'point', pos: [18.2, 7.6, 3.0], color: [1.0, 0.42, 0.28], intensity: 1.9, range: 7.0 },
      { id: 'pylon_l3', type: 'point', pos: [12.5, 15.8, 3.0], color: [0.42, 0.88, 1.0], intensity: 1.8, range: 7.0 },
      { id: 'vault_glow', type: 'point', pos: [12.5, 2.8, 3.4], color: [1.0, 0.84, 0.46], intensity: 2.2, range: 8.5 },
      { id: 'emp_cell_glow', type: 'point', pos: [3.0, 10.5, 3.0], color: [0.36, 0.9, 1.0], intensity: 2.0, range: 5.0 },
    ],
    portals: [
      { id: 'from_ducts', pos: [12.5, 19.0, 1.0], targetMap: 'subzero_ducts', targetPortal: 'to_hangar' },
      { id: 'to_rooftop', pos: [12.5, 2.0, 1.0], targetMap: 'rooftop_helipad', targetPortal: 'from_hangar' },
    ],
    objects: [
      { id: 'hangar_sled', type: 'sled-long', pos: [12.5, 4.2, 1.0], scale: [2.8, 2.8, 2.8] },
      { id: 'hangar_reindeer_l', type: 'reindeer', pos: [10.6, 3.2, 1.0], scale: [1.45, 1.45, 1.45] },
      { id: 'hangar_reindeer_r', type: 'reindeer', pos: [14.4, 3.2, 1.0], scale: [1.45, 1.45, 1.45] },
      { id: 'h_col_nw', type: 'column-large', pos: [8.4, 9.2, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'h_col_ne', type: 'column-large', pos: [16.6, 9.2, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'h_col_sw', type: 'column-large', pos: [8.4, 13.8, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'h_col_se', type: 'column-large', pos: [16.6, 13.8, 1.0], scale: [3.0, 3.0, 3.0] },
      { id: 'h_brazier_l', type: 'ashen-gothic-brazier', pos: [9.8, 5.8, 1.0], scale: [1.5, 1.5, 1.5], emissiveStrength: 1.2 },
      { id: 'h_brazier_r', type: 'ashen-gothic-brazier', pos: [15.2, 5.8, 1.0], scale: [1.5, 1.5, 1.5], emissiveStrength: 1.2 },
      { id: 'h_spire_l', type: 'diorama-lantern-tower', pos: [3.0, 5.5, 2.0], scale: [5.6, 5.6, 5.6], emissiveStrength: 1.15 },
      { id: 'h_spire_r', type: 'diorama-lantern-tower', pos: [22.0, 5.5, 2.0], scale: [5.6, 5.6, 5.6], emissiveStrength: 1.15 },
      { id: 'pylon_base_1', type: 'pillar-stone', pos: [6.8, 7.6, 1.0], scale: [1.8, 1.8, 1.8], blocking: false, contactMode: 'none' },
      { id: 'pylon_1_obj', type: 'ashen-gothic-brazier', pos: [6.8, 7.6, 1.0], scale: [1.7, 1.7, 1.7], emissiveStrength: 1.65, blocking: false, contactMode: 'none' },
      { id: 'pylon_base_2', type: 'pillar-stone', pos: [18.2, 7.6, 1.0], scale: [1.8, 1.8, 1.8], blocking: false, contactMode: 'none' },
      { id: 'pylon_2_obj', type: 'ashen-gothic-brazier', pos: [18.2, 7.6, 1.0], scale: [1.7, 1.7, 1.7], emissiveStrength: 1.65, blocking: false, contactMode: 'none' },
      { id: 'pylon_base_3', type: 'pillar-stone', pos: [12.5, 15.8, 1.0], scale: [1.8, 1.8, 1.8], blocking: false, contactMode: 'none' },
      { id: 'pylon_3_obj', type: 'ashen-gothic-brazier', pos: [12.5, 15.8, 1.0], scale: [1.7, 1.7, 1.7], emissiveStrength: 1.65, blocking: false, contactMode: 'none' },
      { id: 'emp_cell_obj', type: 'candy-cane-red', pos: [3.0, 10.5, 2.0], scale: [1.55, 1.55, 1.55], emissiveStrength: 1.5, blocking: false, contactMode: 'none' },
      { id: 'claus_vault_obj', type: 'velvet-vitrine-pedestal', pos: [12.5, 2.6, 1.0], scale: [1.3, 1.3, 1.3], blocking: false, contactMode: 'none' },
      { id: 'claus_vault_lantern', type: 'lantern', pos: [12.5, 2.6, 1.0], scale: [1.5, 1.5, 1.5], emissiveStrength: 1.55, blocking: false, contactMode: 'none' },
      { id: 'toy_6_obj', type: 'present-a-cube', pos: [22.0, 10.5, 2.0], scale: [0.68, 0.68, 0.68], emissiveStrength: 1.35, blocking: false, contactMode: 'none' },
    ],
    sprites: [
      { id: 'avatar', type: 'holly', pos: [12.5, 17.8, 1.0], facing: 'N' },
      { id: 'krampus_boss', type: 'krampus_prime', pos: [12.5, 10.5, 1.0], facing: 'S' },
      { id: 'santa_freed_sp', type: 'santa_claus', pos: [11.2, 2.8, 1.0], facing: 'S' },
      { id: 'mrs_claus_freed_sp', type: 'mrs_claus', pos: [13.8, 2.8, 1.0], facing: 'S' },
      { id: 'sentinel_h1', type: 'sentinel', pos: [6.5, 13.5, 1.0], facing: 'E' },
      { id: 'sentinel_h2', type: 'sentinel', pos: [18.5, 13.5, 1.0], facing: 'W' },
    ],
  };
});

// ============================================================================
// ZONE 6: ROOFTOP HELIPAD (22x16) — Floating Octagonal Starlight Launch Deck
// ============================================================================
writeMap('rooftop_helipad', 22, 16, ({ fillRect, carveOctagon, setTile }) => {
  fillRect(0, 0, 21, 15, 'AURORA_WATER', 0.25, false);
  carveOctagon(10.5, 7.5, 9.0, 6.2, 'SNOW_DRIFT', 1.0, true);
  fillRect(8, 2, 13, 12, 'SLEIGH_RUNWAY', 1.0, true);
  setTile(6, 5, 'SNOW_HOLLY', 1.0, true);
  setTile(15, 5, 'SNOW_HOLLY', 1.0, true);
  setTile(6, 10, 'SNOW_HOLLY', 1.0, true);
  setTile(15, 10, 'SNOW_HOLLY', 1.0, true);
  setTile(7, 6, 'BRASS_LANTERN', 1.0, true);
  setTile(14, 6, 'BRASS_LANTERN', 1.0, true);
  setTile(7, 10, 'BRASS_LANTERN', 1.0, true);
  setTile(14, 10, 'BRASS_LANTERN', 1.0, true);

  return {
    name: 'Starlight Launch Deck — Epilogue',
    onLoad: 'zone/rooftop_helipad_load',
    audioSrc: 'audio/music/miracle_finale.ogg',
    skyboxShader: 'texture',
    skyboxTexture: 'textures/skybox_aurora_alert.png',
    atmosphere: {
      sunDirection: [-0.25, 0.5, 0.85], sunColor: [0.76, 0.88, 1.0], sunIntensity: 0.18,
      skyAmbient: [0.14, 0.22, 0.38], groundAmbient: [0.07, 0.11, 0.2],
      fogColor: [0.08, 0.14, 0.28], fogDensity: 0.006, fogNear: 40, fogFar: 120,
      rimLightColor: [1.0, 0.86, 0.52], rimLightStrength: 0.56, wetness: 0.26,
      shadows: { enabled: true, softness: 0.55, bias: 0.0045, resolution: 1024 },
    },
    postProcessing: {
      ssao: SSAO,
      toneMap: { enabled: true, mode: 'aces', exposure: 1.08, contrast: 1.14, saturation: 1.16 },
      bloom: { enabled: true, threshold: 0.76, intensity: 0.3, radius: 1.8 },
      focalShift: CRISP_DOF,
      vignette: { enabled: true, intensity: 0.24, softness: 0.74 },
    },
    emitters: [
      { id: 'miracle_snow', position: [10.5, 7.5, 5.8], preset: 'snow', rate: 22, area: [20, 14, 4.5] },
      { id: 'miracle_sparkles', position: [10.5, 6.5, 3.0], preset: 'fireflies', rate: 10, area: [10, 8, 2.0] },
    ],
    lights: [
      { id: 'deck_gold_l', type: 'point', pos: [6.8, 7.0, 3.4], color: [1.0, 0.84, 0.44], intensity: 2.3, range: 9.0 },
      { id: 'deck_gold_r', type: 'point', pos: [14.2, 7.0, 3.4], color: [1.0, 0.84, 0.44], intensity: 2.3, range: 9.0 },
      { id: 'aurora_fill', type: 'point', pos: [10.5, 2.6, 4.2], color: [0.38, 0.94, 0.86], intensity: 2.1, range: 11.0 },
    ],
    portals: [
      { id: 'from_hangar', pos: [10.5, 12.6, 1.0], targetMap: 'sleigh_hangar', targetPortal: 'to_rooftop' },
    ],
    objects: [
      { id: 'r_sled', type: 'sled-long', pos: [10.5, 4.2, 1.0], scale: [2.8, 2.8, 2.8] },
      { id: 'r_reindeer_l', type: 'reindeer', pos: [8.8, 2.8, 1.0], scale: [1.45, 1.45, 1.45] },
      { id: 'r_reindeer_r', type: 'reindeer', pos: [12.2, 2.8, 1.0], scale: [1.45, 1.45, 1.45] },
      { id: 'r_tree_l', type: 'tree-decorated-snow', pos: [4.2, 4.6, 1.0], scale: [3.2, 3.2, 3.2], swayWeight: 0.16 },
      { id: 'r_tree_r', type: 'tree-decorated-snow', pos: [16.8, 4.6, 1.0], scale: [3.2, 3.2, 3.2], swayWeight: 0.16 },
      { id: 'r_lamp_l', type: 'diorama-streetlamp', pos: [6.8, 6.2, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 1.2 },
      { id: 'r_lamp_r', type: 'diorama-streetlamp', pos: [14.2, 6.2, 1.0], scale: [2.45, 2.45, 2.45], emissiveStrength: 1.2 },
      { id: 'r_parapet_1', type: 'diorama-parapet', pos: [7.2, 12.0, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'r_parapet_2', type: 'diorama-parapet', pos: [13.8, 12.0, 1.0], scale: [1.95, 1.95, 1.95], castShadow: false },
      { id: 'r_present_1', type: 'present-a-cube', pos: [5.4, 6.0, 1.0], scale: [0.48, 0.48, 0.48], blocking: false },
      { id: 'r_present_2', type: 'present-b-round', pos: [15.6, 6.0, 1.0], scale: [0.46, 0.46, 0.46], blocking: false },
    ],
    sprites: [
      { id: 'avatar', type: 'holly', pos: [10.5, 10.6, 1.0], facing: 'N' },
      { id: 'santa_epilogue', type: 'santa_claus', pos: [9.4, 7.0, 1.0], facing: 'S', scripts: { onInteract: 'sprite/rooftop_epilogue' } },
      { id: 'mrs_claus_epilogue', type: 'mrs_claus', pos: [11.6, 7.0, 1.0], facing: 'S', scripts: { onInteract: 'sprite/rooftop_epilogue' } },
      { id: 'seraphina_epilogue', type: 'seraphina', pos: [6.4, 8.8, 1.0], facing: 'E' },
      { id: 'tinsel_epilogue', type: 'tinsel', pos: [14.8, 8.8, 1.0], facing: 'W' },
      { id: 'pip_epilogue', type: 'pip', pos: [5.2, 10.0, 1.0], facing: 'E' },
      { id: 'balthazar_epilogue', type: 'balthazar', pos: [16.0, 10.0, 1.0], facing: 'W' },
    ],
  };
});

console.log('[build_maps] All 6 v6.0 Midnight Noir 3D diorama zones generated & walkability-verified!');
