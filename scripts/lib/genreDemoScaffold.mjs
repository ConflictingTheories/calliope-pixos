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
  }
  return `models/${outName}`;
}

export function copyRepoModel(repoRoot, demoDir, sourceDemo, modelFile, targetBaseName = null) {
  const srcObj = path.join(repoRoot, 'packages', 'demos', sourceDemo, 'models', modelFile);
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
  const demoDir = path.join(repoRoot, 'packages', 'demos', spec.id);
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
  const srcTsDir = path.join(repoRoot, 'packages', 'demos', tsSpec.demo, 'tilesets', tsSpec.name);
  const tsJson = JSON.parse(fs.readFileSync(path.join(srcTsDir, 'tileset.json'), 'utf8'));
  const geomJson = JSON.parse(fs.readFileSync(path.join(srcTsDir, 'geometry.json'), 'utf8'));
  const tilesJson = JSON.parse(fs.readFileSync(path.join(srcTsDir, 'tiles.json'), 'utf8'));

  const outTsName = spec.tilesetName || tsSpec.name;
  const srcTexName = path.basename(tsJson.src);
  const srcTexPath = path.join(repoRoot, 'packages', 'demos', tsSpec.demo, 'textures', srcTexName);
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
    const srcSky = path.join(repoRoot, 'packages', 'demos', spec.skyboxSource.demo, 'textures', spec.skyboxSource.file);
    imageJobs.push({
      op: 'grade',
      src: srcSky,
      dst: path.join(demoDir, skyboxRel),
      ...(spec.skyboxSource.grade || {}),
    });
    texturesList.push(skyboxRel);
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
      const srcDemoDir = path.join(repoRoot, 'packages', 'demos', sp.fromDemo);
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

  // 6. Maps
  const mapIds = [];
  for (const z of spec.zones || []) {
    mapIds.push(z.id);
    const zDir = path.join(demoDir, 'maps', z.id);
    ensureDir(zDir);
    const mapDoc = {
      id: z.id,
      name: z.name,
      mode: spec.modeName,
      tileset: outTsName,
      bounds: [0, 0, z.width, z.height],
      voidZ: z.voidZ ?? -0.6,
      ...(skyboxRel ? { skyboxTexture: skyboxRel } : {}),
      ...(z.audioSrc ? { audioSrc: z.audioSrc } : {}),
      ...(z.atmosphere ? { atmosphere: z.atmosphere } : {}),
      sprites: z.sprites || [],
      portals: z.portals || [],
      lights: z.lights || [],
      emitters: z.emitters || [],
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
  fs.writeFileSync(path.join(modeDir, 'setup.pxs'), spec.modeSetup);
  fs.writeFileSync(path.join(modeDir, 'update.pxs'), spec.modeUpdate);

  // 8. Extra files (.pxfx, .vfx.json, .pxc, triggers)
  const cutscenePaths = [];
  const vfxPaths = [];
  const triggerPaths = [];
  for (const [relPath, content] of Object.entries(spec.extraFiles || {})) {
    const abs = path.join(demoDir, relPath);
    ensureDir(path.dirname(abs));
    fs.writeFileSync(abs, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
    if (relPath.startsWith('cutscenes/') && relPath.endsWith('.pxc')) cutscenePaths.push(relPath);
    if (relPath.startsWith('vfx/') && (relPath.endsWith('.vfx.json') || relPath.endsWith('.pxfx'))) {
      vfxPaths.push(relPath);
    }
    if (relPath.startsWith('triggers/') && relPath.endsWith('.pxs')) triggerPaths.push(relPath);
  }

  // 9. Manifest
  const manifest = {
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
