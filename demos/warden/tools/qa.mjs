// Temporary QA harness for demos/warden (not part of the demo).
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateMap,
  validateSprite,
  validateCharacter,
  validateTileset,
  validateTiles,
  validateGeometry,
  validateManifest,
} from '../../../packages/specs/src/validator.js';
import { parsePxcScript } from '../../../packages/core-js/src/engine/core/cutscene/PxcParser.js';
import { compilePxfx } from '../../../packages/core-js/src/engine/core/vfx/PxfxCompiler.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const errors = [];
const check = (label, result) => {
  const issues = (result?.issues || []).filter(i => i.severity === 'error');
  if (issues.length) errors.push(`${label}: ${JSON.stringify(issues)}`);
};

check('manifest', validateManifest(manifest));

// tileset
const ts = join(root, 'tilesets/emberfall');
check('tileset.json', validateTileset(JSON.parse(readFileSync(join(ts, 'tileset.json'), 'utf8'))));
check('tiles.json', validateTiles(JSON.parse(readFileSync(join(ts, 'tiles.json'), 'utf8'))));
check('geometry.json', validateGeometry(JSON.parse(readFileSync(join(ts, 'geometry.json'), 'utf8'))));
const tileKeys = new Set(Object.keys(JSON.parse(readFileSync(join(ts, 'tiles.json'), 'utf8'))));
const modelTypes = new Set(manifest.models.map(m => m.replace(/^models\//, '').replace(/\.obj$/, '')));

// sprites
const spriteAnims = {};
for (const f of readdirSync(join(root, 'sprites'))) {
  const doc = JSON.parse(readFileSync(join(root, 'sprites', f), 'utf8'));
  check(`sprite ${f}`, validateSprite(doc));
  spriteAnims[f.replace(/\.json$/, '')] = new Set(Object.keys(doc.animations || {}));
}

// characters
for (const c of manifest.characters) check(`character ${c}`, validateCharacter(JSON.parse(readFileSync(join(root, c), 'utf8'))));

// maps
const triggerFile = id => ['triggers', 'scripts'].some(base => existsSync(join(root, base, id + '.pxs')));
const mapData = {};
for (const mapId of manifest.maps) {
  const dir = join(root, 'maps', mapId);
  const map = JSON.parse(readFileSync(join(dir, 'map.json'), 'utf8'));
  const cells = JSON.parse(readFileSync(join(dir, 'cells.json'), 'utf8'));
  const heights = JSON.parse(readFileSync(join(dir, 'heights.json'), 'utf8'));
  mapData[mapId] = { map, cells };
  check(`map ${mapId}`, validateMap(map));
  const [x0, y0, x1, y1] = map.bounds;
  if (cells.length !== y1 - y0 || cells[0].length !== x1 - x0) errors.push(`${mapId}: cells dims mismatch`);
  if (heights.length !== cells.length) errors.push(`${mapId}: heights dims mismatch`);
  const blocked = new Set(['CASTLE_WALL', 'WATER', 'EMPTY']);
  cells.forEach((row, y) => row.forEach((t, x) => { if (!tileKeys.has(t)) errors.push(`${mapId}: unknown tile ${t} at ${x},${y}`); }));
  if (!manifest.modes.includes(map.mode)) errors.push(`${mapId}: mode ${map.mode} not declared`);
  for (const s of map.sprites || []) {
    if (!manifest.sprites.includes(s.type)) errors.push(`${mapId}: sprite type ${s.type} not declared`);
    if (s.selectTrigger && !triggerFile(s.selectTrigger)) errors.push(`${mapId}: missing trigger ${s.selectTrigger}`);
    const cx = Math.floor(s.pos[0]), cy = Math.floor(s.pos[1]);
    if (cy < 0 || cy >= cells.length || cx < 0 || cx >= cells[0].length) errors.push(`${mapId}: sprite ${s.id} out of bounds at ${cx},${cy}`);
    else if (blocked.has(cells[cy][cx])) errors.push(`${mapId}: sprite ${s.id} stands on ${cells[cy][cx]} at ${cx},${cy}`);
  }
  for (const o of map.objects || []) {
    if (!modelTypes.has(o.type)) errors.push(`${mapId}: model ${o.type} not declared`);
    const cx = Math.floor(o.pos[0]), cy = Math.floor(o.pos[1]);
    if (cy < 0 || cy >= cells.length || cx < 0 || cx >= cells[0].length) errors.push(`${mapId}: object ${o.id} out of bounds at ${cx},${cy}`);
  }
  for (const sc of map.scripts || []) if (!triggerFile(sc.trigger)) errors.push(`${mapId}: missing zone trigger ${sc.trigger}`);
  for (const tv of map.triggerVolumes || []) if (tv.onEnter && !triggerFile(tv.onEnter)) errors.push(`${mapId}: missing trigger volume script ${tv.onEnter}`);
  for (const p of map.portals || []) if (!manifest.maps.includes(p.targetMap)) errors.push(`${mapId}: portal target ${p.targetMap} missing`);
}

// .pxfx
for (const v of manifest.vfx) {
  const res = compilePxfx(readFileSync(join(root, v), 'utf8'));
  if (res.errors?.length) errors.push(`${v}: ${JSON.stringify(res.errors)}`);
}

// cutscene staging
const cutsceneZones = {
  'prologue_last_call.pxc': 'palace_spire',
  'ch1_slum_morning.pxc': 'slum_market',
  'ch2_market_deal.pxc': 'slum_market',
  'ch3_rain_warning.pxc': 'slum_market',
  'ch4_storeroom.pxc': 'slum_market',
  'ch5_interrogation.pxc': 'resistance_hideout',
  'ch6_oath.pxc': 'resistance_hideout',
  'ch7_wall_climb.pxc': 'east_wall',
};
const declaredAudio = new Set(manifest.audio);
const declaredTextures = new Set(manifest.textures);
const BUILTIN_VFX = new Set(['slash','explosion','impact','dash_blink','dimension_slash','laser_sweep','shockwave','ground_crack','fire','lightning','ice_nova','meteor_rain','splash','wind_gust','earth_spike','energy_arc','heal_aura','void','power_up','rain','embers','sparkle','summon_circle','holy_beam','supernova','spirit_storm','spark']);
for (const [file, zone] of Object.entries(cutsceneZones)) {
  const { map, cells } = mapData[zone];
  const byId = new Map((map.sprites || []).map(s => [s.id, s]));
  const source = readFileSync(join(root, 'cutscenes', file), 'utf8');
  const events = parsePxcScript(source);
  for (const e of events) {
    if (e.type !== 'sprite') continue;
    const spr = byId.get(e.targetId);
    if (!spr) { errors.push(`${file}: @sprite target "${e.targetId}" not in ${zone}`); continue; }
    if (e.subcmd === 'animate' || e.subcmd === 'anim') {
      const anim = e.params[0];
      if (!spriteAnims[spr.type]?.has(anim)) errors.push(`${file}: ${e.targetId} (${spr.type}) has no animation "${anim}"`);
    }
    if (e.subcmd === 'teleport') {
      const cx = Math.floor(Number(e.params[0])), cy = Math.floor(Number(e.params[1]));
      if (cy < 0 || cy >= cells.length || cx < 0 || cx >= cells[0].length) errors.push(`${file}: teleport ${e.targetId} out of bounds ${cx},${cy}`);
      else if (['CASTLE_WALL','WATER','EMPTY'].includes(cells[cy][cx])) errors.push(`${file}: teleport ${e.targetId} onto ${cells[cy][cx]} at ${cx},${cy}`);
    }
  }
  for (const m of source.matchAll(/@(?:music|sfx|audio)[^\n]*?(audio\/[^\s\]]+)/g)) {
    if (!declaredAudio.has(m[1])) errors.push(`${file}: audio "${m[1]}" not declared`);
  }
  for (const m of source.matchAll(/@char\s+\w+\s+[^\n]*?portrait=([^\s\]]+)/g)) {
    if (!existsSync(join(root, m[1]))) errors.push(`${file}: portrait "${m[1]}" missing`);
    if (!declaredTextures.has(m[1])) errors.push(`${file}: portrait "${m[1]}" not declared`);
  }
  for (const m of source.matchAll(/@vfx\s+([^\s[]+)/g)) {
    if (m[1].startsWith('vfx/')) { if (!existsSync(join(root, m[1]))) errors.push(`${file}: vfx file "${m[1]}" missing`); }
    else if (!BUILTIN_VFX.has(m[1])) errors.push(`${file}: unknown VFX preset "${m[1]}"`);
  }
}
for (const mapId of manifest.maps) {
  const { map } = mapData[mapId];
  if (map.audioSrc && !declaredAudio.has(map.audioSrc)) errors.push(`map ${mapId}: audio "${map.audioSrc}" not declared`);
}
for (const f of readdirSync(join(root, 'sprites'))) {
  const doc = JSON.parse(readFileSync(join(root, 'sprites', f), 'utf8'));
  for (const rel of [doc.src, doc.portraitSrc].filter(Boolean)) {
    const tex = rel.startsWith('textures/') ? rel : `textures/${rel}`;
    if (!existsSync(join(root, tex))) errors.push(`sprite ${f}: missing texture ${tex}`);
    if (!declaredTextures.has(tex)) errors.push(`sprite ${f}: texture ${tex} not declared`);
  }
}

console.log(errors.length ? errors.join('\n') : 'ALL QA CHECKS PASSED');
