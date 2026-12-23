/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Zero-copy JSZip-compatible adapter for zip.js FS trees used by Studio SceneTest.
 */

/**
 * Reads a zip.js FS entry in the requested format without re-archiving the package.
 * @param {Record<string, any>} entry
 * @param {string} [type='string']
 * @returns {Promise<any>}
 */
export async function readFsEntry(entry, type = 'string') {
  if (!entry) return null;
  const normType = String(type || 'string').toLowerCase();
  if (normType === 'string' && typeof entry.getText === 'function') {
    return entry.getText();
  }
  if (
    (normType === 'uint8array' || normType === 'arraybuffer' || normType === 'base64') &&
    typeof entry.getUint8Array === 'function'
  ) {
    const bytes = await entry.getUint8Array();
    if (normType === 'uint8array') return bytes;
    if (normType === 'base64') {
      const CHUNK = 0x8000;
      const parts = [];
      for (let i = 0; i < bytes.length; i += CHUNK) {
        parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
      }
      return btoa(parts.join(''));
    }
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
  if (normType === 'blob' && typeof entry.getBlob === 'function') {
    return entry.getBlob();
  }
  if (entry?.data?.getData) {
    const stream = new TransformStream();
    const response = new Response(stream.readable);
    let dataPromise;
    switch (type) {
      case 'arraybuffer':
      case 'arrayBuffer':
        dataPromise = response.arrayBuffer();
        break;
      case 'blob':
        dataPromise = response.blob();
        break;
      case 'uint8array':
        dataPromise = response.arrayBuffer().then(buf => new Uint8Array(buf));
        break;
      default:
        dataPromise = response.text();
    }
    await entry.data.getData(stream.writable);
    return dataPromise;
  }
  return null;
}

/**
 * Wraps a zip.js FS tree in a zero-copy JSZip-compatible adapter (supporting
 * string lookup, RegExp queries, and hot-reload text overrides) so Studio
 * Playtest launches immediately without re-compressing and re-unzipping the
 * entire .pxz package on every run.
 * @param {Record<string, any>} zip
 * @returns {Record<string, any>|null}
 */
export function createLiveZipAdapter(zip) {
  if (!zip || typeof zip.file === 'function') return zip;
  if (!zip.root) return null;

  const overrides = new Map();
  const entryByPath = new Map();
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const fullPath = (child.fullName?.includes('/') ? child.fullName : parentPath).replace(
        /^\/+/,
        ''
      );
      if (child.directory) {
        walk(child, parentPath);
      } else if (fullPath) {
        entryByPath.set(fullPath, child);
      }
    }
  };
  walk(zip.root);

  const makeStringHandle = (name, text) => ({
    name,
    async: async type => {
      if (type === 'arraybuffer' || type === 'arrayBuffer') {
        return new TextEncoder().encode(text).buffer;
      }
      if (type === 'blob') return new Blob([text]);
      if (type === 'uint8array') return new TextEncoder().encode(text);
      return text;
    },
  });

  const resolvePath = target => {
    const clean = String(target || '').replace(/^\/+/, '');
    if (!clean) return null;
    if (overrides.has(clean)) return { path: clean, override: overrides.get(clean) };
    if (entryByPath.has(clean)) return { path: clean, entry: entryByPath.get(clean) };
    const suffix = `/${clean}`;
    for (const [p, entry] of entryByPath.entries()) {
      if (p.endsWith(suffix)) return { path: p, entry };
    }
    return null;
  };

  return {
    file(pathOrRegex, content) {
      if (typeof pathOrRegex === 'string' && content !== undefined) {
        overrides.set(pathOrRegex.replace(/^\/+/, ''), String(content));
        return this;
      }
      if (pathOrRegex instanceof RegExp) {
        const results = [];
        const seen = new Set();
        for (const [p, text] of overrides.entries()) {
          if (pathOrRegex.test(p)) {
            seen.add(p);
            results.push(makeStringHandle(p, text));
          }
        }
        for (const [p, entry] of entryByPath.entries()) {
          if (!seen.has(p) && pathOrRegex.test(p)) {
            results.push({ name: p, async: type => readFsEntry(entry, type) });
          }
        }
        return results;
      }
      const hit = resolvePath(pathOrRegex);
      if (!hit) return null;
      if (hit.override !== undefined) return makeStringHandle(hit.path, hit.override);
      return { name: hit.path, async: type => readFsEntry(hit.entry, type) };
    },
    async has(path) {
      return Boolean(resolvePath(path));
    },
  };
}

/**
 * Reads package text from either a JSZip instance or a zip.js FS tree.
 * @param {any} zip - ZIP.
 * @param {string} path - Path.
 * @returns {Promise<string|null>}
 */
export async function readPackageText(zip, path) {
  const entry = typeof zip?.file === 'function' ? zip.file(path) : null;
  if (entry?.async) return entry.async('string');
  const adapter = createLiveZipAdapter(zip);
  const adapted = adapter?.file?.(path);
  return adapted?.async ? adapted.async('string') : null;
}
