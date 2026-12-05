import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.join(__dirname, 'aether-chronicles.pxz');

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
