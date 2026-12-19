import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Copy,
  Crown,
  Download,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  UserCheck,
  UserCog,
} from 'lucide-react';
import { resolveLayerZOrder } from 'pixospritz-specs';
import {
  CharacterSheet,
  resolveCharacterSchema,
} from 'pixospritz-core/engine/core/character/index.js';
import { compositeLayersToCanvas } from 'pixospritz-core/engine/core/scene/SpriteLayerStack.js';
import { Button, ShellInspectorPortal } from '@pixospritz/ui';
import { useToast } from '../../shared/components/Toast.jsx';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { readZipEntryData } from '../../shell/zipEntryData.js';
import { buildAvatarDocumentFromSheet, exportAvatarArchive } from './exportAvatarBundle.js';
import { getRoleMeta, inferCharacterRole, normalizePlayerConfig } from './characterModel.js';
import { CastRosterSidebar } from './CastRosterSidebar.jsx';
import { CharacterRolePanel } from './CharacterRolePanel.jsx';
import { CharacterSchemaEditor } from './CharacterSchemaEditor.jsx';
import { CharacterAppearanceTab } from './CharacterAppearanceTab.jsx';
import { CharacterEquipmentTab } from './CharacterEquipmentTab.jsx';
import { CharacterStatusTab } from './CharacterStatusTab.jsx';
import './CharacterBuilderTool.css';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';

