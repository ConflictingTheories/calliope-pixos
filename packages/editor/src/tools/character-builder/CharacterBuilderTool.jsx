import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Plus, Save, Sliders, Trash2, UserCog } from 'lucide-react';
import {
  CharacterSheet,
  resolveCharacterSchema,
} from 'pixospritz-core/engine/core/character/index.js';
import { Button } from '@pixospritz/ui';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';
import { useToast } from '../../shared/components/Toast.jsx';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { exportCharacterPxaArchive, loadCharacterProjectData } from './characterProjectLoader.js';
import { getRoleMeta, inferCharacterRole, normalizePlayerConfig } from './characterModel.js';
import {
  buildPreviewDrawList,
  renderCharacterPreviewToCanvas,
  resolveBaseSpriteEntry,
  resolvePreviewSpriteFrame,
} from './characterPreviewRenderer.js';
import { CharacterPreviewStage } from './CharacterPreviewStage.jsx';
import { CharacterRolePanel } from './CharacterRolePanel.jsx';
import { CharacterSchemaEditor } from './CharacterSchemaEditor.jsx';
import { CharacterAppearanceTab } from './CharacterAppearanceTab.jsx';
import { CharacterCastTab } from './CharacterCastTab.jsx';
import { CharacterEquipmentTab } from './CharacterEquipmentTab.jsx';
import { CharacterStatusTab } from './CharacterStatusTab.jsx';
import './CharacterBuilderTool.css';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';

import {
  RANDOM_PALETTE,
  createDefaultCharacter,
  readZipImage,
  readZipJson,
} from './characterZipUtils.js';

const EMPTY_FILES = [];

