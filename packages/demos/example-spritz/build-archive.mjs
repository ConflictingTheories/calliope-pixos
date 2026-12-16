import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { validateManifest } from '../../specs/src/validator.js';
import { validateSemantics } from '../../specs/src/semantic.js';
import { LATEST_FORMAT_VERSION } from '../../specs/src/migrations/index.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.join(root, 'elemental-trials.pxz');
const zip = new JSZip();

/**
 * Lists files.
 * @param {*} directory - Directory.
 * @param {Function} [predicate] - Predicate.
 * @returns {Array<any>}
 */
function listFiles(directory, predicate = () => true) {
  const absolute = path.join(root, directory);
  if (!fs.existsSync(absolute)) return [];

  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap(entry => {
    const relative = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return listFiles(relative, predicate);
    return predicate(relative) ? [relative] : [];
  });
}

/**
 * Handles ids from directories.
 * @param {*} directory - Directory.
 * @param {*} requiredFile - Required file.
 * @returns {*}
 */
function idsFromDirectories(directory, requiredFile) {
  return fs
    .readdirSync(path.join(root, directory), { withFileTypes: true })
    .filter(
      entry =>
        entry.isDirectory() && fs.existsSync(path.join(root, directory, entry.name, requiredFile))
    )
    .map(entry => entry.name)
    .sort();
}

/**
 * Handles image path.
 * @param {*} file - File.
 * @returns {boolean}
 */
function imagePath(file) {
  return /\.(?:bmp|gif|jpe?g|png|svg|webp)$/i.test(file);
}

/**
 * Handles paths with extension.
 * @param {*} directory - Directory.
 * @param {*} extension - Extension.
 * @returns {*}
 */
function pathsWithExtension(directory, extension) {
  return listFiles(directory, file => path.extname(file).toLowerCase() === extension).sort();
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.local.json'), 'utf8'));
manifest.format = 'pixozine';
manifest.formatVersion = LATEST_FORMAT_VERSION;
manifest.maps = idsFromDirectories('maps', 'map.json');
manifest.tilesets = idsFromDirectories('tilesets', 'tileset.json');
manifest.sprites = pathsWithExtension('sprites', '.json').map(file =>
  file.slice('sprites/'.length, -'.json'.length)
);
manifest.models = pathsWithExtension('models', '.obj').map(file => path.basename(file, '.obj'));
manifest.textures = listFiles('textures', imagePath).sort();
manifest.audio = pathsWithExtension('audio', '.mp3');
manifest.shaders = pathsWithExtension('shaders', '.pxsl');
manifest.scripts = pathsWithExtension('modes', '.pxs');
manifest.cutscenes = pathsWithExtension('cutscenes', '.pxc');
manifest.callbacks = pathsWithExtension('callbacks', '.pxs');
manifest.triggers = pathsWithExtension('triggers', '.pxs');

const packageFiles = [
  'README.md',
  ...[
    'maps',
    'sprites',
    'tilesets',
    'textures',
    'models',
    'audio',
    'modes',
    'cutscenes',
    'callbacks',
    'triggers',
    'shaders',
  ].flatMap(directory => listFiles(directory)),
].sort();
const archiveFiles = ['manifest.json', ...packageFiles];
const structural = validateManifest(manifest);
const semantic = validateSemantics(manifest, { archiveFiles });
const errors = [...structural.issues, ...semantic.issues].filter(
  issue => issue.severity === 'error'
);
if (errors.length) {
  throw new Error(`Demo package validation failed:\n${JSON.stringify(errors, null, 2)}`);
}

zip.file('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
for (const file of packageFiles) {
  zip.file(file, fs.readFileSync(path.join(root, file)), {
    date: new Date('1980-01-01T00:00:00.000Z'),
  });
}

const archive = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 9 },
  platform: 'DOS',
});
fs.writeFileSync(outputPath, archive);
console.log(`Created ${path.relative(root, outputPath)} (${archiveFiles.length} entries)`);