import {
  DIRECTIONS,
  RANDOM_PALETTE,
  collectZipPaths,
  createDefaultCharacter,
  findEntryInZip,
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
  const [rosterEntries, setRosterEntries] = useState([]);
  const [linkedMaps, setLinkedMaps] = useState([]);
  const charHistory = useUndoHistory(
    createDefaultCharacter(resolveCharacterSchema('classic-rpg')),
    { debounceMs: 250 }
  );
  const charData = charHistory.current;
  const setCharData = useCallback(
    next => {
      charHistory.reset(typeof next === 'function' ? next(charHistory.current) : next);
    },
    [charHistory]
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
  const [previewZoom, setPreviewZoom] = useState(2);
  const previewCanvasRef = useRef(null);
  const imageCacheRef = useRef(new Map());

  const mutateSchema = useCallback(updater => {
    setSchema(prev => (typeof updater === 'function' ? updater(prev) : updater));
    setSchemaDirty(true);
  }, []);

  // Load project manifest, schema, items, statuses, skills, sprites, roster, and initial character
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loadedManifest = await readZipJson(zip, 'manifest.json');

      let loadedSchema = resolveCharacterSchema('classic-rpg');
      const schemaFromZip = await readZipJson(zip, 'data/character-schema.json');
      if (schemaFromZip) loadedSchema = resolveCharacterSchema(schemaFromZip);

      const itemsJson = await readZipJson(zip, 'data/items.json');
      const normalizedItems = Array.isArray(itemsJson) ? itemsJson : [];

      const statusesJson = await readZipJson(zip, 'data/statuses.json');
      const hasDbStatuses = Array.isArray(statusesJson);
      if (hasDbStatuses && statusesJson.length > 0) {
        loadedSchema = resolveCharacterSchema({ ...loadedSchema, statuses: statusesJson });
      }

      const skillsJson = await readZipJson(zip, 'data/skills.json');
      const normalizedSkills = Array.isArray(skillsJson) ? skillsJson : [];

      const allPackagePaths =
        Array.isArray(packageFiles) && packageFiles.length > 0
          ? packageFiles
          : collectZipPaths(zip);
      const spritePaths = allPackagePaths.filter(
        p => p.startsWith('sprites/') && p.endsWith('.json')
      );
      const defs = {};
      for (const sp of spritePaths) {
        const parsed = await readZipJson(zip, sp);
        if (parsed) defs[sp] = parsed;
      }

      const charList = allPackagePaths.filter(p => /^characters\/[^/]+\.json$/i.test(p)).sort();
      const roster = [];
      for (const cf of charList) {
        const cJson = await readZipJson(zip, cf);
        roster.push({
          path: cf,
          id: cJson?.id || cf.replace(/^characters\//, '').replace(/\.json$/i, ''),
          name: cJson?.name || cf.replace(/^characters\//, '').replace(/\.json$/i, ''),
          classId: cJson?.classId || '',
          level: cJson?.level ?? 1,
          role: cJson?.role || null,
          playability: cJson?.playability || null,
          tags: Array.isArray(cJson?.tags) ? cJson.tags : [],
          skillCount: Array.isArray(cJson?.skills) ? cJson.skills.length : 0,
        });
      }

      const effectivePath = filePath || documentPath || '';
      let parsedChar = null;
      if (initialContent && typeof initialContent === 'string' && initialContent.trim()) {
        try {
          parsedChar = JSON.parse(initialContent);
        } catch {
          parsedChar = null;
        }
      } else if (zip && effectivePath.endsWith('.json')) {
        parsedChar = await readZipJson(zip, effectivePath);
      }

      const targetId =
        parsedChar?.id ||
        effectivePath
          .split('/')
          .pop()
          ?.replace(/\.json$/i, '') ||
        '';
      const targetSprite = parsedChar?.sprite || '';
      const targetSpriteStem = targetSprite.replace(/^sprites\//, '').replace(/\.json$/i, '');
      const mapPaths = allPackagePaths.filter(p => /^maps\/[^/]+\/map\.json$/i.test(p));
      const foundMaps = [];
      for (const mp of mapPaths) {
        const mJson = await readZipJson(zip, mp);
        const spritesArr = Array.isArray(mJson?.sprites) ? mJson.sprites : [];
        const matched = spritesArr.some(s => {
          const st = String(s?.type || '');
          const sid = String(s?.id || '');
          const cid = String(s?.characterId || '');
          return (
            (targetId &&
              (cid === targetId ||
                sid === targetId ||
                st === targetId ||
                st.endsWith(`/${targetId}`))) ||
            (targetSpriteStem && (st === targetSpriteStem || st === targetSprite))
          );
        });
        if (matched) foundMaps.push({ id: mp.split('/')[1] || mp, path: mp });
      }

      if (cancelled) return;
      setManifestDoc(loadedManifest);
      setSchema(loadedSchema);
      setStatusesFromDb(hasDbStatuses);
      setItemsCatalog(normalizedItems);
      setSkillsCatalog(normalizedSkills);
      setRosterEntries(roster);
      setLinkedMaps(foundMaps);
      setSpriteDefs(defs);
      setSchemaDirty(false);

      if (effectivePath.endsWith('character-schema.json')) {
        setViewMode('schema');
        if (parsedChar && typeof parsedChar === 'object') {
          setSchema(resolveCharacterSchema(parsedChar));
        }
        setDirty(false);
        return;
      }

      setViewMode('character');
      if (parsedChar && typeof parsedChar === 'object') {
        setCharData({
          ...createDefaultCharacter(loadedSchema),
          ...parsedChar,
          appearance: {
            ...createDefaultCharacter(loadedSchema).appearance,
            ...(parsedChar.appearance || {}),
          },
        });
        setDirty(false);
        return;
      }

      const firstBaseSprite =
        spritePaths.find(p => !p.includes('/overlays/')) || spritePaths[0] || '';
      const fresh = createDefaultCharacter(
        loadedSchema,
        'hero_custom',
        'New Character',
        'protagonist'
      );
      if (firstBaseSprite) fresh.sprite = firstBaseSprite;
      setCharData(fresh);
      setDirty(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [zip, packageFiles, initialContent, filePath, documentPath]);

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

  const baseSpriteDef = useMemo(() => {
    if (!charData.sprite) return null;
    if (spriteDefs[charData.sprite]) return spriteDefs[charData.sprite];
    const byId = Object.entries(spriteDefs).find(([p]) => p === `sprites/${charData.sprite}.json`);
    return byId ? byId[1] : null;
  }, [charData.sprite, spriteDefs]);

  const availableSpriteChoices = useMemo(
    () => Object.entries(spriteDefs).map(([path, def]) => ({ path, def })),
    [spriteDefs]
  );

  const availableAnimKeys = useMemo(() => {
    const keys = Object.keys(baseSpriteDef?.animations || {});
    return keys.length > 0 ? keys : ['idle', 'walk', 'attack'];
  }, [baseSpriteDef]);

  const mutateChar = useCallback(
    updater => {
      charHistory.commit(
        prev => (typeof updater === 'function' ? updater(prev) : { ...prev, ...updater }),
        { debounced: true }
      );
      setDirty(true);
    },
    [charHistory]
  );

  // Persist manifest.player updates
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

  // Animation loop
  useEffect(() => {
    if (!previewPlaying) return undefined;
    const animDef = baseSpriteDef?.animations?.[previewAnim];
    const frameTime = Number(animDef?.frameTime);
    const fps = frameTime > 0 ? 1000 / frameTime : animDef?.speed || 6;
    const interval = Math.max(60, Math.round(1000 / fps));
    const timer = setInterval(() => {
      setPreviewFrame(f => (f + 1) % 16);
    }, interval);
    return () => clearInterval(timer);
  }, [previewPlaying, previewAnim, baseSpriteDef]);

  // Draw composite paper-doll preview frame onto previewCanvasRef
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const cellW = baseSpriteDef?.tileSize?.[0] || 96;
      const cellH = baseSpriteDef?.tileSize?.[1] || 128;

      const drawEntries = [];
      const hasExplicitBody = resolvedVisual.layers.some(l => l.slot === 'body');

      if (!hasExplicitBody && baseSpriteDef?.src) {
        drawEntries.push({
          slot: 'body',
          src: baseSpriteDef.src,
          spriteDef: baseSpriteDef,
          tint: charData.appearance?.skinTint || '#ffffff',
          z: resolveLayerZOrder('body', previewDir, 0),
        });
      }

      for (const layer of resolvedVisual.layers) {
        if (layer.visible === false) continue;
        const matchedDef = layer.spriteConfig ? spriteDefs[layer.spriteConfig] : null;
        const resolvedDef =
          matchedDef || Object.values(spriteDefs).find(d => d.src === layer.src) || baseSpriteDef;
        if (!layer.src) continue;
        drawEntries.push({
          ...layer,
          spriteDef: resolvedDef,
          z: resolveLayerZOrder(layer, previewDir, layer.zIndex),
        });
      }

      drawEntries.sort((a, b) => a.z - b.z);

      const loadedLayers = [];
      for (const entry of drawEntries) {
        const img = await readZipImage(zip, entry.src, imageCacheRef.current);
        if (!img) continue;
        const def = entry.spriteDef || baseSpriteDef;
        const dirMap = def?.frames || def?.directions || {};
        const dirFrames = dirMap[previewDir] || dirMap.S || Object.values(dirMap)[0] || [[0, 0]];
        const rawAnimFrames = def?.animations?.[previewAnim]?.frames;
        const animFrames = Array.isArray(rawAnimFrames)
          ? rawAnimFrames
          : rawAnimFrames && typeof rawAnimFrames === 'object'
            ? rawAnimFrames[previewDir] ||
              rawAnimFrames.S ||
              Object.values(rawAnimFrames)[0] ||
              null
            : null;
        const frameIdx =
          Array.isArray(animFrames) && animFrames.length > 0
            ? animFrames[previewFrame % animFrames.length]
            : previewFrame % Math.max(1, dirFrames.length);
        const coord = Array.isArray(frameIdx)
          ? frameIdx
          : dirFrames[frameIdx % Math.max(1, dirFrames.length)] || [0, 0];
        const tw = def?.tileSize?.[0] || cellW;
        const th = def?.tileSize?.[1] || cellH;

        loadedLayers.push({
          image: img,
          tint: entry.tint || '#ffffff',
          opacity: entry.opacity ?? 1,
          blend: entry.blend || 'normal',
          sx: coord[0] || 0,
          sy: coord[1] || 0,
          sw: tw,
          sh: th,
        });
      }

      if (cancelled) return;
      canvas.width = cellW;
      canvas.height = cellH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, cellW, cellH);

      if (loadedLayers.length > 0) {
        const composed = compositeLayersToCanvas(loadedLayers, cellW, cellH);
        ctx.drawImage(composed, 0, 0);
        if (resolvedVisual.tint) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = resolvedVisual.tint;
          ctx.globalAlpha = 0.28;
          ctx.fillRect(0, 0, cellW, cellH);
          ctx.restore();
        }
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(16, 16, cellW - 32, cellH - 32);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '11px monospace';
        ctx.fillText('No sprite PNG', 18, cellH / 2);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    zip,
    baseSpriteDef,
    spriteDefs,
    resolvedVisual,
    charData.appearance?.skinTint,
    previewDir,
    previewAnim,
    previewFrame,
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
    setCharData(temp.serialize());
    setDirty(true);
    if (ticks.length > 0 || expired.length > 0) {
      toast.info(`Ticked turn: ${ticks.length} effect tick(s), ${expired.length} expired`);
    } else {
      toast.info('Ticked turn (no timed effects active)');
    }
  }, [charData, schema, itemMap, toast]);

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
        const assetMap = new Map();
        const readBytes = async relPath => {
          if (!zip || !relPath) return null;
          const clean = String(relPath).replace(/^\/+/, '');
          const candidates = [
            clean,
            clean.startsWith('textures/') ? clean.replace(/^textures\//, '') : `textures/${clean}`,
          ];
          for (const cand of candidates) {
            const entry = findEntryInZip(zip, cand);
            if (!entry) continue;
            if (typeof entry.async === 'function') return entry.async('uint8array');
            const data = await readZipEntryData(entry, false);
            if (data instanceof Uint8Array) return data;
            if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
          }
          return null;
        };

        const exportLayers = [];
        const hasBody = (resolvedVisual.layers || []).some(l => l.slot === 'body');
        if (!hasBody && baseSpriteDef?.src) {
          const bytes = await readBytes(baseSpriteDef.src);
          if (bytes) {
            const rel = 'layers/body.png';
            assetMap.set(rel, bytes);
            exportLayers.push({
              slot: 'body',
              src: rel,
              tint: charData.appearance?.skinTint || '#ffffff',
              visible: true,
            });
          }
        }
        for (const layer of resolvedVisual.layers || []) {
          if (!layer?.src || layer.visible === false) continue;
          const bytes = await readBytes(layer.src);
          if (!bytes) continue;
          const rel = `layers/${layer.slot}.png`;
          assetMap.set(rel, bytes);
          exportLayers.push({
            slot: layer.slot,
            src: rel,
            tint: layer.tint || '#ffffff',
            visible: true,
          });
        }
        if (exportLayers.length === 0 && previewCanvasRef.current) {
          const blob = await new Promise(res => previewCanvasRef.current.toBlob(res, 'image/png'));
          if (blob) {
            assetMap.set('layers/body.png', new Uint8Array(await blob.arrayBuffer()));
            exportLayers.push({ slot: 'body', src: 'layers/body.png', visible: true });
          }
        }

        const rigProfile = baseSpriteDef?.rigProfile || {
          id: 'hd2d_96x128_8dir',
          cellSize: baseSpriteDef?.tileSize || [96, 128],
        };
        const avatarDoc = buildAvatarDocumentFromSheet(
          {
            ...charData,
            rigProfile,
            appearance: {
              ...(charData.appearance || {}),
              layers: exportLayers,
            },
          },
          {
            skills: (charData.skills || []).map(id => {
              const sk = skillsCatalog.find(s => s.id === id);
              return { id, name: sk?.name || id, shareable: true };
            }),
          }
        );

        const pxaBytes = await exportAvatarArchive(avatarDoc, assetMap);
        const fileName = `${avatarDoc.id}.pxa`;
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
    [zip, resolvedVisual, baseSpriteDef, charData, skillsCatalog, onOpenAvatarHub, toast]
  );

  // Explicit character lifecycle actions (New / Duplicate / Rename ID)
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
  }, [rosterEntries, charData, writeFile, onRefresh, onSelectCharacter, onOpenAsset, toast]);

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
  }, [zip, charData, filePath, onSave, writeFile, onRefresh, toast]);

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

  const isDefaultAvatar = Boolean(
    playerConfig.defaultCharacterId && charData.id === playerConfig.defaultCharacterId
  );
  const customizationMode =
    charData.customization?.mode ||
    ((charData.appearance?.layers || []).length > 0 ? 'modular' : 'fixed');

  return (
    <div className="char-builder">
      <header className="char-builder__header">
        <div className="char-builder__title">
          <UserCog size={18} aria-hidden="true" />
          <div>
            <div className="char-builder__title-row">
              <h2>
                {viewMode === 'schema'
                  ? 'Project Character Schema & Party Rules'
                  : charData.name || charData.id || 'Character Designer'}
              </h2>
              {viewMode === 'character' && (
                <>
                  <span className={`char-badge char-badge--${roleMeta.group}`}>
                    {roleMeta.label}
                  </span>
                  {isDefaultAvatar && (
                    <span className="char-badge char-badge--leader">
                      <Crown size={10} /> Default Avatar
                    </span>
                  )}
                  {playerConfig.byocEnabled && isDefaultAvatar && (
                    <span className="char-badge char-badge--byoc">BYOC .pxa Target</span>
                  )}
                </>
              )}
            </div>
            <p>
              {viewMode === 'schema'
                ? 'Project-wide stats, equipment slots, party mode, and BYOC avatar binding.'
                : `characters/${charData.id || 'hero'}.json · Lv.${charData.level}`}
            </p>
          </div>
        </div>

        {viewMode === 'character' && (
          <div className="char-builder__tabs" role="tablist" aria-label="Character Editor Tabs">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'role'}
              className={`char-builder__tab${activeTab === 'role' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('role')}
            >
              <UserCheck size={13} /> Role &amp; Avatar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'appearance'}
              className={`char-builder__tab${activeTab === 'appearance' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('appearance')}
            >
              <Layers size={13} /> Appearance &amp; Rig
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'equipment'}
              className={`char-builder__tab${activeTab === 'equipment' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('equipment')}
            >
              <Shield size={13} /> Gear &amp; Inventory
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'status'}
              className={`char-builder__tab${activeTab === 'status' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('status')}
            >
              <Sparkles size={13} /> Stats &amp; Statuses
            </button>
          </div>
        )}

        <div className="char-builder__save-bar">
          <Button
            size="small"
            variant={viewMode === 'schema' ? 'primary' : 'ghost'}
            onClick={() => setViewMode(m => (m === 'schema' ? 'character' : 'schema'))}
            title="Edit project-wide character schema and player/party rules"
          >
            <Sliders size={13} /> Schema &amp; Party{schemaDirty ? '*' : ''}
          </Button>
          <Button
            size="small"
            variant="secondary"
            onClick={handleNewCharacter}
            title="New character file"
          >
            <Plus size={13} /> New
          </Button>
          {viewMode === 'character' && (
            <>
              <Button
                size="small"
                variant="secondary"
                onClick={handleDuplicateCharacter}
                title="Duplicate character"
              >
                <Copy size={13} /> Duplicate
              </Button>
              <Button
                size="small"
                variant={dirty ? 'primary' : 'secondary'}
                onClick={handleSaveCharacter}
              >
                <Save size={13} /> {dirty ? 'Save Character*' : 'Save Character'}
              </Button>
            </>
          )}
        </div>
      </header>

      <div className="char-builder__body">
        {/* Left Preview Stage + Grouped Cast Roster */}
        <ShellInspectorPortal title="Character Preview">
          <aside className="char-builder__preview-pane">
            <div className="char-builder__stage px-checkerboard">
              <canvas
                ref={previewCanvasRef}
                style={{
                  width: (baseSpriteDef?.tileSize?.[0] || 96) * previewZoom,
                  height: (baseSpriteDef?.tileSize?.[1] || 128) * previewZoom,
                  imageRendering: 'pixelated',
                }}
                aria-label="Layered character preview"
              />
            </div>

            <div className="char-builder__preview-controls">
              <div className="char-builder__row">
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => setPreviewPlaying(p => !p)}
                  title={previewPlaying ? 'Pause animation' : 'Play animation'}
                >
                  {previewPlaying ? <Pause size={12} /> : <Play size={12} />}
                </Button>
                <select
                  className="ps-input"
                  aria-label="Preview animation"
                  value={previewAnim}
                  onChange={e => setPreviewAnim(e.target.value)}
                >
                  {availableAnimKeys.map(a => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <select
                  className="ps-input"
                  aria-label="Preview direction"
                  value={previewDir}
                  onChange={e => setPreviewDir(e.target.value)}
                >
                  {DIRECTIONS.map(d => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  className="ps-input"
                  aria-label="Preview zoom"
                  value={previewZoom}
                  onChange={e => setPreviewZoom(Number(e.target.value))}
                >
                  <option value={1}>1×</option>
                  <option value={2}>2×</option>
                  <option value={3}>3×</option>
                </select>
              </div>
              <div className="char-builder__row char-builder__row--wrap">
                {customizationMode !== 'fixed' && (
                  <Button size="small" variant="secondary" onClick={handleRandomizeLook}>
                    <RefreshCw size={12} /> Randomize
                  </Button>
                )}
                <Button size="small" variant="ghost" onClick={handleExportFlattened}>
                  <Download size={12} /> PNG
                </Button>
                <Button size="small" variant="primary" onClick={() => handleExportPxa()}>
                  <Download size={12} /> Export .pxa
                </Button>
                {onOpenAvatarHub && (
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => handleExportPxa({ openInHub: true })}
                    title="Test this character in the Avatar & BYOC Hub"
                  >
                    BYOC Hub
                  </Button>
                )}
              </div>
            </div>

            <div className="char-builder__stats-summary">
              <h4>
                {charData.name} · Lv.{charData.level}
              </h4>
              <div className="char-builder__stat-grid">
                {Object.entries(derivedStats).map(([k, v]) => (
                  <div key={k} className="char-builder__stat-chip">
                    <span>{k.toUpperCase()}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
            </div>

            <CastRosterSidebar
              rosterEntries={rosterEntries}
              playerConfig={playerConfig}
              currentPath={filePath || documentPath}
              currentCharId={charData.id}
              onSelectEntry={targetPath => {
                setViewMode('character');
                if (typeof onSelectCharacter === 'function') onSelectCharacter(targetPath);
                else onOpenAsset?.(targetPath);
              }}
              onOpenProjectRules={() => setViewMode('schema')}
              onOpenByocSettings={onOpenTool ? () => onOpenTool('project-settings') : null}
            />
          </aside>
        </ShellInspectorPortal>

        {/* Right Editor Pane */}
        <main className="char-builder__editor-pane">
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
              {activeTab === 'role' && (
                <CharacterRolePanel
                  charData={charData}
                  playerConfig={playerConfig}
                  linkedMaps={linkedMaps}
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
                  renamingId={renamingId}
                  setRenamingId={setRenamingId}
                  renameIdDraft={renameIdDraft}
                  setRenameIdDraft={setRenameIdDraft}
                  handleCommitRenameId={handleCommitRenameId}
                  mutateChar={mutateChar}
                  setAppearanceLayer={setAppearanceLayer}
                  removeAppearanceLayer={removeAppearanceLayer}
                  onOpenAsset={onOpenAsset}
                  onOpenTool={onOpenTool}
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
            </>
          )}
        </main>
      </div>
    </div>
  );
}

CharacterBuilderTool.propTypes = {
  documentPath: PropTypes.string,
  filePath: PropTypes.string,
  initialContent: PropTypes.string,
  zip: PropTypes.object,
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  writeFile: PropTypes.func,
  deleteFile: PropTypes.func,
  onSave: PropTypes.func,
  onRefresh: PropTypes.func,
  onOpenAsset: PropTypes.func,
  onOpenTool: PropTypes.func,
  onSelectCharacter: PropTypes.func,
  onOpenAvatarHub: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