/**
 * @param {{ documentPath?: string, filePath?: string, initialContent?: string, zip?: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function CharacterBuilderTool({
  documentPath = 'characters/hero.json',
  filePath = '',
  initialContent = '',
  zip = null,
  packageFiles = EMPTY_FILES,
  writeFile = null,
  deleteFile = null,
  onSave = null,
  onRefresh = null,
  onOpenAsset = null,
  onOpenTool = null,
  onSelectCharacter = null,
  onOpenAvatarHub = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const { confirm, ConfirmDialog } = useConfirm();
  const isStandaloneSchema = Boolean(
    (filePath || documentPath || '').endsWith('character-schema.json')
  );
  const [viewMode, setViewMode] = useState(isStandaloneSchema ? 'schema' : 'character');
  const [activeTab, setActiveTab] = useState('role'); // 'role' | 'appearance' | 'equipment' | 'status'
  const [schema, setSchema] = useState(() => resolveCharacterSchema('classic-rpg'));
  const [manifestDoc, setManifestDoc] = useState(null);
  const [statusesFromDb, setStatusesFromDb] = useState(false);
  const [itemsCatalog, setItemsCatalog] = useState([]);
  const [skillsCatalog, setSkillsCatalog] = useState([]);
  const [availableClasses, setAvailableClasses] = useState([]);
  const [packageImagePaths, setPackageImagePaths] = useState([]);
  const [packageAudioPaths, setPackageAudioPaths] = useState([]);
  const [rosterEntries, setRosterEntries] = useState([]);
  const [linkedMaps, setLinkedMaps] = useState([]);
  const [inGameMapSpritePath, setInGameMapSpritePath] = useState('');
  const charHistory = useUndoHistory(
    createDefaultCharacter(resolveCharacterSchema('classic-rpg')),
    { debounceMs: 250 }
  );
  const charData = charHistory.current;
  const resetCharHistory = charHistory.reset;
  const commitCharHistory = charHistory.commit;
  const charDataRef = useRef(charData);
  charDataRef.current = charData;
  const setCharData = useCallback(
    next => {
      resetCharHistory(typeof next === 'function' ? next(charDataRef.current) : next);
    },
    [resetCharHistory]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: charData?.name ? `Character: ${charData.name}` : 'Character Designer',
    canUndo: charHistory.canUndo,
    canRedo: charHistory.canRedo,
    undoLabel: charHistory.canUndo ? 'Character edit' : null,
    redoLabel: charHistory.canRedo ? 'Character edit' : null,
    undo: () => {
      if (charHistory.undo()) setDirty(true);
    },
    redo: () => {
      if (charHistory.redo()) setDirty(true);
    },
  });
  const [spriteDefs, setSpriteDefs] = useState({});
  const [dirty, setDirty] = useState(false);
  const [schemaDirty, setSchemaDirty] = useState(false);
  const [renamingId, setRenamingId] = useState(false);
  const [renameIdDraft, setRenameIdDraft] = useState('');

  // Preview state
  const [previewDir, setPreviewDir] = useState('S');
  const [previewAnim, setPreviewAnim] = useState('idle');
  const [previewFrame, setPreviewFrame] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [showChecker, setShowChecker] = useState(false);
  const previewCanvasRef = useRef(null);
  const imageCacheRef = useRef(new Map());

  useEffect(() => {
    imageCacheRef.current = new Map();
  }, [zip]);

  const mutateSchema = useCallback(updater => {
    setSchema(prev => (typeof updater === 'function' ? updater(prev) : updater));
    setSchemaDirty(true);
  }, []);

  // Load project manifest, schema, items, statuses, skills, sprites, roster, and initial character
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await loadCharacterProjectData({
        zip,
        packageFiles,
        initialContent,
        filePath,
        documentPath,
      });
      if (cancelled) return;
      setManifestDoc(result.loadedManifest);
      setSchema(result.loadedSchema);
      setStatusesFromDb(result.hasDbStatuses);
      setItemsCatalog(result.normalizedItems);
      setSkillsCatalog(result.normalizedSkills);
      setAvailableClasses(result.normalizedClasses);
      setPackageImagePaths(result.packageImagePaths);
      setPackageAudioPaths(result.packageAudioPaths);
      setRosterEntries(result.roster);
      setLinkedMaps(result.foundMaps);
      setInGameMapSpritePath(result.detectedMapSprite);
      setSpriteDefs(result.defs);
      setSchemaDirty(false);
      setViewMode(result.viewMode);
      if (result.initialCharData) setCharData(result.initialCharData);
      setDirty(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, packageFiles, initialContent, filePath, documentPath, setCharData]);

  const playerConfig = useMemo(
    () => normalizePlayerConfig(manifestDoc, rosterEntries),
    [manifestDoc, rosterEntries]
  );

  const effectiveRole = useMemo(
    () => inferCharacterRole(charData, playerConfig),
    [charData, playerConfig]
  );
  const roleMeta = useMemo(() => getRoleMeta(effectiveRole), [effectiveRole]);

  const itemMap = useMemo(() => {
    const m = new Map();
    for (const item of itemsCatalog) {
      if (item && item.id) m.set(item.id, item);
    }
    return m;
  }, [itemsCatalog]);

  const sheet = useMemo(
    () => new CharacterSheet(charData, schema, itemMap),
    [charData, schema, itemMap]
  );

  const derivedStats = useMemo(() => sheet.getDerivedStats(), [sheet]);
  const resolvedVisual = useMemo(() => sheet.resolveSpriteLayers(), [sheet]);

  const baseSpriteEntry = useMemo(
    () => resolveBaseSpriteEntry(charData.sprite, spriteDefs),
    [charData.sprite, spriteDefs]
  );
  const baseSpriteDef = baseSpriteEntry?.def || null;

  const availableSpriteChoices = useMemo(
    () => Object.entries(spriteDefs).map(([path, def]) => ({ path, def })),
    [spriteDefs]
  );

  const availableAnimKeys = useMemo(() => {
    const keys = Object.keys(baseSpriteDef?.animations || {});
    return keys.length > 0 ? keys : ['idle', 'walk', 'attack'];
  }, [baseSpriteDef]);

  useEffect(() => {
    if (!availableAnimKeys.includes(previewAnim)) {
      setPreviewAnim(availableAnimKeys[0] || 'idle');
      setPreviewFrame(0);
    }
  }, [availableAnimKeys, previewAnim]);

  const customizationMode =
    charData.customization?.mode ||
    ((charData.appearance?.layers || []).length > 0 ? 'modular' : 'fixed');

  const mutateChar = useCallback(
    updater => {
      commitCharHistory(
        prev => (typeof updater === 'function' ? updater(prev) : { ...prev, ...updater }),
        { debounced: true }
      );
      setDirty(true);
    },
    [commitCharHistory]
  );

  const handleSyncInGameSprite = useCallback(
    targetSpritePath => {
      mutateChar(prev => ({
        ...prev,
        sprite: targetSpritePath,
        customization: {
          ...(prev.customization || {}),
          mode: 'fixed',
        },
      }));
      toast.success(`Synced character sprite to ${targetSpritePath}`);
    },
    [mutateChar, toast]
  );

  const handleSavePlayerConfig = useCallback(
    async nextPlayerBlock => {
      if (!zip || typeof writeFile !== 'function') {
        toast.warning('Open a package first to update manifest.json player settings.');
        return;
      }
      const baseManifest = manifestDoc || (await readZipJson(zip, 'manifest.json')) || {};
      const cleanedPlayer = {
        mode: nextPlayerBlock.mode || 'single',
        defaultCharacterId: nextPlayerBlock.defaultCharacterId || '',
        startingParty: Array.isArray(nextPlayerBlock.startingParty)
          ? nextPlayerBlock.startingParty.filter(Boolean)
          : [],
        maxPartySize: Math.max(1, Math.min(12, Number(nextPlayerBlock.maxPartySize) || 4)),
        allowLeaderSwap: nextPlayerBlock.allowLeaderSwap !== false,
        showFollowersOnMap: Boolean(nextPlayerBlock.showFollowersOnMap),
        byocTarget: nextPlayerBlock.byocTarget || 'default_avatar',
      };
      const updatedManifest = { ...baseManifest, player: cleanedPlayer };
      try {
        await writeFile('manifest.json', JSON.stringify(updatedManifest, null, 2) + '\n');
        setManifestDoc(updatedManifest);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('px:manifest-updated', { detail: { manifest: updatedManifest } })
          );
        }
        await onRefresh?.();
        toast.success('Updated Player & Party settings in manifest.json');
      } catch (err) {
        toast.error(`Failed to update manifest.json: ${err?.message || err}`);
      }
    },
    [zip, writeFile, manifestDoc, onRefresh, toast]
  );

  const handleQuickPlayerAction = useCallback(
    action => {
      const currentParty = [...(playerConfig.startingParty || [])];
      if (action.setDefaultAvatar) {
        const id = action.setDefaultAvatar;
        const nextParty = currentParty.includes(id) ? currentParty : [id, ...currentParty];
        handleSavePlayerConfig({
          ...playerConfig,
          defaultCharacterId: id,
          startingParty: nextParty,
        });
      } else if (action.addToParty) {
        const id = action.addToParty;
        if (!currentParty.includes(id)) {
          handleSavePlayerConfig({
            ...playerConfig,
            startingParty: [...currentParty, id],
            mode:
              currentParty.length + 1 > 1 && playerConfig.mode === 'single'
                ? 'party'
                : playerConfig.mode,
          });
        }
      } else if (action.removeFromParty) {
        handleSavePlayerConfig({
          ...playerConfig,
          startingParty: currentParty.filter(item => item !== action.removeFromParty),
        });
      }
    },
    [playerConfig, handleSavePlayerConfig]
  );

  useEffect(() => {
    if (!previewPlaying || viewMode !== 'character') return undefined;
    const animDef = baseSpriteDef?.animations?.[previewAnim];
    const frameTime = Number(animDef?.frameTime);
    const fps = frameTime > 0 ? 1000 / frameTime : Number(animDef?.speed) || 4;
    const interval = Math.max(60, Math.round(1000 / fps));
    const timer = setInterval(() => {
      setPreviewFrame(f => (f + 1) % 64);
    }, interval);
    return () => clearInterval(timer);
  }, [previewPlaying, previewAnim, baseSpriteDef, viewMode]);

  useEffect(() => {
    if (viewMode !== 'character') return undefined;
    let cancelled = false;
    (async () => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;

      const drawEntries = buildPreviewDrawList({
        charData,
        baseSpriteDef,
        spriteDefs,
        resolvedVisual,
        customizationMode,
        dir: previewDir,
      });

      const loadedLayers = [];
      for (const entry of drawEntries) {
        const img = await readZipImage(zip, entry.src, imageCacheRef.current);
        if (!img) continue;
        const def = entry.spriteDef || baseSpriteDef;
        const slice = resolvePreviewSpriteFrame(def, previewDir, previewAnim, previewFrame, {
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
        });
        loadedLayers.push({
          image: img,
          tint: entry.tint || '#ffffff',
          opacity: entry.opacity ?? 1,
          blend: entry.blend || 'normal',
          sx: slice.sx,
          sy: slice.sy,
          sw: slice.sw,
          sh: slice.sh,
          mirrorX: slice.mirrorX,
        });
      }

      let emissiveLayer = null;
      if (baseSpriteDef?.emissiveMapSrc && loadedLayers.length > 0) {
        const emImg = await readZipImage(zip, baseSpriteDef.emissiveMapSrc, imageCacheRef.current);
        if (emImg) {
          const emSlice = resolvePreviewSpriteFrame(
            baseSpriteDef,
            previewDir,
            previewAnim,
            previewFrame,
            {
              width: emImg.naturalWidth || emImg.width,
              height: emImg.naturalHeight || emImg.height,
            }
          );
          emissiveLayer = {
            image: emImg,
            sx: emSlice.sx,
            sy: emSlice.sy,
            sw: emSlice.sw,
            sh: emSlice.sh,
            mirrorX: emSlice.mirrorX,
            opacity: Math.min(1, Number(baseSpriteDef.emissiveStrength ?? 0.85)),
          };
        }
      }

      if (cancelled) return;
      renderCharacterPreviewToCanvas(canvas, {
        loadedLayers,
        emissiveLayer,
        baseSpriteDef,
        statusTint: resolvedVisual.tint,
        zoom: previewZoom,
        showShadow: true,
        stageWidth: 300,
        stageHeight: 260,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [
    zip,
    viewMode,
    baseSpriteDef,
    spriteDefs,
    resolvedVisual,
    customizationMode,
    charData,
    previewDir,
    previewAnim,
    previewFrame,
    previewZoom,
  ]);

  const setAppearanceLayer = useCallback(
    (slotId, patch) => {
      mutateChar(prev => {
        const layers = [...(prev.appearance?.layers || [])];
        const idx = layers.findIndex(l => l.slot === slotId);
        const existing = idx >= 0 ? layers[idx] : { slot: slotId, visible: true, tint: '#ffffff' };
        const updated = { ...existing, ...patch, slot: slotId };
        if (idx >= 0) layers[idx] = updated;
        else layers.push(updated);
        return {
          ...prev,
          appearance: { ...(prev.appearance || {}), layers },
        };
      });
    },
    [mutateChar]
  );

  const removeAppearanceLayer = useCallback(
    slotId => {
      mutateChar(prev => ({
        ...prev,
        appearance: {
          ...(prev.appearance || {}),
          layers: (prev.appearance?.layers || []).filter(l => l.slot !== slotId),
        },
      }));
    },
    [mutateChar]
  );

  const handleEquipSlot = useCallback(
    (slotId, itemId) => {
      mutateChar(prev => ({
        ...prev,
        equipment: { ...(prev.equipment || {}), [slotId]: itemId || null },
      }));
    },
    [mutateChar]
  );

  const handleToggleSandboxStatus = useCallback(
    statusDef => {
      mutateChar(prev => {
        const existing = (prev.statuses || []).some(
          s => (typeof s === 'string' ? s : s.id) === statusDef.id
        );
        const nextStatuses = existing
          ? (prev.statuses || []).filter(s => (typeof s === 'string' ? s : s.id) !== statusDef.id)
          : [...(prev.statuses || []), { ...statusDef, remaining: statusDef.defaultDuration ?? 3 }];
        return { ...prev, statuses: nextStatuses };
      });
    },
    [mutateChar]
  );

  const handleSimulateTickTurn = useCallback(() => {
    const temp = new CharacterSheet(charData, schema, itemMap);
    const { expired, ticks } = temp.tickTurn();
    charHistory.commit(temp.serialize(), { debounced: false });
    setDirty(true);
    if (ticks.length > 0 || expired.length > 0) {
      toast.info(`Ticked turn: ${ticks.length} effect tick(s), ${expired.length} expired`);
    } else {
      toast.info('Ticked turn (no timed effects active)');
    }
  }, [charData, schema, itemMap, charHistory, toast]);

  const handleRandomizeLook = useCallback(() => {
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    mutateChar(prev => {
      const nextLayers = (schema.layerSlots || [])
        .map(slotDef => {
          const candidates = availableSpriteChoices.filter(
            ({ path, def }) =>
              def.layerSlot === slotDef.id || path.includes(`/overlays/${slotDef.id}/`)
          );
          if (candidates.length === 0) {
            const existing = (prev.appearance?.layers || []).find(l => l.slot === slotDef.id);
            return existing ? { ...existing, tint: pick(RANDOM_PALETTE) } : null;
          }
          const chosen = pick(candidates);
          return {
            slot: slotDef.id,
            src: chosen.def.src,
            spriteConfig: chosen.path,
            tint: slotDef.tintable ? pick(RANDOM_PALETTE) : '#ffffff',
            visible: true,
          };
        })
        .filter(Boolean);
      return {
        ...prev,
        appearance: {
          ...(prev.appearance || {}),
          skinTint: pick(RANDOM_PALETTE.slice(0, 4)),
          hairTint: pick(RANDOM_PALETTE),
          layers: nextLayers,
        },
      };
    });
  }, [schema.layerSlots, availableSpriteChoices, mutateChar]);

  const handleExportFlattened = useCallback(async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob(blob => {
      if (!blob) return;
      downloadBlob(blob, `${charData.id || 'character'}_preview.png`);
    }, 'image/png');
  }, [charData.id]);

  const handleExportPxa = useCallback(
    async ({ openInHub = false } = {}) => {
      try {
        const { pxaBytes, fileName } = await exportCharacterPxaArchive({
          zip,
          customizationMode,
          resolvedVisual,
          baseSpriteDef,
          charData,
          skillsCatalog,
          previewCanvas: previewCanvasRef.current,
        });
        if (openInHub && typeof onOpenAvatarHub === 'function') {
          onOpenAvatarHub(pxaBytes, fileName);
          toast.success(`Opened ${fileName} in Avatar & BYOC Hub`);
          return;
        }
        const blob = new Blob([pxaBytes], { type: 'application/zip' });
        downloadBlob(blob, fileName);
        toast.success(`Exported ${fileName}`);
      } catch (err) {
        toast.error(`Failed to export .pxa avatar: ${err?.message || err}`);
      }
    },
    [
      zip,
      customizationMode,
      resolvedVisual,
      baseSpriteDef,
      charData,
      skillsCatalog,
      onOpenAvatarHub,
      toast,
    ]
  );

  const handleNewCharacter = useCallback(async () => {
    const existingIds = new Set(rosterEntries.map(r => r.id));
    let n = rosterEntries.length + 1;
    let id = `char_${n}`;
    while (existingIds.has(id)) id = `char_${++n}`;
    const defaultRole = rosterEntries.length === 0 ? 'protagonist' : 'npc';
    const fresh = createDefaultCharacter(schema, id, `Character ${n}`, defaultRole);
    if (availableSpriteChoices[0]?.path) fresh.sprite = availableSpriteChoices[0].path;
    const targetPath = `characters/${id}.json`;
    if (typeof writeFile === 'function') {
      await writeFile(targetPath, JSON.stringify(fresh, null, 2) + '\n');
      await onRefresh?.();
      if (typeof onSelectCharacter === 'function') onSelectCharacter(targetPath);
      else onOpenAsset?.(targetPath);
      toast.success(`Created ${targetPath}`);
    } else {
      setCharData(fresh);
      setViewMode('character');
      setDirty(true);
    }
  }, [
    rosterEntries,
    schema,
    availableSpriteChoices,
    writeFile,
    onRefresh,
    onSelectCharacter,
    onOpenAsset,
    setCharData,
    toast,
  ]);

  const handleDuplicateCharacter = useCallback(async () => {
    const existingIds = new Set(rosterEntries.map(r => r.id));
    const base = `${charData.id || 'hero'}_copy`;
    let id = base;
    let n = 2;
    while (existingIds.has(id)) id = `${base}_${n++}`;
    const clone = {
      ...structuredClone(charData),
      id,
      name: `${charData.name || 'Character'} (Copy)`,
    };
    const targetPath = `characters/${id}.json`;
    if (typeof writeFile === 'function') {
      await writeFile(targetPath, JSON.stringify(clone, null, 2) + '\n');
      await onRefresh?.();
      if (typeof onSelectCharacter === 'function') onSelectCharacter(targetPath);
      else onOpenAsset?.(targetPath);
      toast.success(`Duplicated to ${targetPath}`);
    } else {
      setCharData(clone);
      setDirty(true);
    }
  }, [
    rosterEntries,
    charData,
    writeFile,
    onRefresh,
    onSelectCharacter,
    onOpenAsset,
    setCharData,
    toast,
  ]);

  const handleCommitRenameId = useCallback(async () => {
    const cleanId = renameIdDraft.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    setRenamingId(false);
    if (!cleanId || cleanId === charData.id) return;
    if (rosterEntries.some(r => r.id === cleanId)) {
      toast.warning(`Character ID "${cleanId}" already exists.`);
      return;
    }
    const oldPath =
      filePath && filePath.startsWith('characters/') && filePath.endsWith('.json')
        ? filePath
        : charData.id
          ? `characters/${charData.id}.json`
          : null;
    const updated = { ...charData, id: cleanId };
    setCharData(updated);
    const targetPath = `characters/${cleanId}.json`;
    if (typeof writeFile === 'function') {
      await writeFile(targetPath, JSON.stringify(updated, null, 2) + '\n');
      if (oldPath && oldPath !== targetPath && typeof deleteFile === 'function') {
        await deleteFile(oldPath);
      }
      await onRefresh?.();
      if (typeof onSelectCharacter === 'function') onSelectCharacter(targetPath);
      else onOpenAsset?.(targetPath);
      setDirty(false);
      toast.success(`Renamed character to ${targetPath}`);
    } else {
      setDirty(true);
    }
  }, [
    renameIdDraft,
    charData,
    filePath,
    rosterEntries,
    writeFile,
    deleteFile,
    onRefresh,
    onSelectCharacter,
    onOpenAsset,
    setCharData,
    toast,
  ]);

  const activeTabDocPath = documentPath || filePath || 'character-builder';
  useEffect(() => {
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', {
        detail: { path: activeTabDocPath, dirty: dirty || schemaDirty },
      })
    );
  }, [activeTabDocPath, dirty, schemaDirty]);

  const handleSaveCharacter = useCallback(async () => {
    if (!zip) {
      toast.warning('Open a package first to save character definitions.');
      return;
    }
    const cleanId = (charData.id || 'hero_custom').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    const isFileMode =
      filePath &&
      filePath.startsWith('characters/') &&
      filePath.endsWith('.json') &&
      filePath === `characters/${cleanId}.json`;
    const targetPath = isFileMode ? filePath : `characters/${cleanId}.json`;
    if (!isFileMode && targetPath !== filePath && rosterEntries.some(r => r.path === targetPath)) {
      toast.warning(
        `Character "${cleanId}" already exists at ${targetPath}. Rename first to avoid overwriting.`
      );
      return;
    }
    const payload = JSON.stringify({ ...charData, id: cleanId }, null, 2) + '\n';

    try {
      if (typeof onSave === 'function' && isFileMode) {
        await onSave(payload);
      } else if (typeof writeFile === 'function') {
        await writeFile(targetPath, payload);
        await onRefresh?.();
        toast.success(`Saved ${targetPath}`);
      } else {
        toast.warning('Open a package first to save character definitions.');
        return;
      }
      setDirty(false);
    } catch (err) {
      toast.error(`Failed to save character: ${err?.message || err}`);
    }
  }, [zip, charData, filePath, rosterEntries, onSave, writeFile, onRefresh, toast]);

  const handleSaveSchemaOnly = useCallback(async () => {
    if (!zip) {
      toast.warning('Open a package first to save character schema.');
      return;
    }
    const schemaToPersist = { ...schema };
    if (statusesFromDb) delete schemaToPersist.statuses;
    const payload = JSON.stringify(schemaToPersist, null, 2) + '\n';
    try {
      if (typeof onSave === 'function' && filePath?.endsWith('character-schema.json')) {
        await onSave(payload);
      } else if (typeof writeFile === 'function') {
        await writeFile('data/character-schema.json', payload);
        await onRefresh?.();
        toast.success('Saved data/character-schema.json');
      } else {
        toast.warning('Open a package first to save character schema.');
        return;
      }
      setSchemaDirty(false);
    } catch (err) {
      toast.error(`Failed to save schema: ${err?.message || err}`);
    }
  }, [zip, schema, statusesFromDb, onSave, filePath, writeFile, onRefresh, toast]);

  useShellSave(activeTabDocPath, () => {
    const tasks = [];
    if (schemaDirty) tasks.push(Promise.resolve(handleSaveSchemaOnly()));
    if (dirty) tasks.push(Promise.resolve(handleSaveCharacter()));
    return tasks.length ? Promise.all(tasks) : undefined;
  });

  const currentRosterPath =
    rosterEntries.find(r => r.path === (filePath || documentPath) || r.id === charData.id)?.path ||
    '';

  return (
    <div className="char-builder">
      {/* Compact Single-Row Top Bar */}
      <header className="char-builder__bar">
        <div className="char-builder__bar-left">
          <UserCog size={15} className="char-builder__icon" aria-hidden="true" />
          {viewMode === 'schema' ? (
            <h2 className="char-builder__heading">Schema &amp; Party Rules</h2>
          ) : rosterEntries.length > 0 ? (
            <select
              className="ps-input char-builder__switcher"
              aria-label="Switch character"
              value={currentRosterPath}
              onChange={e => {
                const targetPath = e.target.value;
                if (!targetPath) return;
                setViewMode('character');
                if (typeof onSelectCharacter === 'function') onSelectCharacter(targetPath);
                else onOpenAsset?.(targetPath);
              }}
            >
              {rosterEntries.map(entry => (
                <option key={entry.path} value={entry.path}>
                  {entry.name} (Lv.{entry.level})
                </option>
              ))}
            </select>
          ) : (
            <h2 className="char-builder__heading">
              {charData.name || charData.id || 'Character Designer'}
            </h2>
          )}
          <Button size="small" variant="ghost" onClick={handleNewCharacter} title="New character">
            <Plus size={13} />
          </Button>
          {viewMode === 'character' && (
            <>
              <Button
                size="small"
                variant="ghost"
                onClick={handleDuplicateCharacter}
                title="Duplicate character"
              >
                <Copy size={13} />
              </Button>
              {typeof deleteFile === 'function' &&
                (filePath || documentPath)?.startsWith('characters/') && (
                  <Button
                    size="small"
                    variant="ghost"
                    aria-label="Delete character"
                    title="Delete character"
                    onClick={async () => {
                      const targetPath = filePath || documentPath;
                      const label = charData.name || charData.id || targetPath;
                      const ok = await confirm(`Delete character "${label}" (${targetPath})?`);
                      if (!ok) return;
                      try {
                        await deleteFile(targetPath);
                        await onRefresh?.();
                        setDirty(false);
                        toast.success(`Deleted ${targetPath}`);
                        const nextEntry = rosterEntries.find(r => r.path !== targetPath);
                        if (nextEntry) {
                          if (typeof onSelectCharacter === 'function')
                            onSelectCharacter(nextEntry.path);
                          else onOpenAsset?.(nextEntry.path);
                        }
                      } catch (err) {
                        toast.error(`Failed to delete character: ${err?.message || err}`);
                      }
                    }}
                  >
                    <Trash2 size={13} />
                  </Button>
                )}
            </>
          )}
        </div>

        <div className="char-builder__bar-right">
          <Button
            size="small"
            variant={viewMode === 'schema' ? 'primary' : 'ghost'}
            onClick={() => setViewMode(m => (m === 'schema' ? 'character' : 'schema'))}
          >
            <Sliders size={13} /> Schema &amp; Party{schemaDirty ? '*' : ''}
          </Button>
          {viewMode === 'character' && (
            <Button
              size="small"
              variant={dirty ? 'primary' : 'secondary'}
              onClick={handleSaveCharacter}
            >
              <Save size={13} /> {dirty ? 'Save*' : 'Save'}
            </Button>
          )}
        </div>
      </header>

      {/* Spacious 2-Column Studio Body (or single column in Schema mode) */}
      <div
        className={`char-builder__body${viewMode === 'schema' ? ' char-builder__body--schema' : ''}`}
      >
        {viewMode === 'character' && (
          <CharacterPreviewStage
            canvasRef={previewCanvasRef}
            charData={charData}
            roleMeta={roleMeta}
            baseSpriteDef={baseSpriteDef}
            derivedStats={derivedStats}
            customizationMode={customizationMode}
            previewDir={previewDir}
            setPreviewDir={setPreviewDir}
            previewAnim={previewAnim}
            setPreviewAnim={setPreviewAnim}
            availableAnimKeys={availableAnimKeys}
            previewPlaying={previewPlaying}
            setPreviewPlaying={setPreviewPlaying}
            previewZoom={previewZoom}
            setPreviewZoom={setPreviewZoom}
            showChecker={showChecker}
            setShowChecker={setShowChecker}
            inGameMapSpritePath={inGameMapSpritePath}
            onSyncInGameSprite={handleSyncInGameSprite}
            onRandomizeLook={handleRandomizeLook}
            onExportFlattened={handleExportFlattened}
            onExportPxa={handleExportPxa}
            onOpenAvatarHub={onOpenAvatarHub}
          />
        )}

        <main className="char-builder__workspace">
          {viewMode === 'schema' ? (
            <CharacterSchemaEditor
              schema={schema}
              schemaDirty={schemaDirty}
              onMutateSchema={mutateSchema}
              onSaveSchema={handleSaveSchemaOnly}
              playerConfig={playerConfig}
              rosterEntries={rosterEntries}
              onSavePlayerConfig={handleSavePlayerConfig}
              onOpenAsset={onOpenAsset}
              onOpenByocSettings={onOpenTool ? () => onOpenTool('project-settings') : null}
              onBackToCharacter={() => setViewMode('character')}
              standaloneSchemaFile={isStandaloneSchema}
            />
          ) : (
            <>
              <nav className="char-tabs" role="tablist" aria-label="Character Editor Tabs">
                {[
                  { id: 'role', label: 'Overview' },
                  { id: 'appearance', label: 'Visuals' },
                  { id: 'cast', label: 'Cast & Voice' },
                  { id: 'equipment', label: 'Gear' },
                  { id: 'status', label: 'Stats & Skills' },
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    className={`char-tabs__btn${activeTab === t.id ? ' is-active' : ''}`}
                    onClick={() => setActiveTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </nav>

              <div className="char-builder__scroll">
                {activeTab === 'role' && (
                  <CharacterRolePanel
                    charData={charData}
                    playerConfig={playerConfig}
                    linkedMaps={linkedMaps}
                    availableClasses={availableClasses}
                    renamingId={renamingId}
                    setRenamingId={setRenamingId}
                    renameIdDraft={renameIdDraft}
                    setRenameIdDraft={setRenameIdDraft}
                    handleCommitRenameId={handleCommitRenameId}
                    onMutateChar={mutateChar}
                    onUpdatePlayerConfig={handleQuickPlayerAction}
                    onOpenProjectRules={() => setViewMode('schema')}
                    onOpenByocSettings={onOpenTool ? () => onOpenTool('project-settings') : null}
                    onOpenAsset={onOpenAsset}
                    toast={toast}
                  />
                )}

                {activeTab === 'appearance' && (
                  <CharacterAppearanceTab
                    charData={charData}
                    schema={schema}
                    customizationMode={customizationMode}
                    availableSpriteChoices={availableSpriteChoices}
                    baseSpriteDef={baseSpriteDef}
                    spriteDefs={spriteDefs}
                    previewDir={previewDir}
                    mutateChar={mutateChar}
                    setAppearanceLayer={setAppearanceLayer}
                    removeAppearanceLayer={removeAppearanceLayer}
                    onOpenAsset={onOpenAsset}
                    onOpenTool={onOpenTool}
                  />
                )}

                {activeTab === 'cast' && (
                  <CharacterCastTab
                    charData={charData}
                    packageImagePaths={packageImagePaths}
                    packageAudioPaths={packageAudioPaths}
                    mutateChar={mutateChar}
                    toast={toast}
                  />
                )}

                {activeTab === 'equipment' && (
                  <CharacterEquipmentTab
                    charData={charData}
                    schema={schema}
                    itemsCatalog={itemsCatalog}
                    handleEquipSlot={handleEquipSlot}
                    mutateChar={mutateChar}
                    setViewMode={setViewMode}
                    onOpenAsset={onOpenAsset}
                  />
                )}

                {activeTab === 'status' && (
                  <CharacterStatusTab
                    charData={charData}
                    schema={schema}
                    derivedStats={derivedStats}
                    sheet={sheet}
                    skillsCatalog={skillsCatalog}
                    handleToggleSandboxStatus={handleToggleSandboxStatus}
                    handleSimulateTickTurn={handleSimulateTickTurn}
                    mutateChar={mutateChar}
                    setViewMode={setViewMode}
                    onOpenAsset={onOpenAsset}
                  />
                )}
              </div>
            </>
          )}
        </main>
      </div>
      <ConfirmDialog />
    </div>
  );
}
