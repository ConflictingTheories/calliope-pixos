/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export async function saveModeToPackage({
  mode,
  originalMode,
  zip,
  manifestData,
  setManifestData,
  writeFile,
  findEntryByPath,
  refreshPackageView,
  modals,
  toast,
}) {
  if (!zip || !manifestData) throw new Error('Open a package before editing modes.');
  const oldName = originalMode?.name || null;
  const setupPath = `modes/${mode.name}/setup.pxs`;
  const updatePath = `modes/${mode.name}/update.pxs`;
  const teardownPath = `modes/${mode.name}/teardown.pxs`;
  const hasTeardown = Boolean(mode.teardown && mode.teardown.trim());

  await writeFile(setupPath, mode.setup);
  await writeFile(updatePath, mode.update);
  if (hasTeardown) {
    await writeFile(teardownPath, mode.teardown);
  } else {
    const existingTeardown = findEntryByPath(teardownPath);
    if (existingTeardown) await zip.remove(existingTeardown);
  }
  await writeFile(
    `modes/${mode.name}/mode.json`,
    JSON.stringify(
      {
        name: mode.name,
        setup: 'setup.pxs',
        update: 'update.pxs',
        ...(hasTeardown ? { teardown: 'teardown.pxs' } : {}),
      },
      null,
      2
    )
  );

  if (oldName && oldName !== mode.name) {
    for (const file of ['setup.pxs', 'update.pxs', 'teardown.pxs', 'mode.json']) {
      const oldPath = `modes/${oldName}/${file}`;
      const entry = findEntryByPath(oldPath);
      if (entry) await zip.remove(entry);
    }
  }

  const currentModes = (manifestData.modes || []).map(item =>
    typeof item === 'string' ? item : item.name
  );
  const nextModes = currentModes.filter(item => item && item !== oldName && item !== mode.name);
  nextModes.push(mode.name);
  const nextManifest = { ...manifestData, modes: nextModes };
  await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
  setManifestData(nextManifest);
  refreshPackageView();
  modals?.setSelectedMode?.(null);
  toast?.(`Saved ${mode.name} mode and scripts`);
}

export async function deleteModeFromPackage({
  mode,
  zip,
  manifestData,
  setManifestData,
  writeFile,
  findEntryByPath,
  deleteDocumentViaBus,
  refreshPackageView,
  modals,
  toast,
}) {
  if (!zip || !manifestData) return;
  for (const file of ['setup.pxs', 'update.pxs', 'teardown.pxs', 'mode.json']) {
    const path = `modes/${mode.name}/${file}`;
    const entry = findEntryByPath(path);
    if (entry) {
      await zip.remove(entry);
      deleteDocumentViaBus(path, `Delete ${path}`);
    }
  }
  const nextManifest = {
    ...manifestData,
    modes: (manifestData.modes || []).filter(
      item => (typeof item === 'string' ? item : item.name) !== mode.name
    ),
  };
  await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
  setManifestData(nextManifest);
  refreshPackageView();
  modals?.setSelectedMode?.(null);
  toast?.(`Deleted ${mode.name} mode`);
}

export async function saveShaderToPackage({
  shaderData,
  zip,
  manifestData,
  setManifestData,
  writeFile,
  findEntryByPath,
  refreshPackageView,
  modals,
  toast,
}) {
  if (!zip || !manifestData) throw new Error('Open a package before editing shaders.');
  const path = shaderData.path || `shaders/${shaderData.name}.pxsl`;
  if (shaderData.previousPath && shaderData.previousPath !== path) {
    const previous = findEntryByPath(shaderData.previousPath);
    if (previous) await zip.remove(previous);
  }
  await writeFile(path, shaderData.source);

  const shaderPaths = (manifestData.shaders || []).map(item =>
    typeof item === 'string' ? item : item.path || item.name
  );
  const nextShaders = shaderPaths.filter(
    item => item && item !== shaderData.previousPath && item !== path
  );
  nextShaders.push(path);
  const nextManifest = { ...manifestData, shaders: nextShaders };
  await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
  setManifestData(nextManifest);
  refreshPackageView();
  modals?.setSelectedShader?.(null);
  toast?.(`Saved ${path}`);
}

