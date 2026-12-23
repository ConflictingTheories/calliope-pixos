/*
 * PixoSpritz — Flagship Genre Demo Scaffold (A- / Flagship Art Pipeline).
 *
 * Uses ONLY genuine, studio-grade assets:
 * - Real 1024x512 / 512x512 hand-painted HD-2D tilesets (color-graded per world)
 * - Real 384x1024 8-directional (96x128) painterly HD-2D character sheets + 160x160 portraits
 * - Real painted props, real painted skyboxes, real Kenney 2D Space Shooter Redux ships
 * - Real Kenney CC0 3D .obj/.mtl diorama models & OGG audio stems/SFX
 * - Full spec validation via `packages/specs/src/validator.js`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest, validateMap, validateSprite } from '../../packages/specs/src/validator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const GAME_ASSETS_ROOT = '/Users/kderbyma/Documents/GameAssets';
const ART_PIPELINE_PY = path.join(__dirname, 'art_pipeline.py');

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function copyMtlTextures(srcMtlPath, destModelsDir, searchRoots = []) {
  if (!fs.existsSync(srcMtlPath)) return [];
  const mtlText = fs.readFileSync(srcMtlPath, 'utf8');
  const copied = [];
  for (const line of mtlText.split(/\r?\n/)) {
    const match = line.match(/^\s*map_Kd\s+(.+)$/i);
    if (!match) continue;
    const rawRef = match[1].trim().replace(/\\/g, '/');
    const baseName = path.basename(rawRef);
    const dstPath = path.join(destModelsDir, rawRef);
    if (fs.existsSync(dstPath)) {
      copied.push(`models/${rawRef}`);
      continue;
    }
    const candidates = [
      path.join(path.dirname(srcMtlPath), rawRef),
      path.join(path.dirname(srcMtlPath), 'Textures', baseName),
      path.join(path.dirname(srcMtlPath), baseName),
      ...searchRoots.flatMap(root => [
        path.join(root, rawRef),
        path.join(root, 'Textures', baseName),
        path.join(root, baseName),
      ]),
    ];
    const found = candidates.find(c => fs.existsSync(c));
    if (found) {
      ensureDir(path.dirname(dstPath));
      fs.copyFileSync(found, dstPath);
      copied.push(`models/${rawRef}`);
    }
  }
  return copied;
}

export function copyKenneyModel(demoDir, kitSubpath, objName, targetBaseName = null) {
  const srcObj = path.join(GAME_ASSETS_ROOT, '3D assets', kitSubpath, 'Models/OBJ format', objName);
  if (!fs.existsSync(srcObj)) {
    throw new Error(`Missing Kenney model: ${srcObj}`);
  }
  const destDir = path.join(demoDir, 'models');
  ensureDir(destDir);
  const outName = targetBaseName || objName;
  fs.copyFileSync(srcObj, path.join(destDir, outName));

  const srcMtl = srcObj.replace(/\.obj$/i, '.mtl');
  if (fs.existsSync(srcMtl)) {
    const outMtl = outName.replace(/\.obj$/i, '.mtl');
    fs.copyFileSync(srcMtl, path.join(destDir, outMtl));
    copyMtlTextures(srcMtl, destDir, [
      path.join(GAME_ASSETS_ROOT, '3D assets', kitSubpath, 'Models/OBJ format'),
      path.join(GAME_ASSETS_ROOT, '3D assets', kitSubpath),
    ]);
  }
  return `models/${outName}`;
}

export function copyRepoModel(repoRoot, demoDir, sourceDemo, modelFile, targetBaseName = null) {
  const srcObj = path.join(repoRoot, 'demos', sourceDemo, 'models', modelFile);
  if (!fs.existsSync(srcObj)) {
    throw new Error(`Missing repo model: ${srcObj}`);
  }
  const destDir = path.join(demoDir, 'models');
  ensureDir(destDir);
  const outName = targetBaseName || modelFile;
  fs.copyFileSync(srcObj, path.join(destDir, outName));
  const srcMtl = srcObj.replace(/\.obj$/i, '.mtl');
  if (fs.existsSync(srcMtl)) {
    fs.copyFileSync(srcMtl, path.join(destDir, outName.replace(/\.obj$/i, '.mtl')));
    copyMtlTextures(srcMtl, destDir, [
      path.join(repoRoot, 'demos', sourceDemo, 'models'),
      path.join(repoRoot, 'demos', sourceDemo),
      path.join(repoRoot, 'demos', 'emberfall-haven', 'models'),
    ]);
  }
  return `models/${outName}`;
}

export function copyKenneyAudio(demoDir, relAudioPath, targetRelPath) {
  const src = path.join(GAME_ASSETS_ROOT, relAudioPath);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing Kenney audio: ${src}`);
  }
  const dst = path.join(demoDir, targetRelPath);
  ensureDir(path.dirname(dst));
  fs.copyFileSync(src, dst);
  return targetRelPath;
}

function buildBillboard4DirSpriteJson(srcRelPath, cellSize = 96, worldSize = [1.2, 1.2]) {
  return {
    type: 'sprite',
    src: srcRelPath,
    sheetSize: [cellSize * 4, cellSize * 4],
    tileSize: [cellSize, cellSize],
    worldSize,
    billboard: true,
    anchor: [0.5, 0.85],
    hotspotOffset: [0.5, 0.5, 0],
    defaultAnimation: 'idle',
    frames: {
      S: [[0, 0], [cellSize, 0], [cellSize * 2, 0], [cellSize * 3, 0]],
      N: [[0, cellSize], [cellSize, cellSize], [cellSize * 2, cellSize], [cellSize * 3, cellSize]],
      E: [[0, cellSize * 2], [cellSize, cellSize * 2], [cellSize * 2, cellSize * 2], [cellSize * 3, cellSize * 2]],
      W: [[0, cellSize * 3], [cellSize, cellSize * 3], [cellSize * 2, cellSize * 3], [cellSize * 3, cellSize * 3]],
    },
    animations: {
      idle: { frames: [0, 1, 2, 3], speed: 6, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 10, loop: true },
      attack: { frames: [2, 3, 1, 0], speed: 14, loop: false },
    },
  };
}

/**
 * Writes a complete flagship demo package using real HD-2D tilesets, 8-dir 96x128
 * painterly character sheets, 160x160 portraits, painted skyboxes, Kenney 3D models,
 * and OGG audio, then validates all JSON manifests/maps/sprites against PixoSpritz specs.
 */
