import { getZipEntries } from '../zipHelpers.js';

/**
 * Gets entry path.
 * @param {*} ent - Ent.
 * @returns {string}
 */
function getEntryPath(ent) {
  if (ent.fullName) return ent.fullName;
  const parts = [];
  let current = ent;
  while (current && current.name) {
    parts.unshift(current.name);
    current = current.parent;
  }
  return parts.join('/');
}

/**
 * Checks whether external ref.
 * @param {string} uri - Uri.
 * @returns {boolean}
 */
function isExternalRef(uri) {
  return (
    typeof uri === 'string' &&
    uri.length > 0 &&
    !uri.startsWith('data:') &&
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(uri)
  );
}

/**
 * Normalizes path.
 * @param {*} p - P.
 * @returns {string}
 */
function normalizePath(p) {
  const out = [];
  for (const part of p.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length > 0) out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

/**
 * Executes guess image mime.
 * @param {*} ref - Ref.
 * @returns {string}
 */
function guessImageMime(ref) {
  const ext = ref.split('?')[0].split('.').pop().toLowerCase();
  const lookup = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
  };
  return lookup[ext] || 'image/png';
}

/**
 * Opens an `.obj`, `.gltf`, `.glb`, or `.mtl` model asset into a `ModelPreview` tab,
 * resolving companion textures, `.mtl` materials, and external glTF buffer/image URIs.
 * @param {{ entry: any, zip: JSZip, getData: any, getEntryFullPath: string, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openModelPreviewEntry({
  entry,
  zip,
  getData,
  getEntryFullPath,
  toDataUri,
  openTab,
  ModelPreview,
  onBakeToSprite,
}) {
  const extension = entry.name.split('.').pop().toLowerCase();
  const entryPath = getEntryPath(entry);
  const modelDir = entryPath.substring(0, entryPath.lastIndexOf('/') + 1);
  const allEntries = getZipEntries(zip).filter(e => !e.directory);

  if (extension === 'obj') {
    const objBytes = await getData(entry, false);
    const objText = new TextDecoder().decode(objBytes);
    const mtlMatch = objText.match(/mtllib\s+(.+)/i);
    const mtlFileName = mtlMatch ? mtlMatch[1].trim() : null;

    let mtlContent = '';
    const materials = {};
    if (mtlFileName) {
      const mtlPath = modelDir + mtlFileName;
      const mtlEntry = allEntries.find(e => (e.fullName || e.name) === mtlPath);
      if (mtlEntry) {
        const mtlBytes = await getData(mtlEntry, false);
        mtlContent = new TextDecoder().decode(mtlBytes);
        let currentMaterial = null;
        for (const line of mtlContent.split(/\r?\n/)) {
          const parts = line.trim().split(/\s+/);
          if (parts[0] === 'newmtl') {
            currentMaterial = parts[1];
            materials[currentMaterial] = {};
          } else if (currentMaterial && parts[0] === 'map_Kd') {
            materials[currentMaterial].map_Kd = parts.slice(1).join(' ');
          }
        }
      }
    }

    const textures = {};
    for (const matName of Object.keys(materials)) {
      const mat = materials[matName];
      if (!mat.map_Kd) continue;
      const texPath = modelDir + mat.map_Kd;
      const texEntry = allEntries.find(e => (e.fullName || e.name) === texPath);
      if (texEntry) {
        const texBytes = await getData(texEntry, false);
        const texExt = mat.map_Kd.split('.').pop().toLowerCase();
        const texMime = `image/${texExt === 'jpg' ? 'jpeg' : texExt}`;
        textures[mat.map_Kd] = toDataUri(texBytes, texMime);
      }
    }

    openTab(
      getEntryFullPath(entry),
      entry.name,
      <ModelPreview
        key={getEntryFullPath(entry)}
        fileName={entry.name}
        content={objText}
        mtlContent={mtlContent}
        textures={textures}
        textureBasePath={modelDir}
        onBakeToSprite={onBakeToSprite}
      />,
      'preview'
    );
    return;
  }

  if (extension === 'gltf') {
    const modelBytes = await getData(entry, false);
    const modelTabId = getEntryFullPath(entry);
    let gltfJson = null;
    let parseError = null;
    try {
      gltfJson = JSON.parse(new TextDecoder().decode(modelBytes));
    } catch (e) {
      parseError = e?.message || 'unknown parse error';
    }
    if (!gltfJson) {
      openTab(
        modelTabId,
        entry.name,
        <ModelPreview
          key={modelTabId}
          fileName={entry.name}
          error={`Could not preview ${entry.name}: the file is not valid JSON (${parseError}).`}
        />,
        'preview'
      );
      return;
    }

    const findEntryForRef = ref => {
      let decoded = ref;
      try {
        decoded = decodeURIComponent(ref);
      } catch {
        // keep raw ref
      }
      const resolved = normalizePath(modelDir + decoded);
      return allEntries.find(e => (e.fullName || e.name) === resolved) || null;
    };

    const refs = [];
    (gltfJson.buffers || []).forEach(b => {
      if (isExternalRef(b.uri))
        refs.push({ holder: b, uri: b.uri, mime: 'application/octet-stream' });
    });
    (gltfJson.images || []).forEach(img => {
      if (isExternalRef(img.uri))
        refs.push({ holder: img, uri: img.uri, mime: img.mimeType || guessImageMime(img.uri) });
    });

    const missing = [];
    for (const ref of refs) {
      const refEntry = findEntryForRef(ref.uri);
      const refBytes = refEntry ? await getData(refEntry, false) : null;
      if (!refEntry || !refBytes) {
        missing.push(ref.uri);
        continue;
      }
      ref.holder.uri = toDataUri(refBytes, ref.mime);
    }

    const gltfDataUri = toDataUri(
      new TextEncoder().encode(JSON.stringify(gltfJson)),
      'model/gltf+json'
    );
    openTab(
      modelTabId,
      entry.name,
      <ModelPreview
        key={modelTabId}
        fileName={entry.name}
        content={gltfDataUri}
        missingRefs={missing}
        onBakeToSprite={onBakeToSprite}
      />,
      'preview'
    );
    return;
  }

  const modelBytes = await getData(entry, false);
  const mimeLookup = {
    mtl: 'text/plain',
    gltf: 'model/gltf+json',
    glb: 'model/gltf-binary',
  };
  const mime = mimeLookup[extension] || 'application/octet-stream';
  const dataUri = toDataUri(modelBytes, mime);
  const companionTextures = {};
  for (const cand of allEntries) {
    const p = cand.fullName || cand.name;
    if (
      (p.startsWith(modelDir) || p.startsWith('models/Textures/')) &&
      /\.(png|jpe?g|webp)$/i.test(p)
    ) {
      const texBytes = await getData(cand, false);
      const ext = p.split('.').pop().toLowerCase();
      const texMime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
      companionTextures[p.split('/').pop()] = toDataUri(texBytes, texMime);
    }
  }
  const modelTabId = getEntryFullPath(entry);
  openTab(
    modelTabId,
    entry.name,
    <ModelPreview
      key={modelTabId}
      fileName={entry.name}
      content={dataUri}
      textures={companionTextures}
      onBakeToSprite={onBakeToSprite}
    />,
    'preview'
  );
}
