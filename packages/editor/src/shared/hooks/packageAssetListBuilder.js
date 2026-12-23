import { getZipEntries } from '../../shell/zipHelpers.js';

/**
 * Incrementally builds the image asset thumbnail list for an open ZIP package,
 * reusing unchanged blob URLs and yielding every 8 decoded images to keep the UI responsive.
 */
export async function buildPackageAssetList({
  zipFs,
  assetThumbCacheRef,
  buildAssetRunRef,
  getData,
  toDataUri,
  revokeAssetBlobUrls,
  setAssets,
}) {
  const runId = ++buildAssetRunRef.current;
  const allEntries = getZipEntries(zipFs);
  if (!zipFs || allEntries.length === 0) {
    revokeAssetBlobUrls();
    setAssets([]);
    return;
  }
  const pathOf = entry => {
    if (entry.fullName) return entry.fullName;
    const parts = [];
    let current = entry;
    while (current && current.name) {
      parts.unshift(current.name);
      current = current.parent;
    }
    return parts.join('/');
  };
  const imageExts = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp']);
  const imageEntries = allEntries.filter(
    entry => !entry.directory && imageExts.has(entry.name.split('.').pop().toLowerCase())
  );
  const canUseBlobUrl =
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof Blob !== 'undefined';

  const prevCache = assetThumbCacheRef.current;
  const nextCache = new Map();
  const pendingDecode = [];
  const list = [];

  for (const entry of imageEntries) {
    const path = pathOf(entry);
    const cached = prevCache.get(path);
    if (cached && cached.entry === entry && cached.uri) {
      nextCache.set(path, cached);
      list.push({ name: entry.name, path, uri: cached.uri });
    } else {
      pendingDecode.push({ entry, path });
    }
  }

  if (pendingDecode.length === 0 && nextCache.size === prevCache.size) {
    return;
  }

  // Immediately emit already-cached entries so the catalog never sits blank during decodes
  if (list.length > 0 && pendingDecode.length > 0) {
    setAssets([...list]);
  }

  const newlyCreatedBlobs = [];
  const CHUNK_SIZE = 8;

  for (let i = 0; i < pendingDecode.length; i += CHUNK_SIZE) {
    if (runId !== buildAssetRunRef.current) {
      if (canUseBlobUrl) {
        for (const u of newlyCreatedBlobs) {
          try {
            URL.revokeObjectURL(u);
          } catch {
            /* ignore */
          }
        }
      }
      return;
    }
    const chunk = pendingDecode.slice(i, i + CHUNK_SIZE);
    const chunkItems = await Promise.all(
      chunk.map(async ({ entry, path }) => {
        try {
          const bin = await getData(entry, false);
          if (!bin) return null;
          const ext = entry.name.split('.').pop().toLowerCase();
          const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
          let uri;
          let isBlob = false;
          if (canUseBlobUrl) {
            const blob = bin instanceof Blob ? bin : new Blob([bin], { type: mime });
            uri = URL.createObjectURL(blob);
            isBlob = true;
            newlyCreatedBlobs.push(uri);
          } else {
            uri = toDataUri(bin, mime);
          }
          return { entry, name: entry.name, path, uri, isBlob };
        } catch {
          return null;
        }
      })
    );
    let added = 0;
    for (const item of chunkItems) {
      if (item) {
        nextCache.set(item.path, item);
        list.push({ name: item.name, path: item.path, uri: item.uri });
        added += 1;
      }
    }
    if (runId === buildAssetRunRef.current && added > 0 && i + CHUNK_SIZE < pendingDecode.length) {
      setAssets([...list]);
    }
    if (i + CHUNK_SIZE < pendingDecode.length) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  if (runId !== buildAssetRunRef.current) {
    if (canUseBlobUrl) {
      for (const u of newlyCreatedBlobs) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          /* ignore */
        }
      }
    }
    return;
  }

  if (canUseBlobUrl) {
    for (const [path, rec] of prevCache.entries()) {
      const kept = nextCache.get(path);
      if (rec?.isBlob && rec.uri && (!kept || kept.uri !== rec.uri)) {
        try {
          URL.revokeObjectURL(rec.uri);
        } catch {
          /* ignore */
        }
      }
    }
  }
  assetThumbCacheRef.current = nextCache;
  setAssets(list);
}
