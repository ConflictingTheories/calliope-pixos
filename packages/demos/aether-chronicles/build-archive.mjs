import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAssetsRoot } from '../../../scripts/lib/demoArchiveUtils.mjs';
import JSZip from 'jszip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.join(__dirname, 'aether-chronicles.pxz');

const ASSETS_ROOT = resolveAssetsRoot();
const DUNGEON_OBJ = path.join(ASSETS_ROOT, '3D assets/Mini Dungeon/Models/OBJ format');
const ASSETS_AUDIO = path.join(ASSETS_ROOT, 'Audio');
const ASSETS_UI = path.join(ASSETS_ROOT, 'UI assets');

/**
 * Copies asset.
 * @param {*} srcAbs - Src abs.
 * @param {*} relDest - Rel dest.
 * @param {string} [transformText] - Transform text.
 * @returns {boolean}
 */
function copyAsset(srcAbs, relDest, transformText = null) {
  const destAbs = path.join(__dirname, relDest);
  try {
    if (fs.existsSync(srcAbs)) {
      fs.mkdirSync(path.dirname(destAbs), { recursive: true });
      if (transformText) {
        fs.writeFileSync(destAbs, transformText(fs.readFileSync(srcAbs, 'utf8')));
      } else {
        fs.writeFileSync(destAbs, fs.readFileSync(srcAbs));
      }
      return true;
    }
  } catch {
    // Fallback to already-copied in-repo assets
  }
  return fs.existsSync(destAbs);
}

// 1. Official Kenney CC0 Mini Dungeon 3D props (kit-isolated colormap)
copyAsset(path.join(DUNGEON_OBJ, 'Textures/colormap.png'), 'models/Textures/dungeon_colormap.png');
for (const prop of ['column', 'chest', 'coin']) {
  copyAsset(path.join(DUNGEON_OBJ, `${prop}.obj`), `models/dungeon-${prop}.obj`, txt =>
    txt.replace(`mtllib ${prop}.mtl`, `mtllib dungeon-${prop}.mtl`)
  );
  copyAsset(path.join(DUNGEON_OBJ, `${prop}.mtl`), `models/dungeon-${prop}.mtl`, txt =>
    txt.replace(/Textures\/colormap\.png/g, 'Textures/dungeon_colormap.png')
  );
}

// 2. Official Kenney Fantasy UI Borders
copyAsset(
  path.join(ASSETS_UI, 'Fantasy UI Borders/PNG/Default/Border/panel-border-009.png'),
  'textures/ui/panel_border.png'
);

// 3. Official Kenney CC0 Studio OGG Audio (replacing procedural WAVs)
const AUDIO_MAP = [
  ['Music Loops/Loops/Space Cadet.ogg', 'audio/music/sanctuary_theme.ogg'],
  ['Music Loops/Loops/Time Driving.ogg', 'audio/music/spire_battle.ogg'],
  ['Interface Sounds/Audio/confirmation_003.ogg', 'audio/sfx/chime.ogg'],
  ['Impact Sounds/Audio/impactPlate_heavy_000.ogg', 'audio/sfx/hit.ogg'],
];
for (const [srcRel, destRel] of AUDIO_MAP) {
  copyAsset(path.join(ASSETS_AUDIO, srcRel), destRel);
}

const includeDirs = [
  'audio',
  'cutscenes',
  'maps',
  'models',
  'modes',
  'scripts',
  'sprites',
  'textures',
  'tilesets',
  'triggers',
];

/**
 * Handles walk.
 * @param {string} dir - Dir.
 * @param {string} base - Base.
 * @param {JSZip} zip - ZIP.
 */
function walk(dir, base, zip) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    const rel = path.posix.join(base, entry.name);
    if (entry.isDirectory()) {
      walk(full, rel, zip);
    } else {
      zip.file(rel, fs.readFileSync(full));
    }
  }
}

const zip = new JSZip();
zip.file('manifest.json', fs.readFileSync(path.join(__dirname, 'manifest.json')));
for (const d of includeDirs) {
  const full = path.join(__dirname, d);
  if (fs.existsSync(full)) walk(full, d, zip);
}

const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
fs.writeFileSync(outPath, bytes);
console.log(`Built ${outPath} (${bytes.length} bytes)`);