export function writeFlagshipDemoPackage(repoRoot, spec) {
  const demoDir = path.join(repoRoot, 'demos', spec.id);
  fs.rmSync(demoDir, { recursive: true, force: true });
  ensureDir(demoDir);

  const imageJobs = [];
  const texturesList = [];

  // 1. Copy 3D models (Kenney CC0 kits + optional repo diorama models)
  const copiedModels = [];
  for (const m of spec.models || []) {
    if (m.fromDemo) {
      copiedModels.push(copyRepoModel(repoRoot, demoDir, m.fromDemo, m.file, m.as || m.file));
    } else {
      copiedModels.push(copyKenneyModel(demoDir, m.kit, m.file, m.as || m.file));
    }
  }

  // 2. Copy OGG audio
  const copiedAudio = [];
  for (const a of spec.audio || []) {
    copiedAudio.push(copyKenneyAudio(demoDir, a.src, a.dst));
  }

  // 3. Real HD-2D Tileset (copied + color-graded from emberfall / garden / precursor)
  const tsSpec = spec.tilesetSource;
  const srcTsDir = path.join(repoRoot, 'demos', tsSpec.demo, 'tilesets', tsSpec.name);
  const tsJson = JSON.parse(fs.readFileSync(path.join(srcTsDir, 'tileset.json'), 'utf8'));
  const geomJson = JSON.parse(fs.readFileSync(path.join(srcTsDir, 'geometry.json'), 'utf8'));
  const tilesJson = JSON.parse(fs.readFileSync(path.join(srcTsDir, 'tiles.json'), 'utf8'));

  const outTsName = spec.tilesetName || tsSpec.name;
  const srcTexName = path.basename(tsJson.src);
  const srcTexPath = path.join(repoRoot, 'demos', tsSpec.demo, 'textures', srcTexName);
  const outTexName = `${outTsName}_tiles.png`;
  const outTexRel = `textures/${outTexName}`;
  const outTexAbs = path.join(demoDir, outTexRel);

  imageJobs.push({
    op: 'grade',
    src: srcTexPath,
    dst: outTexAbs,
    ...(tsSpec.grade || {}),
  });
  texturesList.push(outTexRel);

  tsJson.name = outTsName;
  tsJson.src = outTexName;
  const outTsDir = path.join(demoDir, 'tilesets', outTsName);
  ensureDir(outTsDir);
  fs.writeFileSync(path.join(outTsDir, 'tileset.json'), `${JSON.stringify(tsJson, null, 2)}\n`);
  fs.writeFileSync(path.join(outTsDir, 'geometry.json'), `${JSON.stringify(geomJson, null, 2)}\n`);
  fs.writeFileSync(path.join(outTsDir, 'tiles.json'), `${JSON.stringify(tilesJson, null, 2)}\n`);

  // 4. Real Painted Skybox (graded from emberfall twilight or astral eclipse)
  let skyboxRel = null;
  if (spec.skyboxSource) {
    skyboxRel = 'textures/skybox.png';
    const srcSky = path.join(repoRoot, 'demos', spec.skyboxSource.demo, 'textures', spec.skyboxSource.file);
    imageJobs.push({
      op: 'grade',
      src: srcSky,
      dst: path.join(demoDir, skyboxRel),
      ...(spec.skyboxSource.grade || {}),
    });
    texturesList.push(skyboxRel);
  }

  // 4b. Optional painted VN / cinematic backdrops (graded into textures/backdrops/<name>.png)
  if (Array.isArray(spec.backdrops) && spec.backdrops.length > 0) {
    ensureDir(path.join(demoDir, 'textures', 'backdrops'));
    for (const bd of spec.backdrops) {
      const bdRel = `textures/backdrops/${bd.name}`;
      const srcBd = path.join(repoRoot, 'demos', bd.demo, 'textures', bd.file);
      imageJobs.push({
        op: 'grade',
        src: srcBd,
        dst: path.join(demoDir, bdRel),
        ...(bd.grade || {}),
      });
      texturesList.push(bdRel);
    }
  }

  // 5. Real Studio-Grade Sprites & Portraits
  const spriteIds = [];
  ensureDir(path.join(demoDir, 'sprites'));
  ensureDir(path.join(demoDir, 'textures', 'sprites'));

  for (const sp of spec.sprites || []) {
    spriteIds.push(sp.id);
    const outSpTexRel = `textures/sprites/${sp.id}.png`;
    const outSpTexAbs = path.join(demoDir, outSpTexRel);
    texturesList.push(outSpTexRel);

    let spJson;
    if (sp.kenney2d) {
      // High-res Kenney 2D Space Shooter / Prop packed into 4x4 animated billboard sheet
      const srcPng = path.join(GAME_ASSETS_ROOT, '2D assets', sp.kenney2d);
      if (!fs.existsSync(srcPng)) throw new Error(`Missing Kenney 2D PNG: ${srcPng}`);
      imageJobs.push({
        op: 'pack_2d',
        src: srcPng,
        dst: outSpTexAbs,
        cellW: 96,
        cellH: 96,
        flipY: Boolean(sp.flipY),
        rotateDeg: sp.rotateDeg || 0,
      });
      spJson = buildBillboard4DirSpriteJson(`sprites/${sp.id}.png`, 96, sp.worldSize || [1.25, 1.25]);
    } else {
      // Real flagship 8-dir 96x128 character or painted prop copied + color-graded from repo demo
      const srcDemoDir = path.join(repoRoot, 'demos', sp.fromDemo);
      const srcSpJsonPath = path.join(srcDemoDir, 'sprites', `${sp.fromSprite}.json`);
      spJson = JSON.parse(fs.readFileSync(srcSpJsonPath, 'utf8'));
      const origTexRel = spJson.src.startsWith('textures/') ? spJson.src : `textures/${spJson.src}`;
      const srcSpTexAbs = path.join(srcDemoDir, origTexRel);
      if (!fs.existsSync(srcSpTexAbs)) {
        throw new Error(`Missing source sprite texture: ${srcSpTexAbs}`);
      }
      imageJobs.push({
        op: 'grade',
        src: srcSpTexAbs,
        dst: outSpTexAbs,
        ...(sp.grade || {}),
      });
      spJson.src = `sprites/${sp.id}.png`;
      delete spJson.emissiveMapSrc;
      delete spJson.sourceModel;

      // Also copy & grade matching illustrated portrait if present or requested
      const srcPortraitName = sp.fromPortrait || `${sp.fromSprite}.png`;
      const srcPortraitAbs = path.join(srcDemoDir, 'textures', 'portraits', srcPortraitName);
      if (fs.existsSync(srcPortraitAbs)) {
        const outPortRel = `textures/portraits/${sp.id}.png`;
        ensureDir(path.join(demoDir, 'textures', 'portraits'));
        imageJobs.push({
          op: 'grade',
          src: srcPortraitAbs,
          dst: path.join(demoDir, outPortRel),
          ...(sp.grade || {}),
        });
        texturesList.push(outPortRel);
        spJson.portraitSrc = `portraits/${sp.id}.png`;
      } else {
        delete spJson.portraitSrc;
      }
    }

    const spCheck = validateSprite(spJson);
    if (!spCheck.valid) {
      throw new Error(`Invalid sprite ${spec.id}/${sp.id}: ${JSON.stringify(spCheck.issues)}`);
    }
    fs.writeFileSync(path.join(demoDir, 'sprites', `${sp.id}.json`), `${JSON.stringify(spJson, null, 2)}\n`);
  }

  // Execute all PIL image grading & packing jobs in a single fast Python invocation
  if (imageJobs.length > 0) {
    execFileSync('python3', [ART_PIPELINE_PY], {
      input: JSON.stringify(imageJobs),
      stdio: ['pipe', 'inherit', 'inherit'],
    });
  }

  // 6. Maps (with Emberfall-grade postProcessing, decals, atmosphere, flicker lights & sprite triggers)
  const moodKey = `${spec.id} ${spec.genre}`.toLowerCase();
  const isHorrorOrSouls = /horror|asylum|ward|souls|cathedral/.test(moodKey);
  const isNeonSciFi = /fps|shooter|rail|neon|starwing|trench|cyber/.test(moodKey);
  const isStealthNoir = /stealth|heist|velvet|noir|manor|pnc/.test(moodKey);
  const isCozyWarm = /life|hearth|podcast|cinema|conservatory|vn|builder|harbor|puzzle|prism|horizon/.test(moodKey);

  const defaultPostProcessing = isHorrorOrSouls
    ? {
        bloom: { enabled: true, threshold: 0.45, intensity: 0.78, radius: 3.0 },
        ssao: { enabled: true, intensity: 0.56, radius: 2.4, bias: 0.08, maxDistance: 5.0 },
        toneMap: { enabled: true, mode: 'aces', exposure: 1.02, contrast: 1.3, saturation: 1.12 },
        vignette: { enabled: true, intensity: 0.58, softness: 0.46 },
      }
    : isNeonSciFi
      ? {
          bloom: { enabled: true, threshold: 0.42, intensity: 0.88, radius: 3.2 },
          ssao: { enabled: true, intensity: 0.44, radius: 2.0, bias: 0.08, maxDistance: 4.2 },
          toneMap: { enabled: true, mode: 'aces', exposure: 1.12, contrast: 1.28, saturation: 1.34 },
          vignette: { enabled: true, intensity: 0.46, softness: 0.5 },
        }
      : isStealthNoir
        ? {
            bloom: { enabled: true, threshold: 0.48, intensity: 0.7, radius: 2.8 },
            ssao: { enabled: true, intensity: 0.52, radius: 2.2, bias: 0.08, maxDistance: 4.5 },
            toneMap: { enabled: true, mode: 'aces', exposure: 1.06, contrast: 1.26, saturation: 1.18 },
            vignette: { enabled: true, intensity: 0.5, softness: 0.48 },
          }
        : {
            bloom: { enabled: true, threshold: 0.52, intensity: 0.68, radius: 2.6 },
            ssao: { enabled: true, intensity: 0.44, radius: 2.1, bias: 0.08, maxDistance: 4.5 },
            toneMap: { enabled: true, mode: 'aces', exposure: 1.1, contrast: 1.2, saturation: 1.22 },
            vignette: { enabled: true, intensity: 0.36, softness: 0.56 },
          };

  const generatedTriggers = {};
  const mapIds = [];
  for (const z of spec.zones || []) {
    mapIds.push(z.id);
    const zDir = path.join(demoDir, 'maps', z.id);
    ensureDir(zDir);
    const cx = Math.round(z.width * 0.5);
    const cy = Math.round(z.height * 0.5);

    const zoneLights = (Array.isArray(z.lights) ? z.lights : []).map(l => {
      const isWarm = (l.color?.[0] ?? 0) > 0.75 && (l.color?.[2] ?? 1) < 0.55;
      if (isWarm && !l.flicker) {
        return { ...l, flicker: { speed: 0.11, amount: 0.07 } };
      }
      return l;
    });
    if (zoneLights.length < 2) {
      zoneLights.push({
        id: `${z.id}_rim_light`,
        pos: [Math.max(1, z.width - 2), 2, 6.5],
        color: isNeonSciFi ? [0.35, 0.82, 1.0] : [0.52, 0.72, 1.0],
        range: Math.max(14, Math.max(z.width, z.height)),
        intensity: 0.85,
      });
    }
    if (zoneLights.length < 3) {
      zoneLights.push({
        id: `${z.id}_warm_fill`,
        pos: [cx, cy, 3.8],
        color: isNeonSciFi ? [1.0, 0.42, 0.72] : [1.0, 0.76, 0.44],
        range: Math.max(10, Math.round(Math.max(z.width, z.height) * 0.75)),
        intensity: 0.78,
        flicker: { speed: 0.1, amount: 0.05 },
      });
    }

    const zoneAtmosphere = {
      fogNear: isHorrorOrSouls ? 14 : 34,
      fogFar: isHorrorOrSouls ? 48 : 96,
      fogHeightFalloff: 0.2,
      bounceStrength: isCozyWarm ? 0.16 : 0.11,
      windStrength: 0.22,
      windDirection: [1, 0.35],
      ...(z.atmosphere || {}),
      shadows: {
        enabled: true,
        softness: 0.55,
        bias: 0.0045,
        resolution: 1024,
        ...(z.atmosphere?.shadows || {}),
      },
    };

    const zoneDecals =
      Array.isArray(z.decals) && z.decals.length > 0
        ? z.decals
        : [
            {
              id: `${z.id}_puddle_c`,
              pos: [cx - 1.2, cy + 1.0, 0.01],
              shape: 'puddle',
              size: [2.1, 1.4],
              color: isNeonSciFi ? [0.22, 0.85, 1.0] : isHorrorOrSouls ? [0.65, 0.22, 0.2] : [0.95, 0.72, 0.28],
              opacity: isCozyWarm ? 0.22 : 0.3,
              wetness: 0.96,
            },
            {
              id: `${z.id}_puddle_e`,
              pos: [Math.min(z.width - 2, cx + 2.4), Math.max(2, cy - 1.2), 0.01],
              shape: 'puddle',
              size: [1.7, 1.2],
              color: isNeonSciFi ? [1.0, 0.3, 0.7] : [0.42, 0.52, 0.72],
              opacity: isCozyWarm ? 0.18 : 0.26,
              wetness: 0.92,
            },
          ];

    const zoneEmitters = Array.isArray(z.emitters) ? [...z.emitters] : [];
    if (zoneEmitters.length === 0) {
      zoneEmitters.push({
        id: `${z.id}_ambient_motes`,
        preset: isHorrorOrSouls || isStealthNoir ? 'embers' : 'fireflies',
        pos: [cx, cy, 1.4],
        area: [Math.max(4, z.width * 0.65), Math.max(4, z.height * 0.65), 2.4],
        rate: isHorrorOrSouls ? 6.5 : 4.2,
      });
    }
    if (zoneEmitters.length < 2) {
      zoneEmitters.push({
        id: `${z.id}_edge_mist`,
        preset: isNeonSciFi ? 'embers' : 'mist',
        pos: [Math.max(1.2, z.width * 0.2), Math.max(1.2, z.height * 0.8), 0.4],
        rate: isNeonSciFi ? 5.0 : 9.0,
        size: 1.5,
      });
    }

    const zoneSprites = (z.sprites || []).map((sp, idx) => {
      if (idx === 0 || sp.bindCamera || sp.scripts?.onInteract) return sp;
      const trigName = `sprite/${sp.id}_talk`;
      const trigRel = `triggers/${trigName}.pxs`;
      const prettyName = String(sp.id || 'Character')
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase());
      const flagKey = `met_${sp.id}`;
      const zoneLabel = String(z.name || spec.title).replace(/"/g, "'");
      const firstLine = (sp.dialogue || `Welcome to ${zoneLabel}. Keep your eyes open—every corner here hides a clue.`).replace(/"/g, "'");
      const repeatLine = (sp.repeatDialogue || `Still exploring ${zoneLabel}? Check the landmarks and talk to everyone nearby.`).replace(/"/g, "'");
      generatedTriggers[trigRel] = [
        `-- Interactive trigger for ${prettyName} (${spec.title})`,
        `local seen = pixos.get_flag("${flagKey}")`,
        `local count = pixos.get_flag("interactions_count") or 0`,
        `if not seen then`,
        `  pixos.set_flag("${flagKey}", true)`,
        `  pixos.set_flag("interactions_count", count + 1)`,
        `  pixos.play_pixel_vfx("sparkle", { targetId = "${sp.id}", count = 18 })`,
        `  pixos.show_dialogue("${prettyName}", "${firstLine}")`,
        `else`,
        `  pixos.show_dialogue("${prettyName}", "${repeatLine}")`,
        `end`,
        '',
      ].join('\n');
      return {
        ...sp,
        scripts: { ...(sp.scripts || {}), onInteract: trigName },
      };
    });

    const mapDoc = {
      id: z.id,
      name: z.name,
      mode: spec.modeName,
      tileset: outTsName,
      bounds: [0, 0, z.width, z.height],
      voidZ: z.voidZ ?? -0.6,
      ...(skyboxRel ? { skyboxTexture: skyboxRel } : {}),
      ...(z.audioSrc ? { audioSrc: z.audioSrc } : {}),
      atmosphere: zoneAtmosphere,
      postProcessing: z.postProcessing || defaultPostProcessing,
      decals: zoneDecals,
      sprites: zoneSprites,
      portals: z.portals || [],
      lights: zoneLights,
      emitters: zoneEmitters,
      objects: z.objects || [],
    };
    const mCheck = validateMap(mapDoc);
    if (!mCheck.valid) {
      throw new Error(`Invalid map ${spec.id}/${z.id}: ${JSON.stringify(mCheck.issues)}`);
    }
    fs.writeFileSync(path.join(zDir, 'map.json'), `${JSON.stringify(mapDoc, null, 2)}\n`);
    fs.writeFileSync(path.join(zDir, 'cells.json'), `${JSON.stringify(z.cells)}\n`);
    fs.writeFileSync(path.join(zDir, 'heights.json'), `${JSON.stringify(z.heights)}\n`);
  }

  // 7. Mode Scripts
  const modeDir = path.join(demoDir, 'modes', spec.modeName);
  ensureDir(modeDir);
  fs.writeFileSync(
    path.join(modeDir, 'mode.json'),
    `${JSON.stringify({ name: spec.modeName, setup: 'setup.pxs', update: 'update.pxs' }, null, 2)}\n`
  );
  let ambientLua = '';
  if (Array.isArray(spec.ambientNpcs) && spec.ambientNpcs.length > 0) {
    const entries = spec.ambientNpcs.map(n => {
      const look = n.lookAtId ? `'${n.lookAtId}'` : 'nil';
      const vfx = n.moodVfx ? `'${n.moodVfx}'` : 'nil';
      return `  { id = '${n.id}', homeX = nil, homeY = nil, tx = nil, ty = nil, wait = ${n.initialWait ?? 450}, radius = ${n.radius ?? 1.5}, speed = ${n.speed ?? 0.022}, pauseMin = ${n.pauseMin ?? 1200}, pauseMax = ${n.pauseMax ?? 2800}, lookAtId = ${look}, moodVfx = ${vfx}, moodCool = 4500 }`;
    }).join(',\n');
    ambientLua = `
local _PIXOS_AMBIENT = {
${entries}
}
local function _pixos_face_toward(id, fx, fy, tx, ty)
  local dx, dy = tx - fx, ty - fy
  if math.abs(dx) < 0.05 and math.abs(dy) < 0.05 then return end
  local ax, ay = math.abs(dx), math.abs(dy)
  local ns = ay > ax * 0.4142 and (dy > 0 and 'S' or 'N') or ''
  local ew = ax > ay * 0.4142 and (dx > 0 and 'E' or 'W') or ''
  if (ns ~= '' or ew ~= '') and pixos.set_sprite_facing then
    pixos.set_sprite_facing(id, ns .. ew)
  end
end
local function _pixos_tick_npcs()
  if _pixos_locked() then return end
  if pixos.is_cutscene_playing and pixos.is_cutscene_playing() then return end
  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  local dtScale = dt / 16.67
  for _, n in ipairs(_PIXOS_AMBIENT) do
    local p = pixos.get_sprite_pos and pixos.get_sprite_pos(n.id)
    if p then
      local cx, cy = p[1], p[2]
      if not n.homeX then n.homeX, n.homeY = cx, cy end
      if n.moodCool > 0 then n.moodCool = math.max(0, n.moodCool - dt) end
      local nearPlayer = false
      if n.lookAtId then
        local lp = pixos.get_sprite_pos and pixos.get_sprite_pos(n.lookAtId)
        if lp then
          local d = math.sqrt((lp[1] - cx) ^ 2 + (lp[2] - cy) ^ 2)
          if d < 2.35 then
            nearPlayer = true
            _pixos_face_toward(n.id, cx, cy, lp[1], lp[2])
            if n.moodVfx and n.moodCool <= 0 then
              n.moodCool = 6500
              if pixos.play_pixel_vfx then pixos.play_pixel_vfx(n.moodVfx, { targetId = n.id, count = 8 }) end
            end
          end
        end
      end
      if not nearPlayer then
        if n.wait > 0 then
          n.wait = math.max(0, n.wait - dt)
          if n.wait == 0 then
            local ang = math.random() * 6.28318
            local rad = (0.35 + math.random() * 0.65) * n.radius
            local candX = n.homeX + math.cos(ang) * rad
            local candY = n.homeY + math.sin(ang) * rad
            if not pixos.can_walk or pixos.can_walk(candX, candY, n.id) then
              n.tx, n.ty = candX, candY
            else
              n.wait = 700
            end
          end
        elseif n.tx and n.ty then
          local dx, dy = n.tx - cx, n.ty - cy
          local dist = math.sqrt(dx * dx + dy * dy)
          if dist < 0.14 then
            n.tx, n.ty = nil, nil
            n.wait = n.pauseMin + math.random() * (n.pauseMax - n.pauseMin)
            if pixos.play_sprite_anim then pixos.play_sprite_anim(n.id, 'idle') end
          else
            local sx = (dx / dist) * n.speed * dtScale
            local sy = (dy / dist) * n.speed * dtScale
            if not pixos.can_walk or pixos.can_walk(cx + sx, cy + sy, n.id) then
              pixos.move_sprite(n.id, sx, sy)
            else
              n.tx, n.ty = nil, nil
              n.wait = 600
            end
          end
        end
      end
    end
  end
end
`;
  }

  const lockedHelper = 'local function _pixos_locked() local _w = pixos.get_world and pixos.get_world(); return (_w and pixos.from(_w, "isPaused")) or (pixos.is_input_locked and pixos.is_input_locked()) end\n';
  let safeModeUpdate = spec.modeUpdate;
  if (!safeModeUpdate.includes('function _pixos_locked')) {
    safeModeUpdate = safeModeUpdate.replace('return function(', lockedHelper + 'return function(');
  }
  if (ambientLua) {
    safeModeUpdate = safeModeUpdate.replace(
      'return function(',
      ambientLua + '\nreturn function('
    );
    safeModeUpdate = safeModeUpdate.replace(
      /return function\(([^)]*)\)/,
      'return function($1)\n  _pixos_tick_npcs()'
    );
  }
  fs.writeFileSync(path.join(modeDir, 'setup.pxs'), spec.modeSetup);
  fs.writeFileSync(path.join(modeDir, 'update.pxs'), safeModeUpdate);

  // 8. Extra files (.pxfx, .vfx.json, .pxc, triggers)
  const cutscenePaths = [];
  const vfxPaths = [];
  const triggerPaths = [];
  const allExtras = { ...generatedTriggers, ...(spec.extraFiles || {}) };
  for (const [relPath, content] of Object.entries(allExtras)) {
    const abs = path.join(demoDir, relPath);
    ensureDir(path.dirname(abs));
    fs.writeFileSync(abs, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
    if (relPath.startsWith('cutscenes/') && relPath.endsWith('.pxc')) cutscenePaths.push(relPath);
    if (relPath.startsWith('vfx/') && (relPath.endsWith('.vfx.json') || relPath.endsWith('.pxfx'))) {
      vfxPaths.push(relPath);
    }
    if (relPath.startsWith('triggers/') && relPath.endsWith('.pxs')) triggerPaths.push(relPath);
  }

  // Include copied model MTL textures in manifest.textures for clean archive packing
  const modelsTexDir = path.join(demoDir, 'models', 'Textures');
  if (fs.existsSync(modelsTexDir)) {
    for (const tf of fs.readdirSync(modelsTexDir)) {
      if (tf.endsWith('.png') || tf.endsWith('.jpg') || tf.endsWith('.webp')) {
        const rel = `models/Textures/${tf}`;
        if (!texturesList.includes(rel)) texturesList.push(rel);
      }
    }
  }

  // 9. Manifest
  const manifest = {
    id: spec.id,
    title: spec.title,
    version: '1.0.0',
    format: 'spritz',
    kind: spec.kind || 'game',
    formatVersion: '1.2.0',
    genre: spec.genre,
    description: spec.description,
    author: 'PixoSpritz',
    tags: spec.tags || [spec.genre],
    initialZones: [mapIds[0]],
    maps: mapIds,
    modes: [spec.modeName],
    tilesets: [outTsName],
    sprites: spriteIds,
    models: copiedModels,
    textures: texturesList,
    audio: copiedAudio,
    cutscenes: cutscenePaths,
    vfx: vfxPaths,
    triggers: triggerPaths,
    theme: { preset: spec.themePreset || 'classic-crystal' },
    saveConfig: { enabled: true, slots: 3, autosave: true },
    controls: spec.controls || {
      move: 'WASD / Arrow Keys',
      interact: 'Space / E',
      menu: 'Esc / M',
    },
    menus: {
      start: {
        title: spec.title.toUpperCase(),
        items: [
          { label: spec.startLabel || 'Start Experience', action: 'new_game' },
          { label: 'Continue / Load Save', action: 'open_saves' },
          { label: 'Controls', action: 'open_controls' },
        ],
      },
      pause: {
        title: 'PAUSE MENU',
        items: [
          { label: 'Resume', action: 'resume' },
          { label: 'Save / Load', action: 'open_saves' },
          { label: 'Controls', action: 'open_controls' },
        ],
      },
    },
    ...(spec.trophies ? { trophies: spec.trophies } : {}),
  };

  const mfCheck = validateManifest(manifest);
  if (!mfCheck.valid) {
    throw new Error(`Invalid manifest for ${spec.id}: ${JSON.stringify(mfCheck.issues)}`);
  }
  fs.writeFileSync(path.join(demoDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return {
    id: spec.id,
    title: spec.title,
    zones: mapIds.length,
    sprites: spriteIds.length,
    models: copiedModels.length,
    audio: copiedAudio.length,
  };
}
