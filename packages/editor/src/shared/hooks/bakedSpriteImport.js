/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Imports a single baked spritesheet (PNG + JSON + optional PixoScript declaration)
 * into the open Studio package and registers it in manifest.json.
 */
export async function importBakedSpriteIntoPackage({
  spriteId,
  pngBlob,
  spriteJson,
  pixoscriptDecl = null,
  zip,
  writeFile,
  manifestData,
  setManifestData,
  refreshPackageView,
  buildAssetList,
  toast,
  findEntryByPath,
  openFileRef,
}) {
  if (!zip) {
    toast?.warning?.('Open or create a package first to import baked sprites.');
    return;
  }
  const texPath = `textures/sprites/${spriteId}.png`;
  const jsonPath = `sprites/${spriteId}.json`;
  const pxsPath = `scripts/sprites/${spriteId}.pxs`;
  await writeFile(texPath, pngBlob);
  await writeFile(jsonPath, `${JSON.stringify(spriteJson, null, 2)}\n`);
  if (pixoscriptDecl) {
    await writeFile(pxsPath, pixoscriptDecl);
  }
  if (manifestData) {
    const nextSprites = Array.from(new Set([...(manifestData.sprites || []), spriteId]));
    const nextTextures = Array.from(new Set([...(manifestData.textures || []), texPath]));
    const nextScripts = pixoscriptDecl
      ? Array.from(new Set([...(manifestData.scripts || []), pxsPath]))
      : manifestData.scripts;
    const nextSpriteAnimations = {
      ...(manifestData.spriteAnimations || {}),
      [spriteId]: {
        config: jsonPath,
        texture: texPath,
        defaultAnimation: spriteJson?.defaultAnimation || 'idle',
        actions: spriteJson?.actions || {},
        animations: Object.keys(spriteJson?.animations || {}),
        ...(pixoscriptDecl ? { declaration: pxsPath } : {}),
      },
    };
    const nextManifest = {
      ...manifestData,
      sprites: nextSprites,
      textures: nextTextures,
      ...(nextScripts ? { scripts: nextScripts } : {}),
      spriteAnimations: nextSpriteAnimations,
    };
    await writeFile('manifest.json', `${JSON.stringify(nextManifest, null, 2)}\n`);
    setManifestData(nextManifest);
  }
  refreshPackageView();
  await buildAssetList(zip);
  const linkedCount = Object.keys(spriteJson?.actions || spriteJson?.animations || {}).length;
  toast?.success?.(
    `Imported baked sprite '${spriteId}' (${linkedCount} linked animations · ${jsonPath}${pixoscriptDecl ? ` + ${pxsPath}` : ''})`
  );
  const createdEntry = findEntryByPath(jsonPath);
  if (createdEntry && openFileRef?.current) {
    openFileRef.current(createdEntry);
  }
}

/**
 * Imports a modular multi-layer baked sprite set (body + equipment/hair/overlay layers)
 * into the open Studio package and updates manifest.json.
 */
export async function importBakedLayerSetIntoPackage({
  baseId,
  layers = [],
  zip,
  writeFile,
  manifestData,
  setManifestData,
  refreshPackageView,
  buildAssetList,
  toast,
}) {
  if (!zip) {
    toast?.warning?.('Open or create a package first to import baked layers.');
    return;
  }
  const addedSprites = [];
  const addedTextures = [];
  const baseLayerRefs = [];

  for (const layer of layers) {
    const texPath = layer.isBody
      ? `textures/sprites/${layer.id}.png`
      : `textures/sprites/overlays/${layer.slot}/${layer.id}.png`;
    const jsonPath = layer.isBody
      ? `sprites/${layer.id}.json`
      : `sprites/overlays/${layer.slot}/${layer.id}.json`;

    await writeFile(texPath, layer.pngBlob);
    await writeFile(jsonPath, `${JSON.stringify(layer.spriteJson, null, 2)}\n`);
    addedTextures.push(texPath);
    if (layer.isBody) {
      addedSprites.push(layer.id);
    } else {
      baseLayerRefs.push({
        slot: layer.slot,
        src: layer.spriteJson?.src || `sprites/overlays/${layer.slot}/${layer.id}.png`,
        visible: true,
      });
    }
  }

  const bodyLayer = layers.find(l => l.isBody);
  if (bodyLayer && baseLayerRefs.length > 0) {
    const mergedJson = { ...bodyLayer.spriteJson, layers: baseLayerRefs };
    await writeFile(`sprites/${bodyLayer.id}.json`, `${JSON.stringify(mergedJson, null, 2)}\n`);
  }

  if (manifestData) {
    const nextManifest = {
      ...manifestData,
      sprites: Array.from(new Set([...(manifestData.sprites || []), ...addedSprites])),
      textures: Array.from(new Set([...(manifestData.textures || []), ...addedTextures])),
    };
    await writeFile('manifest.json', `${JSON.stringify(nextManifest, null, 2)}\n`);
    setManifestData(nextManifest);
  }

  refreshPackageView();
  await buildAssetList(zip);
  toast?.success?.(
    `Imported ${layers.length} modular sprite layer(s) for '${baseId}' into package.`
  );
}