export async function deleteShaderFromPackage({
  shaderItem,
  zip,
  manifestData,
  setManifestData,
  writeFile,
  findEntryByPath,
  deleteDocumentViaBus,
  refreshPackageView,
  modals,
  toast,
}) {
  if (!zip || !manifestData) return;
  const path = shaderItem.path;
  if (path) {
    const entry = findEntryByPath(path);
    if (entry) {
      await zip.remove(entry);
      deleteDocumentViaBus(path, `Delete ${path}`);
    }
  }
  const nextManifest = {
    ...manifestData,
    shaders: (manifestData.shaders || []).filter(
      item => (typeof item === 'string' ? item : item.path || item.name) !== path
    ),
  };
  await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
  setManifestData(nextManifest);
  refreshPackageView();
  modals?.setSelectedShader?.(null);
  toast?.(path ? `Deleted ${path}` : 'Deleted shader');
}

export async function readMapSkyboxFromPackage({ mapId, findEntryByPath, getData }) {
  const entry = findEntryByPath(`maps/${mapId}/map.json`);
  if (!entry) return { shader: '', texture: '', timeScale: 1, tint: null };
  const map = JSON.parse(await getData(entry, true));
  const rawSkybox = map.skybox;
  const skyboxObj =
    rawSkybox && typeof rawSkybox === 'object' && !Array.isArray(rawSkybox) ? rawSkybox : null;
  const texture = map.skyboxTexture || skyboxObj?.texture || '';
  const shader =
    map.skyboxShader ||
    (typeof rawSkybox === 'string' ? rawSkybox : '') ||
    skyboxObj?.shader ||
    skyboxObj?.preset ||
    skyboxObj?.id ||
    '';
  const rawScale = map.skyboxParams?.timeScale ?? skyboxObj?.timeScale;
  const parsedScale = Number(rawScale);
  const timeScale = Number.isFinite(parsedScale) ? parsedScale : 1;
  const tint = Array.isArray(map.skyboxParams?.tint)
    ? map.skyboxParams.tint
    : Array.isArray(skyboxObj?.tint)
      ? skyboxObj.tint
      : null;
  return { shader, texture, timeScale, tint };
}

export async function applySkyboxToMap({
  mapId,
  shader,
  texture = null,
  timeScale,
  tint = null,
  activeMapPath,
  setActiveMapData,
  findEntryByPath,
  getData,
  writeFile,
  refreshPackageView,
  toast,
}) {
  const path = `maps/${mapId}/map.json`;
  const entry = findEntryByPath(path);
  if (!entry) throw new Error(`Map not found in package: ${mapId}`);
  const current = JSON.parse(await getData(entry, true));
  const updated = { ...current };
  delete updated.skybox;
  if (texture) {
    updated.skyboxTexture = texture;
    updated.skyboxShader = 'texture';
  } else {
    delete updated.skyboxTexture;
    updated.skyboxShader = shader;
  }
  const nextParams = { ...(current.skyboxParams || {}) };
  if (timeScale !== undefined && Number(timeScale) !== 1) {
    nextParams.timeScale = Number(timeScale);
  } else {
    delete nextParams.timeScale;
  }
  if (Array.isArray(tint) && tint.length === 3) {
    nextParams.tint = tint;
  } else {
    delete nextParams.tint;
  }
  if (Object.keys(nextParams).length > 0) updated.skyboxParams = nextParams;
  else delete updated.skyboxParams;
  await writeFile(path, JSON.stringify(updated, null, 2));
  if (activeMapPath === path) setActiveMapData(updated);
  refreshPackageView();
  toast?.(`Applied ${texture || shader} skybox to ${mapId}`);
}

export async function applyShaderToMap({
  mapId,
  shaderPath,
  role = 'skybox',
  activeMapPath,
  setActiveMapData,
  findEntryByPath,
  getData,
  writeFile,
  refreshPackageView,
  toast,
}) {
  const path = `maps/${mapId}/map.json`;
  const entry = findEntryByPath(path);
  if (!entry) throw new Error(`Map not found in package: ${mapId}`);
  const current = JSON.parse(await getData(entry, true));
  const updated = { ...current };
  if (role === 'skybox') {
    delete updated.skybox;
    delete updated.skyboxTexture;
    updated.skyboxShader = shaderPath;
  } else {
    updated.postProcessing = {
      ...(current.postProcessing || {}),
      customShader: shaderPath,
    };
  }
  await writeFile(path, JSON.stringify(updated, null, 2));
  if (activeMapPath === path) setActiveMapData(updated);
  refreshPackageView();
  toast?.(
    role === 'skybox'
      ? `Applied ${shaderPath} as skybox on ${mapId}`
      : `Applied ${shaderPath} as custom post-FX on ${mapId}`
  );
}
