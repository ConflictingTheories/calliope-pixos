/**
 * Shared file-writer, optional local asset importer, and deterministic `.pxz`
 * ZIP packer for PixoSpritz demo archive builders (`packages/demos/<id>/build-archive.mjs`).
 */
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const DETERMINISTIC_DATE = new Date('2026-01-01T00:00:00.000Z');

/**
 * Resolves the optional external GameAssets root directory (env-overridable).
 * @returns {string}
 */
export function resolveAssetsRoot() {
  return (
    process.env.PIXOS_GAME_ASSETS ||
    (process.env.HOME ? path.join(process.env.HOME, 'Documents', 'GameAssets') : './GameAssets')
  );
}

/**
 * Creates a tracked file writer and `.pxz` archive builder rooted at `rootDir`.
 * @param {string} rootDir - Absolute path to the demo directory.
 */
export function createDemoWriter(rootDir) {
  /** @type {string[]} */
  const writtenFiles = [];

  function track(rel) {
    if (!writtenFiles.includes(rel)) writtenFiles.push(rel);
  }

  function putFile(rel, content) {
    const full = path.join(rootDir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    track(rel);
  }

  function putJson(rel, obj) {
    putFile(rel, `${JSON.stringify(obj, null, 2)}\n`);
  }

  function copyIfPresent(srcAbs, relDest, transformText = null) {
    const existing = path.join(rootDir, relDest);
    try {
      if (fs.existsSync(srcAbs)) {
        if (transformText) {
          putFile(relDest, transformText(fs.readFileSync(srcAbs, 'utf8')));
        } else {
          putFile(relDest, fs.readFileSync(srcAbs));
        }
        return true;
      }
    } catch {
      // Fall back to already-checked-in repo asset if external folder is unavailable.
    }
    if (fs.existsSync(existing)) {
      track(relDest);
      return true;
    }
    return false;
  }

  function putTrigger(rel, body) {
    putFile(`triggers/${rel}.pxs`, body);
    putFile(`scripts/${rel}.pxs`, body);
  }

  async function writePxz(outPath, files = writtenFiles) {
    const zip = new JSZip();
    for (const rel of [...files].sort()) {
      const full = path.join(rootDir, rel);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        zip.file(rel, fs.readFileSync(full), { date: DETERMINISTIC_DATE });
      }
    }
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    fs.writeFileSync(outPath, bytes);
    return bytes;
  }

  return {
    writtenFiles,
    putFile,
    putJson,
    copyIfPresent,
    putTrigger,
    writePxz,
  };
}
