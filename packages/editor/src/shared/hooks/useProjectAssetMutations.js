/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useCallback } from 'react';
import { loadPack } from '../../core/packs/packLoader.js';
import { zipService } from '../../core/project/zipFsAdapter.js';
import { isFolderProjectSupported, openFolderProject } from '../../core/project/folderFsAdapter.js';
import { loadTemplateById, loadTemplatesIndex } from '../../data/loadTemplates.js';
import { resolveNewZoneDefaults } from './createFileZoneDefaults.js';
import { buildBlankProjectFromStarter, buildFallbackBlankProject } from './projectScaffold.js';
import {
  importBakedSpriteIntoPackage,
  importBakedLayerSetIntoPackage,
} from './bakedSpriteImport.js';
import {
  saveModeToPackage,
  deleteModeFromPackage,
  saveShaderToPackage,
  deleteShaderFromPackage,
  readMapSkyboxFromPackage,
  applySkyboxToMap,
  applyShaderToMap,
} from './packageModeShaderOps.js';

/**
 * Encapsulates Studio project mutation handlers: manifest, modes, shaders,
 * skyboxes, package/template loading, file creation, asset drops/imports,
 * and baked sprite imports.
 * @param {Record<string, any>} deps
 * @returns {Record<string, any>}
 */
export function useProjectAssetMutations({
  zip,
  setZip,
  sessionRef,
  manifestData,
  setManifestData,
  manifestDataRef,
  activeMapPath,
  setActiveMapData,
  dirtyPathsRef,
  setDirtyPaths,
  setPendingPackageOverview,
  setPendingTemplateOpen,
  loadZipFile,
  toolCore,
  writeFile,
  deleteDocumentViaBus,
  findEntryByPath,
  getData,
  refreshPackageView,
  buildAssetList,
  resetTabsRef,
  openFileRef,
  confirm,
  modals,
  toast,
}) {
  const handleSaveManifest = useCallback(
    async newManifest => {
      if (!zip) {
        toast?.('Open or create a project before saving manifest.json');
        return;
      }
      try {
        const jsonStr = JSON.stringify(newManifest, null, 2);
        await writeFile('manifest.json', jsonStr);
        setManifestData(newManifest);
        toast?.('Project settings saved');
        modals?.setProjectSettingsOpen?.(false);
      } catch (err) {
        toast?.(`Failed to save settings: ${err.message}`);
      }
    },
    [zip, writeFile, setManifestData, toast, modals]
  );

  const handleSaveMode = useCallback(
    (mode, originalMode) =>
      saveModeToPackage({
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
      }),
    [
      findEntryByPath,
      manifestData,
      modals,
      refreshPackageView,
      setManifestData,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleDeleteMode = useCallback(
    mode =>
      deleteModeFromPackage({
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
      }),
    [
      deleteDocumentViaBus,
      findEntryByPath,
      manifestData,
      modals,
      refreshPackageView,
      setManifestData,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleSaveShader = useCallback(
    shaderData =>
      saveShaderToPackage({
        shaderData,
        zip,
        manifestData,
        setManifestData,
        writeFile,
        findEntryByPath,
        refreshPackageView,
        modals,
        toast,
      }),
    [
      findEntryByPath,
      manifestData,
      modals,
      refreshPackageView,
      setManifestData,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleDeleteShader = useCallback(
    shaderItem =>
      deleteShaderFromPackage({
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
      }),
    [
      deleteDocumentViaBus,
      findEntryByPath,
      manifestData,
      modals,
      refreshPackageView,
      setManifestData,
      toast,
      writeFile,
      zip,
    ]
  );

  const readMapSkybox = useCallback(
    mapId => readMapSkyboxFromPackage({ mapId, findEntryByPath, getData }),
    [findEntryByPath, getData]
  );

  const handleApplySkybox = useCallback(
    opts =>
      applySkyboxToMap({
        ...opts,
        activeMapPath,
        setActiveMapData,
        findEntryByPath,
        getData,
        writeFile,
        refreshPackageView,
        toast,
      }),
    [
      activeMapPath,
      findEntryByPath,
      getData,
      refreshPackageView,
      setActiveMapData,
      toast,
      writeFile,
    ]
  );

  const handleApplyShaderToMap = useCallback(
    opts =>
      applyShaderToMap({
        ...opts,
        activeMapPath,
        setActiveMapData,
        findEntryByPath,
        getData,
        writeFile,
        refreshPackageView,
        toast,
      }),
    [
      activeMapPath,
      findEntryByPath,
      getData,
      refreshPackageView,
      setActiveMapData,
      toast,
      writeFile,
    ]
  );

  const handleLoadPackageFile = useCallback(
    async file => {
      if (!file) return;
      if (/\.pxpack$/i.test(file.name)) {
        try {
          const loaded = await loadPack([file]);
          modals?.openPackImport?.(loaded);
          toast?.(`Loaded PixoPack: ${loaded.manifest?.name || file.name}`);
        } catch (err) {
          toast?.error?.(`Failed to open PixoPack: ${err.message || err}`);
        }
        return;
      }
      if (/\.pxa$/i.test(file.name)) {
        try {
          const buf = await file.arrayBuffer();
          modals?.setAvatarViewerData?.({ bytes: new Uint8Array(buf), fileName: file.name });
          modals?.setAvatarViewerOpen?.(true);
          toast?.(`Opened avatar: ${file.name}`);
        } catch (err) {
          toast?.(`Failed to open avatar: ${err.message}`);
        }
        return;
      }
      if (dirtyPathsRef.current.length > 0 && confirm) {
        const ok = await confirm(
          `You have ${dirtyPathsRef.current.length} unsaved file(s). Load "${file.name}" and discard unsaved changes?`
        );
        if (!ok) return;
      }
      try {
        const fs = await loadZipFile(file);
        resetTabsRef?.current?.();
        toolCore.store?.reset?.();
        setDirtyPaths([]);
        setZip(fs);
        setPendingPackageOverview(true);
        toast?.(`Loaded package: ${file.name}`);
      } catch (err) {
        toast?.(`Failed to load package: ${err.message}`);
      }
    },
    [
      confirm,
      dirtyPathsRef,
      loadZipFile,
      modals,
      resetTabsRef,
      setDirtyPaths,
      setPendingPackageOverview,
      setZip,
      toast,
      toolCore,
    ]
  );

  const handleOpenFolderProject = useCallback(async () => {
    if (!isFolderProjectSupported()) {
      toast?.info?.(
        'Local Git folder workspaces require a Chromium/Edge browser or Desktop Studio.'
      );
      return null;
    }
    if (dirtyPathsRef.current.length > 0 && confirm) {
      const ok = await confirm(
        `You have ${dirtyPathsRef.current.length} unsaved file(s). Open a local folder project and discard unsaved changes?`
      );
      if (!ok) return null;
    }
    try {
      const fs = await openFolderProject();
      if (!fs) return null;
      resetTabsRef?.current?.();
      toolCore.store?.reset?.();
      setDirtyPaths([]);
      setZip(fs);
      setPendingPackageOverview(true);
      toast?.success?.(`Opened folder workspace: ${fs.folderName}`);
      return fs;
    } catch (err) {
      if (err?.name === 'AbortError') return null;
      toast?.error?.(`Failed to open folder project: ${err?.message || err}`);
      return null;
    }
  }, [
    confirm,
    dirtyPathsRef,
    resetTabsRef,
    setDirtyPaths,
    setPendingPackageOverview,
    setZip,
    toast,
    toolCore,
  ]);

  const handleAssetsDropFiles = useCallback(
    async files => {
      const fileList = Array.from(files);
      if (fileList.length === 0) return;
      const [first] = fileList;
      const isPackage = /\.(zip|pxz|pxa|pxpack)$/i.test(first.name);
      if (isPackage && fileList.length === 1) {
        await handleLoadPackageFile(first);
        return;
      }
      if (!zip) {
        toast?.('Load a package first, then drop files to add them.');
        return;
      }
      try {
        for (const f of fileList) {
          await zip.root.addFile(f);
        }
        setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
        toast?.(`Added ${fileList.length} file(s)`);
      } catch (err) {
        toast?.(`Failed to add files: ${err.message}`);
      }
    },
    [zip, setZip, handleLoadPackageFile, toast]
  );

  const handleCreateFileFromDialog = useCallback(
    async (name, content, extraFiles = [], manifestPatch = null) => {
      if (!zip) return;
      const clean = name.trim().replace(/^\/+/, '');
      try {
        if (findEntryByPath(clean)) {
          toast?.(`A file named "${clean}" already exists.`);
          return;
        }
        const { finalContent, finalExtras } = await resolveNewZoneDefaults({
          zip,
          cleanPath: clean,
          content,
          extraFiles,
          currManifest: manifestDataRef.current || manifestData || {},
          findEntryByPath,
          getData,
        });

        await writeFile(clean, finalContent);
        for (const extra of finalExtras) {
          if (extra?.path) {
            await writeFile(extra.path, extra.content ?? '');
          }
        }
        const currManifestForPatch = manifestDataRef.current || manifestData;
        if (typeof manifestPatch === 'function' && currManifestForPatch) {
          const patch = manifestPatch(currManifestForPatch);
          if (patch && typeof patch === 'object') {
            const nextManifest = { ...currManifestForPatch, ...patch };
            await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
            manifestDataRef.current = nextManifest;
            setManifestData(nextManifest);
          }
        }
        refreshPackageView();
        toast?.(`Created ${clean}`);
        const entry = findEntryByPath(clean);
        if (entry) openFileRef?.current?.(entry);
      } catch (err) {
        toast?.(`Failed to create file: ${err.message}`);
      }
    },
    [
      zip,
      findEntryByPath,
      writeFile,
      getData,
      manifestData,
      manifestDataRef,
      setManifestData,
      refreshPackageView,
      openFileRef,
      toast,
    ]
  );

  const handleImportFilesToFolder = useCallback(
    async (files, folder = '') => {
      if (!zip || !files?.length) return;
      const prefix = folder ? `${folder.replace(/\/+$/, '')}/` : '';
      const list = Array.from(files);
      const has3DModel = list.some(f => /\.(glb|gltf|obj|mtl)$/i.test(f.name));
      try {
        for (const f of list) {
          const isModelTex =
            prefix === 'models/' && has3DModel && /\.(png|jpe?g|webp)$/i.test(f.name);
          const targetPath = isModelTex ? `models/Textures/${f.name}` : `${prefix}${f.name}`;
          await writeFile(targetPath, f);
        }
        refreshPackageView();
        toast?.(`Imported ${list.length} asset(s) into ${prefix || 'package root'}`);
      } catch (err) {
        toast?.(`Failed to import assets: ${err.message}`);
      }
    },
    [zip, writeFile, refreshPackageView, toast]
  );

  const handleLoadTemplate = useCallback(
    async template => {
      if (!template) return;
      if (dirtyPathsRef.current.length > 0 && confirm) {
        const ok = await confirm(
          `You have ${dirtyPathsRef.current.length} unsaved file(s). Load "${template.name}" and discard unsaved changes?`
        );
        if (!ok) return;
      }
      try {
        const resolvedTemplate =
          template?.files || !template?.id ? template : await loadTemplateById(template.id);
        const files = resolvedTemplate?.files || null;
        if (!files || Object.keys(files).length === 0) {
          throw new Error(`Template "${template.name || template.id}" has no project files.`);
        }
        const fs = zipService.createZipFileSystem();
        const ensureDir = (root, segments) => {
          let node = root;
          for (const seg of segments) {
            if (!seg) continue;
            let child = node.children?.find(c => c.directory && c.name === seg);
            if (!child) child = node.addDirectory(seg);
            node = child;
          }
          return node;
        };
        for (const [rawPath, content] of Object.entries(files)) {
          const parts = rawPath.split('/').filter(Boolean);
          const fileName = parts.pop();
          if (!fileName) continue;
          const parent = ensureDir(fs.root, parts);
          if (
            typeof content === 'string' &&
            content.startsWith('data:') &&
            content.includes(';base64,')
          ) {
            parent.addData64URI(fileName, content);
          } else {
            const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
            parent.addText(fileName, text);
          }
        }
        resetTabsRef?.current?.();
        toolCore.store?.reset?.();
        setDirtyPaths([]);
        sessionRef.current.zip = fs;
        let nextManifest = null;
        if (files['manifest.json'] && typeof files['manifest.json'] === 'object') {
          nextManifest = files['manifest.json'];
        } else if (typeof files['manifest.json'] === 'string') {
          try {
            nextManifest = JSON.parse(files['manifest.json']);
          } catch {
            nextManifest = null;
          }
        }
        if (nextManifest) {
          manifestDataRef.current = nextManifest;
          setManifestData(nextManifest);
        }
        const firstMap =
          Object.keys(files).find(p => p.startsWith('maps/') && p.endsWith('/map.json')) ||
          Object.keys(files).find(p => p.includes('map') && p.endsWith('.json')) ||
          null;
        setZip(fs);
        setPendingTemplateOpen({ fs, mapPath: firstMap });
        toast?.(`Loaded template: ${template.name || resolvedTemplate.name || template.id}`);
      } catch (err) {
        const msg = `Failed to load template: ${err?.message || err}`;
        if (typeof toast?.error === 'function') toast.error(msg);
        else toast?.(msg);
      }
    },
    [
      confirm,
      dirtyPathsRef,
      manifestDataRef,
      resetTabsRef,
      sessionRef,
      setDirtyPaths,
      setManifestData,
      setPendingTemplateOpen,
      setZip,
      toast,
      toolCore,
    ]
  );

  const [templates, setTemplates] = useState([]);
  useEffect(() => {
    let alive = true;
    loadTemplatesIndex()
      .then(data => {
        if (alive && Array.isArray(data?.templates)) setTemplates(data.templates);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleCreateBlankProject = useCallback(async () => {
    let starter = null;
    try {
      starter = await loadTemplateById('blank');
    } catch {
      starter = null;
    }
    const blankProject = buildBlankProjectFromStarter(starter) || buildFallbackBlankProject();
    return await handleLoadTemplate(blankProject);
  }, [handleLoadTemplate]);

  const handleImportBakedSprite = useCallback(
    opts =>
      importBakedSpriteIntoPackage({
        ...opts,
        zip,
        writeFile,
        manifestData,
        setManifestData,
        refreshPackageView,
        buildAssetList,
        toast,
        findEntryByPath,
        openFileRef,
      }),
    [
      zip,
      writeFile,
      manifestData,
      setManifestData,
      refreshPackageView,
      buildAssetList,
      toast,
      findEntryByPath,
      openFileRef,
    ]
  );

  const handleImportBakedLayerSet = useCallback(
    opts =>
      importBakedLayerSetIntoPackage({
        ...opts,
        zip,
        writeFile,
        manifestData,
        setManifestData,
        refreshPackageView,
        buildAssetList,
        toast,
      }),
    [zip, writeFile, manifestData, setManifestData, refreshPackageView, buildAssetList, toast]
  );

  return {
    handleLoadPackageFile,
    handleOpenFolderProject,
    folderProjectSupported: isFolderProjectSupported(),
    handleAssetsDropFiles,
    handleSaveManifest,
    handleSaveMode,
    handleDeleteMode,
    handleSaveShader,
    handleDeleteShader,
    readMapSkybox,
    handleApplySkybox,
    handleApplyShaderToMap,
    handleCreateFileFromDialog,
    handleImportFilesToFolder,
    handleLoadTemplate,
    handleCreateBlankProject,
    templates,
    handleImportBakedSprite,
    handleImportBakedLayerSet,
  };
}
