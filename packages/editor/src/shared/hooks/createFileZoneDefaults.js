import { getZipEntries } from '../../shell/zipHelpers.js';

/**
 * Auto-detects the actual project tileset, floor tile key, and mode when
 * creating a new `maps/<id>/map.json` zone file from the New File dialog.
 */
export async function resolveNewZoneDefaults({
  zip,
  cleanPath,
  content,
  extraFiles,
  currManifest,
  findEntryByPath,
  getData,
}) {
  let finalContent = content || '';
  let finalExtras = Array.isArray(extraFiles) ? extraFiles : [];

  if (!/^maps\/[^/]+\/map\.json$/i.test(cleanPath) || typeof finalContent !== 'string') {
    return { finalContent, finalExtras };
  }

  try {
    const mapObj = JSON.parse(finalContent);
    const tilesetEntries = getZipEntries(zip).filter(e => !e.directory);
    const discoveredTilesets = tilesetEntries
      .map(e => (e.fullName || e.name || '').match(/^tilesets\/([^/]+)\/tileset\.json$/))
      .filter(Boolean)
      .map(m => m[1]);
    const availableTs = [
      ...(Array.isArray(currManifest.tilesets) ? currManifest.tilesets : []),
      ...discoveredTilesets,
    ].filter(Boolean);
    const existingMapEntry = tilesetEntries.find(e =>
      /^maps\/[^/]+\/map\.json$/i.test(e.fullName || e.name || '')
    );
    let existingMapObj = null;
    if (existingMapEntry) {
      try {
        const rawExisting = await getData(existingMapEntry, true);
        existingMapObj = JSON.parse(rawExisting || '{}');
      } catch {
        existingMapObj = null;
      }
    }
    if ((!mapObj.tileset || mapObj.tileset === 'default') && !availableTs.includes('default')) {
      mapObj.tileset = existingMapObj?.tileset || availableTs[0] || mapObj.tileset || 'default';
    }
    if (
      existingMapObj?.mode &&
      (!mapObj.mode ||
        (mapObj.mode === 'explore' &&
          Array.isArray(currManifest.modes) &&
          currManifest.modes.length > 0 &&
          !currManifest.modes.includes('explore')))
    ) {
      mapObj.mode = existingMapObj.mode;
    }
    finalContent = JSON.stringify(mapObj, null, 2);

    // Pick actual floor tile key from the resolved tileset (case-preserving)
    let floorKey = null;
    if (mapObj.tileset) {
      const tsEntry =
        findEntryByPath(`tilesets/${mapObj.tileset}/tiles.json`) ||
        findEntryByPath(`tilesets/${mapObj.tileset}/tileset.json`);
      if (tsEntry) {
        try {
          const tsRaw = await getData(tsEntry, true);
          const tsJson = JSON.parse(tsRaw || '{}');
          const keys = Object.keys(tsJson.tiles || tsJson || {});
          floorKey =
            keys.find(k => k.toLowerCase() === 'floor') ||
            keys.find(k => /floor|grass|ground|stone|tile/i.test(k)) ||
            keys[0] ||
            null;
        } catch {
          floorKey = null;
        }
      }
    }
    if (floorKey && floorKey !== 'floor') {
      finalExtras = finalExtras.map(extra => {
        if (extra?.path?.endsWith('/cells.json') && typeof extra.content === 'string') {
          try {
            const grid = JSON.parse(extra.content);
            if (Array.isArray(grid)) {
              const mapped = grid.map(row =>
                Array.isArray(row) ? row.map(c => (c === 'floor' ? floorKey : c)) : row
              );
              return { ...extra, content: JSON.stringify(mapped) };
            }
          } catch {
            return extra;
          }
        }
        return extra;
      });
    }
  } catch {
    // Keep original dialog content if not parseable JSON
  }

  return { finalContent, finalExtras };
}
