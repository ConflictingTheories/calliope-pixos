/*
 * ---------------------------------------------------------------
 *                     PixoSpritz – Editor App
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * Main application container for the PixoSpritz editor.  It
 * orchestrates the zip manager sidebar and renders the various
 * preview/editing panes depending on the file type selected by
 * the user.  New viewers and editors are registered below to
 * support audio, 3D models, maps, tilesets and cutscenes in
 * addition to text and image files.
 */

import React, { useState, useEffect, useCallback, useRef, useMemo, Suspense } from 'react';

// (P3-12) Tool panels load lazily via the tool registry — the shell
// bundle no longer parses all 12 panels at boot.
import { getTool, resolveToolForFile } from './shell/toolRegistry.js';
import { RAIL_TOOLS } from './shell/IconRail.jsx';
import {
  TOOLS_WITH_OWN_INSPECTOR,
  getPerspectiveForTool,
  getDefaultToolForPerspective,
} from './shell/perspectives.js';
// (P2-09) Single keyboard dispatcher + command registry.
import { keymap } from './shell/commands/keymap.js';
import { commands } from './shell/commands/commands.js';
import CommandPalette from './shell/commands/CommandPalette.jsx';
// (UX Phase 2) Shortcut reference dialog (finding A3.1) — generated
// from the command registry so it never goes stale.
import ShortcutHelp from './shell/commands/ShortcutHelp.jsx';
// (P2-07) Save status bus: domain save paths report here, never alert().
import { useSaveStatus, reportSaveOk, reportSaveError } from './shell/saveStatus.js';
// (P3-14) Blob URLs for binary previews — no base64 data URIs.
import { createPreviewUrl, revokePreviewUrl } from './shared/blobUrls.js';
import { useProjectArchitecture } from './shell/useProjectArchitecture.js';
import ProjectSettings from './components/ProjectSettings.jsx';
import SkyboxEditor from './components/SkyboxEditor.jsx';
import PortalEditor from './components/PortalEditor.jsx';
import BehaviorEditor from './components/BehaviorEditor.jsx';
import LightEditor from './components/LightEditor.jsx';
import SceneTest from './components/SceneTest.jsx';
import MenuEditor from './components/MenuEditor.jsx';
import TriggerReferenceDrawer from './components/TriggerReferenceDrawer.jsx';
import AssetImportDialog from './components/AssetImportDialog.jsx';
import PackExportDialog from './components/PackExportDialog.jsx';
import { loadPack, loadPackFromUrl } from './core/packs/packLoader.js';
import AvatarArchiveViewer from './character-builder/AvatarArchiveViewer.jsx';
import GlobalSearchModal from './shell/GlobalSearchModal.jsx';
import CreatorAccountGate, {
  readCreatorSession,
  isDemoQueryMode,
} from './components/CreatorAccountGate.jsx';

const AudioPreview = getTool('audio-preview').component;
const ModelPreview = getTool('model-preview').component;
const SpriteBaker = getTool('sprite-baker').component;
const UnifiedMapEditor = getTool('map-editor').component;
const CutsceneTool = getTool('cutscene-tool').component;
const GeometryEditor3D = getTool('geometry-editor').component;
const AIGenerator = getTool('ai-generator')?.component || null;
const MenuEditorTool = getTool('menu-editor').component;
const HudEditorTool = getTool('hud-editor').component;
const RPGDatabaseEditor = getTool('rpg-database-editor').component;
const CharacterBuilder = getTool('character-builder').component;
const VFXSkillEditor = getTool('vfx-skill-editor').component;
const ProjectOverview = getTool('world-overview').component;
const TilesetEditor = getTool('tileset-editor').component;
const ModeEditor = getTool('mode-editor').component;
const ShaderEditor = getTool('shader-editor').component;
const NetworkEditor = getTool('network-editor').component;
const UpdateTracker = getTool('update-tracker').component;
const ImagePreviewTool = React.lazy(() => import('./image-preview/ImagePreviewTool.jsx'));
const SpriteEditorTool = React.lazy(() => import('./sprite-editor/SpriteEditorTool.jsx'));
const TileEditorTool = React.lazy(() => import('./tile-editor/TileEditorTool.jsx'));
const ScriptEditorTool = React.lazy(() => import('./script-editor/ScriptEditorTool.jsx'));

const DEFAULT_PROJECT_MANIFEST = {
  title: 'Untitled Game',
  version: '1.0.0',
  initialZones: ['battle'],
  maps: ['battle'],
  modes: ['battle'],
};

const getZipEntries = zipFs => {
  if (!zipFs) return [];
  if (typeof zipFs.entries === 'function') return Array.from(zipFs.entries());
  if (Array.isArray(zipFs.entries)) {
    return zipFs.entries.filter(e => e && e !== zipFs.root);
  }
  const list = [];
  const walk = (node, prefix = '') => {
    if (!node?.children) return;
    for (const child of node.children) {
      const fullPath = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.name && !child.name.startsWith('._') && !fullPath.includes('__MACOSX')) {
        if (!child.fullName && !child.directory) child.fullName = fullPath;
        list.push(child);
      }
      if (child.directory) walk(child, fullPath);
    }
  };
  walk(zipFs.root || zipFs);
  return list;
};

const stripMapSidecars = mapObj => {
  if (!mapObj || typeof mapObj !== 'object') return {};
  const rest = { ...mapObj };
  delete rest.cells;
  delete rest.heights;
  delete rest.attributes;
  return rest;
};
import { loadTilesetWithExtends } from './shared/extends-utils.js';
import { resolveAssetPath } from './map-editor/model/mapDocument.js';
import { validateManifest } from 'pixospritz-specs/validator';
import { validateSemantics } from 'pixospritz-specs/semantic';
import FirstTimeWizard from './onboarding/FirstTimeWizard.jsx';
import FirstCartridgeQuest from './onboarding/FirstCartridgeQuest.jsx';
import HelpHub from './onboarding/HelpHub.jsx';
import { advanceQuest, emptyQuest, loadQuest, QUEST_KEY, saveQuest } from './onboarding/quest.js';
import './onboarding/FirstTimeWizard.css';
import { debug } from './shared/debug-logger.js';
import { useConsole } from './script-editor/ConsolePanel.jsx';
import { addLogListener, removeLogListener } from 'pixospritz-core/engine/utils/debug-logger.js';
// (UX Phase 1) Multi-document tabs + toast feedback.
import { useToast } from './shared/components/Toast.jsx';
import { Button as UIButton, Modal } from '@pixospritz/ui';
import { buildAssetCatalog, SIDECARS } from './shell/useAssetCatalog.js';
import { readZipEntryData } from './shell/zipEntryData.js';
import { useZipLoader } from './shell/useZipLoader.js';
import { usePackageLoadOrientation } from './shell/usePackageLoadOrientation.js';
import { useConfirm } from './shared/hooks/useConfirm.jsx';
import EditorShell from './shell/EditorShell.jsx';
import { NewFileDialog } from './zip-manager/NewFileDialog.jsx';
import { NewNpcIntentDialog } from './intents/NewNpcIntentDialog.jsx';
import { NewRoomIntentDialog } from './intents/NewRoomIntentDialog.jsx';
import { NewPortalIntentDialog } from './intents/NewPortalIntentDialog.jsx';
import { NewQuestIntentDialog } from './intents/NewQuestIntentDialog.jsx';
import { appendPlacedSpriteToMap, applyManifestPatch } from './intents/newNpcIntent.js';
import { applyRoomManifestPatch, mergeQuestIntoDatabase } from './intents/worldIntents.js';
import { createIntentTransactionManager } from './intents/intentTransaction.js';
import { ExportDialog } from './zip-manager/ExportDialog.jsx';
import templatesData from './data/templates.json';
import { zipService } from './core/project/zipFsAdapter.js';
import './shell/EditorShell.css';
// (UX Phase 2) Per-tool crash containment — a tool crash shows a
// crash card instead of white-screening the app (finding A1.2).
import ErrorBoundary from './shared/components/ErrorBoundary.jsx';
import './shell/tabs.css';
import emberfallHavenPackageUrl from '../../demos/emberfall-haven/emberfall-haven.pxz?url';
import skywardCitadelPackageUrl from '../../demos/skyward-citadel/skyward-citadel.pxz?url';
import verdantSanctumPackageUrl from '../../demos/verdant-sanctum/verdant-sanctum.pxz?url';
import aetherChroniclesPackageUrl from '../../demos/aether-chronicles/aether-chronicles.pxz?url';

/**
 * Primary React component that drives the editor UI.
 * Maintains package state, renders the appropriate editor pane, and exposes
 * helpers for asset validation, file management, and content previews.
 * @returns {React.ReactElement}
 */
const App = () => {
  const toast = useToast();
  const { confirm, ConfirmDialog } = useConfirm();
  const { loadZipFile } = useZipLoader();
  const zipFileInputRef = useRef(null);
  const assetFileInputRef = useRef(null);
  const sessionRef = useRef({});
  const inFlightWritesRef = useRef(new Set());

  // The index.html sets <html app-loading> to hide the UI until boot.
  // The legacy ZipManager used to clear it; now the shell owns it.
  useEffect(() => {
    document.documentElement.removeAttribute('app-loading');
  }, []);
  // (UX Phase 1) Multi-document tabs
  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const tabsRef = useRef([]);
  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  // Dirty paths from the project store (plus direct-tool dirty tabs) -> dirty-dot indicators.
  const [storeDirtyPaths, setStoreDirtyPaths] = useState([]);
  const [directDirtyPaths, setDirectDirtyPaths] = useState([]);
  const dirtyPaths = useMemo(
    () => Array.from(new Set([...storeDirtyPaths, ...directDirtyPaths])),
    [storeDirtyPaths, directDirtyPaths]
  );
  // Mirror for the closeTab / beforeunload callbacks (avoids stale state).
  const dirtyPathsRef = useRef([]);
  useEffect(() => {
    dirtyPathsRef.current = dirtyPaths;
  }, [dirtyPaths]);
  // Direct (non-ProjectStore) tools report dirty state via 'px:tool-dirty'.
  useEffect(() => {
    const onToolDirty = e => {
      const { path, dirty } = e?.detail || {};
      if (!path) return;
      setDirectDirtyPaths(prev => {
        const has = prev.includes(path);
        if (dirty && !has) return [...prev, path];
        if (!dirty && has) return prev.filter(p => p !== path);
        return prev;
      });
    };
    document.addEventListener('px:tool-dirty', onToolDirty);
    return () => document.removeEventListener('px:tool-dirty', onToolDirty);
  }, []);
  // Guard against accidental tab/window close when unsaved changes exist.
  useEffect(() => {
    const handleBeforeUnload = e => {
      if (dirtyPathsRef.current.length > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);
  // Per-tab blob URLs for binary previews (revoked on tab close).
  const previewUrlsRef = useRef(new Map());
  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls.values()) revokePreviewUrl(url);
      urls.clear();
    };
  }, []);

  const openTab = useCallback((id, label, element, kind = 'document') => {
    setTabs(prev => {
      const idx = prev.findIndex(t => t.id === id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], label, element: element || updated[idx].element, kind };
        return updated;
      }
      return [...prev, { id, label, element, kind }];
    });
    setActiveTabId(id);
  }, []);

  const doCloseTab = useCallback(id => {
    setTabs(prev => {
      const remaining = prev.filter(t => t.id !== id);
      setActiveTabId(curr => {
        if (curr === id) {
          return remaining.length > 0 ? remaining[remaining.length - 1].id : null;
        }
        return curr;
      });
      return remaining;
    });
    setDirectDirtyPaths(prev => prev.filter(p => p !== id));
    const url = previewUrlsRef.current.get(id);
    if (url) {
      revokePreviewUrl(url);
      previewUrlsRef.current.delete(id);
    }
  }, []);

  // Pending close confirmation (dirty tab forgiveness)
  const [pendingCloseTab, setPendingCloseTab] = useState(null);

  const closeTab = useCallback(
    id => {
      const isDirty = dirtyPathsRef.current.includes(id);
      if (isDirty) {
        setPendingCloseTab(id);
        return;
      }
      doCloseTab(id);
    },
    [doCloseTab]
  );

  const cycleTab = useCallback(direction => {
    setTabs(currentTabs => {
      if (currentTabs.length <= 1) return currentTabs;
      setActiveTabId(currentActive => {
        const idx = currentTabs.findIndex(t => t.id === currentActive);
        if (idx === -1) return currentTabs[0].id;
        const nextIdx = (idx + direction + currentTabs.length) % currentTabs.length;
        return currentTabs[nextIdx].id;
      });
      return currentTabs;
    });
  }, []);
  // Keep track of the loaded package filesystem
  const [zip, setZip] = useState(null);
  const refreshPackageView = useCallback(() => {
    if (zip) setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
  }, [zip]);
  const [manifestData, setManifestData] = useState(null);
  const manifestDataRef = useRef(manifestData);
  manifestDataRef.current = manifestData;
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('px:manifest-updated', { detail: { manifest: manifestData } })
    );
  }, [manifestData]);
  const refreshPackageViewRef = useRef(refreshPackageView);
  refreshPackageViewRef.current = refreshPackageView;
  const buildAssetListRef = useRef(null);
  const writeFileRef = useRef(null);
  const handleSaveManifestRef = useRef(null);
  const [pendingPackageOverview, setPendingPackageOverview] = useState(false);

  // Keep the assets drawer useful without covering the canvas: dock it by
  // default when a package opens on a wide screen, and hide it on the
  // welcome screen or on narrow viewports where it becomes an overlay.
  useEffect(() => {
    const wide = typeof window === 'undefined' || window.innerWidth > 900;
    setAssetsOpen(Boolean(zip) && wide);
  }, [zip]);
  // Keep a list of image assets (name and data URI) for use in the tileset editor
  const [assets, setAssets] = useState([]);
  // The currently opened map's content + path, shared reactively with
  // project tools (portals, lights, menu, behavior, scene test).
  const [activeMapData, setActiveMapData] = useState(null);
  const [activeMapPath, setActiveMapPath] = useState(null);
  const activeMapPathRef = useRef(activeMapPath);
  activeMapPathRef.current = activeMapPath;

  // Godot-style layout: active tool in rail, Studio Perspective, assets panel visibility.
  const [activeTool, setActiveTool] = useState('map-editor');
  const [perspective, setPerspective] = useState(() => getPerspectiveForTool('map-editor'));
  useEffect(() => {
    setPerspective(getPerspectiveForTool(activeTool));
  }, [activeTool]);
  // Start with the asset drawer closed on narrow screens so the welcome
  // screen and first-loaded tool are never covered by a drawer + scrim.
  const [assetsOpen, setAssetsOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 900
  );
  const [recentAssets, setRecentAssets] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pixospritz_recent_assets') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const recordRecentAsset = useCallback(path => {
    if (!path) return;
    setRecentAssets(prev => {
      const next = [path, ...prev.filter(p => p !== path)].slice(0, 20);
      try {
        localStorage.setItem('pixospritz_recent_assets', JSON.stringify(next));
      } catch {
        /* storage may be unavailable */
      }
      return next;
    });
  }, []);
  const [quest, setQuest] = useState(() => loadQuest());
  const [cartridgeBytes, setCartridgeBytes] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('pixospritz_cartridge_bytes'));
      return Number.isFinite(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });
  const bumpQuest = useCallback(step => setQuest(q => advanceQuest(q, step)), []);
  const dismissQuest = useCallback(() => {
    setQuest(q => {
      const next = { ...q, dismissed: true };
      saveQuest(next);
      return next;
    });
  }, []);
  const resetQuest = useCallback(() => {
    try {
      localStorage.removeItem(QUEST_KEY);
    } catch {
      /* storage may be unavailable */
    }
    setQuest(emptyQuest());
  }, []);

  useEffect(() => {
    if (activeTabId === 'project-overview') {
      setActiveTool('world-overview');
      return;
    }
    if (!activeTabId) return;
    const tool = resolveToolForFile(activeTabId);
    if (tool) {
      setActiveTool(tool.id);
      return;
    }
    const nonFileTools = new Set([
      ...RAIL_TOOLS.map(t => t.id),
      'skybox-editor',
      'portal-editor',
      'behavior-editor',
      'light-editor',
    ]);
    if (nonFileTools.has(activeTabId)) {
      setActiveTool(activeTabId);
    }
  }, [activeTabId]);

  // Validation report state.  When set, contains `errors`, `warnings`, and structured `issues`
  const [validationReport, setValidationReport] = useState(null);
  const [autosaveEnabled, setAutosaveEnabled] = useState(() => {
    try {
      // Autosave is on by default ("safe by default" promise); persisted
      // choice overrides. Returns true unless the user has explicitly turned
      // it off (localStorage '0').
      const stored = localStorage.getItem('pixospritz_autosave');
      return stored === null || stored === '1';
    } catch {
      return true;
    }
  });

  const handleToggleAutosave = useCallback(next => {
    const enabled = Boolean(next);
    setAutosaveEnabled(enabled);
    try {
      localStorage.setItem('pixospritz_autosave', enabled ? '1' : '0');
    } catch {
      /* ignore storage error */
    }
  }, []);

  const handleSaveAll = useCallback(() => {
    const dirty = dirtyPathsRef.current;
    if (!dirty.length) {
      toast.info('No unsaved changes to save');
      return;
    }
    for (const tabId of dirty) {
      document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId } }));
    }
  }, [toast]);
  // The welcome tour is no longer auto-shown over the empty state. It lives
  // behind the Help hub so first-run has exactly one front door.
  const [showWizard, setShowWizard] = useState(false);
  const [helpHubOpen, setHelpHubOpen] = useState(false);
  const [startIntent, setStartIntent] = useState(null);
  const [showMoreStart, setShowMoreStart] = useState(false);

  // Console State
  const consoleState = useConsole();
  const [showConsole, setShowConsole] = useState(false);

  // Hook up core logger to console
  useEffect(() => {
    const handleLog = msg => {
      // msg = { level, component, args, timestamp, text }
      switch (msg.level) {
        case 'error':
          consoleState.error(`[${msg.component}] ${msg.text}`);
          break;
        case 'warn':
          consoleState.warn(`[${msg.component}] ${msg.text}`);
          break;
        case 'debug':
          consoleState.debug(`[${msg.component}] ${msg.text}`);
          break;
        default:
          consoleState.info(`[${msg.component}] ${msg.text}`);
          break;
      }
    };
    addLogListener(handleLog);
    return () => removeLogListener(handleLog);
  }, [consoleState]);

  // (ED-01/ED-02) Shared core architecture: BridgedProjectRepository,
  // DocumentRegistry, ProjectStore, CommandBus, SaveCoordinator, and RecoveryJournal.
  const { toolCore, recoveryInfo, dismissRecovery } = useProjectArchitecture({
    sessionRef,
    manifestData,
    hasZip: Boolean(zip),
  });

  // (P2-09) Shell command infrastructure: palette visibility, the single
  // global keydown dispatcher, and the core command registrations.
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  // (UX Phase 2) Shortcut help dialog state.
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Dark / Studio Light theme toggle.
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('pixospritz_theme') || 'dark';
    } catch {
      return 'dark';
    }
  });
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('pixospritz_theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);
  const handleToggleTheme = useCallback(() => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  }, []);
  const saveStatus = useSaveStatus();
  // PixoSpritz Creator Account (Public Demo Mode vs. Logged-In Creator Platform)
  const [creatorSession, setCreatorSession] = useState(() => readCreatorSession());
  const [creatorGateOpen, setCreatorGateOpen] = useState(false);
  const [creatorGateReason, setCreatorGateReason] = useState('');
  const [demoModeBadge] = useState(() => isDemoQueryMode());

  // PixoPack (.pxpack) export & deep-link import dialog state.
  const [packExportOpen, setPackExportOpen] = useState(false);
  const [initialPack, setInitialPack] = useState(null);
  const [assetImportInitialFormat, setAssetImportInitialFormat] = useState(null);
  // Project tools state.
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [avatarViewerOpen, setAvatarViewerOpen] = useState(false);
  const [avatarViewerData, setAvatarViewerData] = useState(null);
  const [selectedMode, setSelectedMode] = useState(null);
  const [selectedShader, setSelectedShader] = useState(null);
  const [portalEditorOpen, setPortalEditorOpen] = useState(false);
  const [behaviorEditorOpen, setBehaviorEditorOpen] = useState(false);
  const [selectedBehaviorObjectId, setSelectedBehaviorObjectId] = useState(null);
  const pendingMapModeRef = useRef(null);
  useEffect(() => {
    if (!activeMapPath || !pendingMapModeRef.current) return;
    const pending = pendingMapModeRef.current;
    pendingMapModeRef.current = null;
    const detail = typeof pending === 'string' ? { mode: pending } : pending;
    document.dispatchEvent(new CustomEvent('px:map-mode', { detail }));
  }, [activeMapPath]);
  const [lightEditorOpen, setLightEditorOpen] = useState(false);
  const [portalsByMap, setPortalsByMap] = useState({});
  const [sceneTestOpen, setSceneTestOpen] = useState(false);
  const sceneTestOpenRef = useRef(false);
  sceneTestOpenRef.current = sceneTestOpen;

  // First-cartridge quest: progress is derived from real events, never boxes.
  useEffect(() => {
    if (tabs.some(t => /(^|\/)maps\/.*map\.json$/i.test(t.id))) bumpQuest('openedMap');
  }, [tabs, bumpQuest]);
  useEffect(() => {
    if (dirtyPaths.length) bumpQuest('changed');
  }, [dirtyPaths, bumpQuest]);
  useEffect(() => {
    const onRendered = () => bumpQuest('tested');
    window.addEventListener('px:scene-test-rendered', onRendered);
    return () => window.removeEventListener('px:scene-test-rendered', onRendered);
  }, [bumpQuest]);
  useEffect(() => {
    const onExported = event => {
      bumpQuest('exported');
      const bytes = event?.detail?.bytes;
      if (Number.isFinite(bytes) && bytes > 0) {
        setCartridgeBytes(bytes);
        try {
          localStorage.setItem('pixospritz_cartridge_bytes', String(bytes));
        } catch {
          /* storage may be unavailable */
        }
      }
    };
    window.addEventListener('px:release-exported', onExported);
    return () => window.removeEventListener('px:release-exported', onExported);
  }, [bumpQuest]);
  const [sceneTestScope, setSceneTestScope] = useState('scene');
  const [sceneTestSpawnOverride, setSceneTestSpawnOverride] = useState(null);
  const [menuEditorOpen, setMenuEditorOpen] = useState(false);
  const [triggerDrawerOpen, setTriggerDrawerOpen] = useState(false);
  const [assetImportOpen, setAssetImportOpen] = useState(false);
  useEffect(() => {
    const offPalette = commands.register({
      id: 'shell.command-palette',
      title: 'Open command palette',
      group: 'shell',
      shortcut: 'ctrl+k',
      run: () => setPaletteOpen(true),
    });
    const offGlobalSearch = commands.register({
      id: 'shell.global-search',
      title: 'Search project content',
      group: 'shell',
      shortcut: 'ctrl+p',
      run: () => setGlobalSearchOpen(true),
    });
    const offExportPack = commands.register({
      id: 'pack.export',
      title: 'Export PixoPack (.pxpack)…',
      group: 'project',
      run: () => setPackExportOpen(true),
    });
    const offImportPack = commands.register({
      id: 'pack.import',
      title: 'Import PixoPack (.pxpack)…',
      group: 'project',
      run: () => {
        setInitialPack(null);
        setAssetImportInitialFormat('pack');
        setAssetImportOpen(true);
      },
    });
    const offProjectSettings = commands.register({
      id: 'project.settings',
      title: 'Project Settings…',
      group: 'project',
      run: () => setProjectSettingsOpen(true),
    });
    const offAvatarViewer = commands.register({
      id: 'tools.avatar-viewer',
      title: 'Universal Avatar (.pxa) Viewer…',
      group: 'tools',
      run: () => setAvatarViewerOpen(true),
    });
    const offModeEditor = commands.register({
      id: 'project.mode-editor',
      title: 'Mode Editor…',
      group: 'project',
      run: () => handleRailToolSelectRef.current?.('mode-editor'),
    });
    const offNetworkEditor = commands.register({
      id: 'project.network-editor',
      title: 'Network & Multiplayer…',
      group: 'project',
      run: () => handleRailToolSelectRef.current?.('network-editor'),
    });
    const offUpdateTracker = commands.register({
      id: 'project.update-tracker',
      title: 'Update History…',
      group: 'project',
      run: () => handleRailToolSelectRef.current?.('update-tracker'),
    });
    const offTriggersDrawer = commands.register({
      id: 'project.triggers-drawer',
      title: 'Triggers & Script References…',
      group: 'project',
      run: () => setTriggerDrawerOpen(true),
    });
    const offImportAssets = commands.register({
      id: 'tools.import-standard-assets',
      title: 'Import Tiled / LDtk / Aseprite / glTF…',
      group: 'tools',
      run: () => setAssetImportOpen(true),
    });
    const offNewNpc = commands.register({
      id: 'intent.new-npc',
      title: 'New NPC Character (Sprite + Talk Script)…',
      group: 'world',
      run: () => {
        if (!sessionRef.current?.zip) {
          toast('Open or create a package first.');
          return;
        }
        const activePath = activeMapPathRef.current || '';
        const activeMapMatch = activePath.match(/(?:^|\/)maps\/([^/]+)\//);
        const defaultMapId =
          activeMapMatch?.[1] ||
          manifestDataRef.current?.initialZones?.[0] ||
          manifestDataRef.current?.maps?.[0] ||
          '';
        setNewNpcContext(defaultMapId ? { mapId: defaultMapId } : null);
        setNewNpcDialogOpen(true);
      },
    });
    const offNewRoom = commands.register({
      id: 'intent.new-room',
      title: 'New Room / Map (Map + Cells + Optional Portal)…',
      group: 'world',
      run: () => {
        if (!sessionRef.current?.zip) {
          toast('Open or create a package first.');
          return;
        }
        const activePath = activeMapPathRef.current || '';
        const activeMapMatch = activePath.match(/(?:^|\/)maps\/([^/]+)\//);
        const sourceMapId =
          activeMapMatch?.[1] ||
          manifestDataRef.current?.initialZones?.[0] ||
          manifestDataRef.current?.maps?.[0] ||
          '';
        setNewRoomContext(sourceMapId ? { sourceMapId } : null);
        setNewRoomDialogOpen(true);
      },
    });
    const offNewPortal = commands.register({
      id: 'intent.new-portal',
      title: 'New Portal / Room Link (One-Way or Two-Way)…',
      group: 'world',
      run: () => {
        if (!sessionRef.current?.zip) {
          toast('Open or create a package first.');
          return;
        }
        const activePath = activeMapPathRef.current || '';
        const activeMapMatch = activePath.match(/(?:^|\/)maps\/([^/]+)\//);
        const defaultMapId =
          activeMapMatch?.[1] ||
          manifestDataRef.current?.initialZones?.[0] ||
          manifestDataRef.current?.maps?.[0] ||
          '';
        setNewPortalContext(defaultMapId ? { mapId: defaultMapId } : null);
        setNewPortalDialogOpen(true);
      },
    });
    const offNewQuest = commands.register({
      id: 'intent.new-quest',
      title: 'New Quest (Script + Quest Journal Entry)…',
      group: 'world',
      run: () => {
        if (!sessionRef.current?.zip) {
          toast('Open or create a package first.');
          return;
        }
        setNewQuestDialogOpen(true);
      },
    });
    const offUndoIntent = commands.register({
      id: 'intent.undo-last',
      title: 'Undo Last Intent Action (NPC / Room / Portal / Quest)',
      group: 'world',
      run: () => handleUndoLastIntentRef.current?.(),
    });
    const offRedoIntent = commands.register({
      id: 'intent.redo-last',
      title: 'Redo Last Intent Action (NPC / Room / Portal / Quest)',
      group: 'world',
      run: () => handleRedoLastIntentRef.current?.(),
    });
    const offShaderEditor = commands.register({
      id: 'tools.shader-editor',
      title: 'Shader Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('shader-editor'),
    });
    const offPortalEditor = commands.register({
      id: 'tools.portal-editor',
      title: 'Portal Editor…',
      group: 'tools',
      run: () => {
        if (handleRailToolSelectRef.current) {
          handleRailToolSelectRef.current('portal-editor');
        } else {
          setPortalEditorOpen(true);
        }
      },
    });
    const offBehaviorEditor = commands.register({
      id: 'tools.behavior-editor',
      title: 'Behavior Editor…',
      group: 'tools',
      run: () => {
        if (handleRailToolSelectRef.current) {
          handleRailToolSelectRef.current('behavior-editor');
        } else {
          setBehaviorEditorOpen(true);
        }
      },
    });
    const offLightEditor = commands.register({
      id: 'tools.light-editor',
      title: 'Light Editor…',
      group: 'tools',
      run: () => {
        if (handleRailToolSelectRef.current) {
          handleRailToolSelectRef.current('light-editor');
        } else {
          setLightEditorOpen(true);
        }
      },
    });
    const offSceneTest = commands.register({
      id: 'tools.scene-test',
      title: 'Test Scene…',
      group: 'tools',
      shortcut: 'ctrl+t',
      run: async () => {
        await flushDirtySavesRef.current?.();
        const tabId = activeTabIdRef.current;
        if (typeof tabId === 'string') {
          const match = tabId.match(/(?:^|\/)maps\/([^/]+)\//);
          if (match && match[1]) {
            setActiveSceneMapId(match[1]);
          }
        }
        setSceneTestScope('scene');
        setSceneTestOpen(true);
      },
    });
    const offMenuEditor = commands.register({
      id: 'tools.menu-editor',
      title: 'Menu Editor…',
      group: 'tools',
      run: () => {
        if (handleRailToolSelectRef.current) {
          handleRailToolSelectRef.current('menu-editor');
        } else {
          setMenuEditorOpen(true);
        }
      },
    });
    const offHudEditor = commands.register({
      id: 'tools.hud-editor',
      title: 'HUD & UI Theme Studio…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('hud-editor'),
    });
    const offSkyboxEditor = commands.register({
      id: 'tools.skybox-editor',
      title: 'Skybox presets…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('skybox-editor'),
    });
    const offWorldOverview = commands.register({
      id: 'tools.world-overview',
      title: 'World Overview…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('world-overview'),
    });
    const offMapEditor = commands.register({
      id: 'tools.map-editor',
      title: 'Map Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('map-editor'),
    });
    const offSpriteEditor = commands.register({
      id: 'tools.sprite-editor',
      title: 'Sprite Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('sprite-editor'),
    });
    const offTilesetEditor = commands.register({
      id: 'tools.tileset-editor',
      title: 'Tileset Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('tileset-editor'),
    });
    const offTileEditor = commands.register({
      id: 'tools.tile-editor',
      title: 'Tile Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('tile-editor'),
    });
    const offGeometryEditor = commands.register({
      id: 'tools.geometry-editor',
      title: '3D Block Geometry…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('geometry-editor'),
    });
    const offScriptEditor = commands.register({
      id: 'tools.script-editor',
      title: 'Script Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('script-editor'),
    });
    const offCutsceneTool = commands.register({
      id: 'tools.cutscene-tool',
      title: 'Cutscene Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('cutscene-tool'),
    });
    const offCharacterBuilder = commands.register({
      id: 'tools.character-builder',
      title: 'Character Builder…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('character-builder'),
    });
    const offRpgDatabaseEditor = commands.register({
      id: 'tools.rpg-database-editor',
      title: 'State & World Database…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('rpg-database-editor'),
    });
    const offVfxSkillEditor = commands.register({
      id: 'tools.vfx-skill-editor',
      title: 'VFX & Skill Editor…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('vfx-skill-editor'),
    });
    const offSpriteBaker = commands.register({
      id: 'tools.sprite-baker',
      title: '3D Sprite Baker…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('sprite-baker'),
    });
    const offAiGenerator = commands.register({
      id: 'tools.ai-generator',
      title: 'AI Asset Generator…',
      group: 'tools',
      run: () => handleRailToolSelectRef.current?.('ai-generator'),
    });
    // (UX Phase 2) Shortcut reference (finding A3.1).
    const offShortcuts = commands.register({
      id: 'shell.shortcuts',
      title: 'Keyboard shortcuts',
      group: 'shell',
      shortcut: 'shift+?',
      run: () => setShortcutsOpen(true),
    });
    // Universal save (Ctrl+S). Dispatches to the active tool via custom event.
    // Tools listen for 'px:shell-save' and save if they are the active tab.
    const offSave = commands.register({
      id: 'shell.save',
      title: 'Save',
      group: 'shell',
      shortcut: 'ctrl+s',
      run: () => {
        document.dispatchEvent(
          new CustomEvent('px:shell-save', {
            detail: { tabId: activeTabIdRef.current },
          })
        );
      },
    });
    const offSaveAll = commands.register({
      id: 'shell.save-all',
      title: 'Save All',
      group: 'shell',
      shortcut: 'ctrl+shift+s',
      run: () => {
        for (const tabId of dirtyPathsRef.current) {
          document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId } }));
        }
      },
    });
    const onKeyDown = e => {
      if (sceneTestOpenRef.current) return;
      keymap.handleKeyDown(e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      offPalette();
      offGlobalSearch();
      offExportPack();
      offImportPack();
      offProjectSettings();
      offAvatarViewer();
      offShaderEditor();
      offPortalEditor();
      offBehaviorEditor();
      offLightEditor();
      offSceneTest();
      offMenuEditor();
      offHudEditor();
      offSkyboxEditor();
      offWorldOverview();
      offMapEditor();
      offSpriteEditor();
      offTilesetEditor();
      offTileEditor();
      offGeometryEditor();
      offScriptEditor();
      offCutsceneTool();
      offCharacterBuilder();
      offRpgDatabaseEditor();
      offVfxSkillEditor();
      offSpriteBaker();
      offAiGenerator();
      offModeEditor();
      offNetworkEditor();
      offUpdateTracker();
      offTriggersDrawer();
      offImportAssets();
      offNewNpc();
      offNewRoom();
      offNewPortal();
      offNewQuest();
      offUndoIntent();
      offRedoIntent();
      offShortcuts();
      offSave();
      offSaveAll();
    };
  }, []);

  // (UX Phase 2, finding A3.2) Shell-level undo/redo is the single
  // keyboard entry point (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y).  It targets the
  // CommandBus stack, or delegates to the focused tool's undo handler when
  // one is registered (e.g. the map editor).  The shell surfaces visible,
  // labelled undo/redo buttons so users can always tell what is undoable.
  const bus = toolCore.bus;
  const [canUndo, setCanUndo] = useState(() => bus.canUndo);
  const [canRedo, setCanRedo] = useState(() => bus.canRedo);
  const [undoLabel, setUndoLabel] = useState(() => bus.getUndoLabel());
  const [redoLabel, setRedoLabel] = useState(() => bus.getRedoLabel());
  useEffect(() => {
    const sync = () => {
      setCanUndo(bus.canUndo);
      setCanRedo(bus.canRedo);
      setUndoLabel(bus.getUndoLabel());
      setRedoLabel(bus.getRedoLabel());
    };
    sync();
    const offExec = bus.on('executed', sync);
    const offUndone = bus.on('undone', sync);
    const offRedone = bus.on('redone', sync);
    const offChanged = bus.on('changed', sync);
    return () => {
      offExec();
      offUndone();
      offRedone();
      offChanged();
    };
  }, [bus]);
  useEffect(() => {
    const offUndo = commands.register({
      id: 'shell.undo',
      title: 'Undo',
      group: 'shell',
      shortcut: 'ctrl+z',
      when: () => bus.canUndo,
      run: () => {
        if (!bus.undo()) toast.info('Nothing to undo');
      },
    });
    const offRedo = commands.register({
      id: 'shell.redo',
      title: 'Redo',
      group: 'shell',
      shortcut: 'ctrl+shift+z',
      when: () => bus.canRedo,
      run: () => {
        if (!bus.redo()) toast.info('Nothing to redo');
      },
    });
    const offRedoAlt = commands.register({
      id: 'shell.redo-alt',
      title: 'Redo (alternate)',
      group: 'shell',
      shortcut: 'ctrl+y',
      when: () => bus.canRedo,
      run: () => {
        if (!bus.redo()) toast.info('Nothing to redo');
      },
    });
    return () => {
      offUndo();
      offRedo();
      offRedoAlt();
    };
  }, [bus, toast]);

  // (UX Phase 1) Tab keyboard shortcuts: ctrl+tab / ctrl+shift+tab cycle,
  // ctrl+w closes the active tab.
  useEffect(() => {
    const offNext = commands.register({
      id: 'shell.next-tab',
      title: 'Next open document',
      group: 'shell',
      shortcut: 'ctrl+tab',
      run: () => cycleTab(1),
    });
    const offPrev = commands.register({
      id: 'shell.prev-tab',
      title: 'Previous open document',
      group: 'shell',
      shortcut: 'ctrl+shift+tab',
      run: () => cycleTab(-1),
    });
    const offClose = commands.register({
      id: 'shell.close-tab',
      title: 'Close active document',
      group: 'shell',
      shortcut: 'ctrl+w',
      run: () => {
        if (activeTabIdRef.current) closeTab(activeTabIdRef.current);
      },
    });
    return () => {
      offNext();
      offPrev();
      offClose();
    };
  }, [cycleTab, closeTab]);

  // Mirror of activeTabId for the shortcut callback.
  const activeTabIdRef = useRef(null);
  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  // (UX Phase 1) Dirty-dot indicators from the project store.
  useEffect(() => {
    const store = toolCore.store;
    if (!store || typeof store.on !== 'function') return undefined;
    const sync = () => {
      try {
        setStoreDirtyPaths(store.dirtyDocuments());
      } catch {
        /* store unavailable */
      }
    };
    sync();
    const off = store.on('dirty-change', sync);
    return () => off();
  }, [toolCore]);

  // (UX Phase 1) Surface save failures as toasts, not just the status pill.
  const lastSaveToastAt = useRef(0);
  useEffect(() => {
    if (saveStatus.kind === 'error' && saveStatus.at !== lastSaveToastAt.current) {
      lastSaveToastAt.current = saveStatus.at;
      toast.error(saveStatus.message || 'Save failed', { title: 'Save failed' });
    } else if (saveStatus.kind === 'saved' && saveStatus.at !== lastSaveToastAt.current) {
      lastSaveToastAt.current = saveStatus.at;
      // Saved feedback stays subtle: the status pill shows it; toast only errors.
    }
  }, [saveStatus, toast]);

  const handleWizardClose = useCallback(() => {
    setShowWizard(false);
    try {
      localStorage.setItem('pixospritz_wizard_seen', '1');
    } catch {
      /* ignore storage restrictions */
    }
  }, []);

  /**
   * Read a file entry from the package filesystem and return its text
   * representation or raw bytes when requested.
   * @param {object} entry - Zip.js entry describing the file.
   * @param {boolean} [asText=false] - Whether to resolve the content as text.
   * @returns {Promise<string|Uint8Array|null>}
   */
  const getData = useCallback(async (entry, asText = false) => {
    if (!entry) return null;
    if (typeof Blob !== 'undefined' && entry.data instanceof Blob) {
      debug('App', '[getData] Entry has Blob data directly, reading...');
    }
    const data = await readZipEntryData(entry, asText);
    if (data === null) {
      console.error('[getData] Entry missing data.getData and is not a Blob:', entry);
    }
    return data;
  }, []);

  // Build the asset catalog only after its manifest and data readers exist.
  const assetCatalog = useMemo(() => {
    if (!zip || !zip.root) return { categories: [], byPath: new Map(), total: 0 };
    return buildAssetCatalog(zip, manifestData || null, getData);
  }, [zip, manifestData, getData]);

  const catalogWithSync = useMemo(() => {
    const byPath = new Map(assetCatalog.byPath);
    for (const path of dirtyPaths) {
      const item = byPath.get(path);
      if (item) byPath.set(path, { ...item, sync: 'warn' });
    }
    const withSync = item => byPath.get(item.path) || item;
    const categories = assetCatalog.categories.map(cat => ({
      ...cat,
      items: cat.items.map(item => {
        const synced = { ...withSync(item) };
        if (item.managedItems) {
          synced.managedItems = item.managedItems.map(withSync);
        }
        return synced;
      }),
    }));
    return { categories, byPath, total: assetCatalog.total };
  }, [assetCatalog, dirtyPaths]);

  /**
   * Convert binary bytes to a base64 data URI with the provided MIME type.
   * @param {Uint8Array|string} binaryString - Raw bytes or string to encode.
   * @param {string} mimeType - MIME type of the binary payload.
   * @returns {string}
   */
  const toDataUri = useCallback((binaryString, mimeType) => {
    if (!binaryString) return '';
    const bytes =
      typeof binaryString !== 'string'
        ? binaryString
        : new Uint8Array([...binaryString].map(c => c.charCodeAt(0)));
    let binary = '';
    bytes.forEach(b => (binary += String.fromCharCode(b)));
    const base64String = btoa(binary);
    return `data:${mimeType};base64,${base64String}`;
  }, []);

  /**
   * Write or replace content at the given path in the loaded package.
   * Supports both text content and binary Blob content.
   * @param {string} filePath - Full path of the file inside the package.
   * @param {string|Blob} content - UTF-8 text or Blob to save.
   * @returns {Promise<void>}
   */
  const writeFile = useCallback(
    async (filePath, content) => {
      if (!zip) {
        throw new Error('Package filesystem not available');
      }

      // Helper to find a file in the tree
      const findFile = (node, path = '', targetPath) => {
        if (node.children) {
          for (const child of node.children) {
            const fullPath = path ? `${path}/${child.name}` : child.name;
            if (!child.directory && fullPath === targetPath) {
              return child;
            }
            if (child.directory) {
              const found = findFile(child, fullPath, targetPath);
              if (found) return found;
            }
          }
        }
        return null;
      };

      // Helper to find a directory in the tree
      const findDirectory = (node, path = '', targetPath) => {
        const currentPath = path || (node === zip.root ? '' : node.name);
        if (currentPath === targetPath) {
          return node;
        }
        if (node.children) {
          for (const child of node.children) {
            if (child.directory) {
              const childPath = path ? `${path}/${child.name}` : child.name;
              const found = findDirectory(child, childPath, targetPath);
              if (found) return found;
            }
          }
        }
        return null;
      };

      const existingFile = findFile(zip.root, '', filePath);
      const fileName = filePath.split('/').pop();
      const dirPath = filePath.substring(0, filePath.lastIndexOf('/'));

      let parentFolder;

      if (existingFile) {
        // File exists - update it
        parentFolder = existingFile.parent;

        if (!parentFolder) {
          throw new Error(`Cannot find parent folder for: ${filePath}`);
        }

        await zip.remove(existingFile);
      } else {
        // File doesn't exist - create it in the appropriate directory
        // Find the parent directory
        parentFolder = dirPath ? findDirectory(zip.root, '', dirPath) : zip.root;

        if (!parentFolder) {
          // Try to create missing directories
          const pathParts = dirPath.split('/');
          let currentDir = zip.root;
          let currentPath = '';

          for (const part of pathParts) {
            if (!part) continue;
            currentPath = currentPath ? `${currentPath}/${part}` : part;
            const existingDir = findDirectory(zip.root, '', currentPath);

            if (existingDir) {
              currentDir = existingDir;
            } else {
              // Create the directory
              currentDir = await currentDir.addDirectory(part);
            }
          }
          parentFolder = currentDir;
        }
      }

      // Add the file with content
      let blob;
      if (content instanceof Blob) {
        // Already a blob (binary file like images)
        blob = content;
      } else {
        // Text content - wrap in blob
        blob = new Blob([content], { type: 'text/plain' });
      }

      const op = (async () => {
        await parentFolder.addBlob(fileName, blob);
        if (typeof document !== 'undefined') {
          document.dispatchEvent(
            new CustomEvent('px:package-file-saved', { detail: { path: filePath } })
          );
        }
        if (
          typeof window !== 'undefined' &&
          sceneTestOpenRef.current &&
          typeof content === 'string' &&
          (/\.(pxs|pxc|vfx\.json)$/i.test(filePath) ||
            /^(data|characters|sprites)\/.*\.json$/i.test(filePath))
        ) {
          window.dispatchEvent(
            new CustomEvent('pixos:hot-reload-file', { detail: { path: filePath, content } })
          );
        }
      })();
      inFlightWritesRef.current.add(op);
      try {
        await op;
      } finally {
        inFlightWritesRef.current.delete(op);
      }
    },
    [zip]
  );

  /**
   * Get the full path of a zip entry by traversing up to the root parent.
   * @param {object} entry - Zip.js entry whose path is resolved.
   * @returns {string}
   */
  const getEntryFullPath = useCallback(entry => {
    if (entry.fullName) {
      debug('App', '[getEntryFullPath] Using entry.fullName:', entry.fullName);
      return entry.fullName;
    }

    const parts = [];
    let current = entry;
    while (current && current.name) {
      parts.unshift(current.name);
      current = current.parent;
      // Safety check to avoid infinite loop
      if (parts.length > 20) {
        console.error('[getEntryFullPath] Loop detected, breaking');
        break;
      }
    }
    const fullPath = parts.join('/');
    debug('App', '[getEntryFullPath] Constructed path:', fullPath, 'from parts:', parts);
    return fullPath;
  }, []);

  // (P3-10) Reverse lookup for the repository bridge: path -> zip entry.
  const findEntryByPath = useCallback(
    target => {
      let found = null;
      const walk = node => {
        for (const child of node?.children || []) {
          if (getEntryFullPath(child) === target) {
            found = child;
            return;
          }
          if (child.directory) walk(child);
          if (found) return;
        }
      };
      walk(zip?.root || zip);
      return found;
    },
    [zip, getEntryFullPath]
  );

  sessionRef.current = {
    zip,
    writeFile,
    findEntryByPath,
    getData,
    refreshPackageView,
  };

  const flushDirtySaves = useCallback(async () => {
    if (dirtyPathsRef.current.length > 0) {
      for (const tabId of dirtyPathsRef.current) {
        document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId } }));
      }
      // Yield a microtask so synchronous tool save handlers kick off writeFile(),
      // then await all in-flight zip writes before reading zip bytes.
      await Promise.resolve();
      if (inFlightWritesRef.current.size > 0) {
        await Promise.allSettled([...inFlightWritesRef.current]);
      }
      toast.info('Saved pending edits before playtesting');
    }
  }, [toast]);
  const flushDirtySavesRef = useRef(flushDirtySaves);
  flushDirtySavesRef.current = flushDirtySaves;

  const readPackageText = useCallback(
    async path => {
      const entry = findEntryByPath(path);
      if (!entry) throw new Error(`File not found in package: ${path}`);
      return getData(entry, true);
    },
    [findEntryByPath, getData]
  );

  // Portal linking needs the doorway inventory for *every* map, not just
  // the one currently open. Load it on demand when the Portal Editor opens.
  useEffect(() => {
    if (!portalEditorOpen || !zip) return undefined;
    let cancelled = false;
    const load = async () => {
      const result = {};
      for (const mapId of manifestData?.maps || []) {
        try {
          const data = JSON.parse(await readPackageText(`maps/${mapId}/map.json`));
          result[mapId] = (data.sprites || [])
            .filter(s => (Array.isArray(s.zones) && s.zones.length > 0) || s.targetUri || s.url)
            .map(s => ({
              id: s.id,
              x: typeof s.pos === 'number' ? s.pos : (s.pos?.[0] ?? 0),
              y: typeof s.pos === 'number' ? 0 : (s.pos?.[1] ?? 0),
              z: typeof s.pos === 'number' ? 0 : (s.pos?.[2] ?? 0),
              targetMap: Array.isArray(s.zones) ? s.zones[0] || null : null,
              targetPortal: s.targetPortal || null,
              targetUri: s.targetUri || s.url || null,
            }));
        } catch {
          // A map with no map.json is simply unavailable as a link target.
        }
      }
      if (!cancelled) setPortalsByMap(result);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [portalEditorOpen, zip, manifestData, readPackageText]);

  /**
   * Build a list of image assets with URIs so the tileset editor can
   * render them.  Supports png, jpg/jpeg, gif, and bmp files.
   * @param {object} zipFs - Zip.js filesystem for the loaded package.
   * @returns {Promise<void>}
   */
  const buildAssetList = useCallback(
    async zipFs => {
      const allEntries = getZipEntries(zipFs);
      if (!zipFs || allEntries.length === 0) {
        setAssets([]);
        return;
      }
      // Build full package paths so tools can resolve an asset by exact path.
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
      const imageExts = ['png', 'jpg', 'jpeg', 'gif', 'bmp'];
      const list = [];
      const promises = [];
      for (const entry of allEntries) {
        if (entry.directory) continue;
        const ext = entry.name.split('.').pop().toLowerCase();
        if (imageExts.includes(ext)) {
          promises.push(
            getData(entry, false).then(bin => {
              const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
              const uri = toDataUri(bin, mime);
              list.push({ name: entry.name, path: pathOf(entry), uri });
            })
          );
        }
      }
      await Promise.all(promises);
      setAssets(list);
    },
    [getData, toDataUri]
  );

  // Whenever a new zip is loaded, rebuild the asset list
  // Rebuild asset list when zip changes
  useEffect(() => {
    if (zip) {
      buildAssetList(zip);
    } else {
      setAssets([]);
    }
  }, [zip, buildAssetList]);

  /**
   * Validate the currently loaded package by scanning JSON assets and
   * collecting cross-reference errors/warnings.
   * @returns {Promise<void>}
   */
  const validatePackage = useCallback(async () => {
    if (!zip) {
      setValidationReport(null);
      return;
    }
    const errors = [];
    const warnings = [];
    const issues = [];
    const archiveFiles = [];
    const walkPaths = (node, prefix = '') => {
      for (const child of node?.children || []) {
        const p = child.fullName || (prefix ? `${prefix}/${child.name}` : child.name);
        if (child.directory) walkPaths(child, p);
        else archiveFiles.push(p);
      }
    };
    walkPaths(zip.root || zip);

    if (manifestData) {
      try {
        const struct = validateManifest(manifestData);
        for (const issue of struct.issues || []) {
          const msg = `${issue.path || 'manifest'}: ${issue.message}`;
          const item = {
            severity: issue.severity === 'error' ? 'error' : 'warning',
            code: issue.code || 'manifest',
            path: issue.path || 'manifest.json',
            message: issue.message,
          };
          issues.push(item);
          if (item.severity === 'error') errors.push(msg);
          else warnings.push(msg);
        }
        const sem = validateSemantics(manifestData, { archiveFiles });
        const semIssues = Array.isArray(sem) ? sem : sem?.issues || [];
        for (const issue of semIssues) {
          const msg = `${issue.path || 'package'}: ${issue.message}`;
          const item = {
            severity: issue.severity === 'error' ? 'error' : 'warning',
            code: issue.code || 'semantic',
            path: issue.path || 'package',
            message: issue.message,
          };
          issues.push(item);
          if (item.severity === 'error') errors.push(msg);
          else warnings.push(msg);
        }
      } catch (err) {
        warnings.push(`Validation check skipped: ${err.message}`);
        issues.push({
          severity: 'warning',
          code: 'validator',
          path: 'package',
          message: `Validation check skipped: ${err.message}`,
        });
      }
    } else {
      warnings.push('No manifest.json loaded in package');
      issues.push({
        severity: 'warning',
        code: 'manifest-missing',
        path: 'manifest.json',
        message: 'No manifest.json loaded in package',
      });
    }
    setValidationReport({ errors, warnings, issues });
  }, [zip, manifestData]);

  useEffect(() => {
    if (!autosaveEnabled || !zip) return undefined;
    const timer = setInterval(() => {
      if (dirtyPathsRef.current.length > 0) {
        for (const tabId of dirtyPathsRef.current) {
          document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId } }));
        }
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [autosaveEnabled, zip]);

  // Run package validation when a package is loaded or edited. Dirty paths
  // are part of the trigger so the "Project valid" pill can never stay
  // stale after a tool writes changes to the package.
  useEffect(() => {
    if (!zip) {
      setValidationReport(null);
      return;
    }
    validatePackage();
  }, [zip, manifestData, validatePackage, dirtyPaths]);

  const handleAssetSelectRef = useRef(null);

  // Editor/viewer renderers
  // (P3-10) Script editor migrated: registry load, command-bus save
  // (undoable), shell commands.  No direct ZIP path.
  const renderScriptEditor = useCallback(
    async (entry, lang, initialLine = null) => {
      const script = await getData(entry, true);
      const fullPath = getEntryFullPath(entry);
      openTab(
        fullPath,
        entry.name,
        <ScriptEditorTool
          key={fullPath}
          documentPath={fullPath}
          core={toolCore}
          text={script}
          initialProps={{
            lang,
            type: 'script-only',
            initialLine,
            onOpenAsset: (targetPath, opts) => handleAssetSelectRef.current?.(targetPath, opts),
            onOpenMode: modeName =>
              handleRailToolSelectRef.current?.('mode-editor', { mode: modeName }),
          }}
        />
      );
    },
    [getData, getEntryFullPath, toolCore, openTab]
  );

  // (P2-10) Image preview migrated onto the new core: document access
  // via the registry, zoom via shell commands.  No direct ZIP path.
  const renderImagePreview = useCallback(
    async entry => {
      const imageBytes = await getData(entry, false);
      const extension = entry.name.split('.').pop().toLowerCase();
      const mime = `image/${extension === 'jpg' ? 'jpeg' : extension}`;
      const fullPath = getEntryFullPath(entry);
      openTab(
        fullPath,
        entry.name,
        <ImagePreviewTool
          key={fullPath}
          documentPath={fullPath}
          core={toolCore}
          imageBytes={imageBytes}
          mime={mime}
        />,
        'preview'
      );
    },
    [getData, getEntryFullPath, toolCore]
  );

  const renderAudioPreview = useCallback(
    async entry => {
      const audioBytes = await getData(entry, false);
      const extension = entry.name.split('.').pop().toLowerCase();
      const mime = `audio/${extension}`;
      const tabId = getEntryFullPath(entry);
      const url = createPreviewUrl(audioBytes, mime);
      previewUrlsRef.current.set(tabId, url);
      openTab(tabId, entry.name, <AudioPreview key={tabId} content={url} />, 'preview');
    },
    [getData, getEntryFullPath, openTab]
  );

  /**
   * Render a 3D model preview with full support for OBJ files with MTL and textures.
   * Automatically discovers and loads associated MTL files and textures from the zip.
   */
  const renderModelPreview = useCallback(
    async entry => {
      const extension = entry.name.split('.').pop().toLowerCase();

      // Helper to get full path of an entry
      const getEntryPath = ent => {
        if (ent.fullName) return ent.fullName;
        const parts = [];
        let current = ent;
        while (current && current.name) {
          parts.unshift(current.name);
          current = current.parent;
        }
        return parts.join('/');
      };

      // Get the directory path of the model file
      const entryPath = getEntryPath(entry);
      const modelDir = entryPath.substring(0, entryPath.lastIndexOf('/') + 1);

      // Get all entries from zip
      let allEntries = [];
      if (zip) {
        if (typeof zip.entries === 'function') {
          allEntries = Array.from(zip.entries());
        } else if (zip.root) {
          const buildEntryList = (node, path = '', list = []) => {
            if (node.children) {
              node.children.forEach(child => {
                const fullPath = path ? `${path}/${child.name}` : child.name;
                if (!fullPath.includes('__MACOSX') && !child.name.startsWith('._')) {
                  if (!child.directory) {
                    child.fullName = fullPath;
                    list.push(child);
                  }
                  buildEntryList(child, fullPath, list);
                }
              });
            }
            return list;
          };
          allEntries = buildEntryList(zip.root);
        }
      }

      if (extension === 'obj') {
        // Read OBJ file content
        const objBytes = await getData(entry, false);
        const objText = new TextDecoder().decode(objBytes);

        // Parse OBJ to find mtllib reference
        let mtlFileName = null;
        const mtlMatch = objText.match(/mtllib\s+(.+)/i);
        if (mtlMatch) {
          mtlFileName = mtlMatch[1].trim();
        }

        // Find and load MTL file
        let mtlContent = '';
        let materials = {};
        if (mtlFileName) {
          const mtlPath = modelDir + mtlFileName;
          const mtlEntry = allEntries.find(e => (e.fullName || e.name) === mtlPath);
          if (mtlEntry) {
            const mtlBytes = await getData(mtlEntry, false);
            mtlContent = new TextDecoder().decode(mtlBytes);

            // Parse MTL to find texture references
            const lines = mtlContent.split(/\r?\n/);
            let currentMaterial = null;
            for (const line of lines) {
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

        // Load textures referenced in MTL
        const textures = {};
        for (const matName of Object.keys(materials)) {
          const mat = materials[matName];
          if (mat.map_Kd) {
            const texPath = modelDir + mat.map_Kd;
            const texEntry = allEntries.find(e => (e.fullName || e.name) === texPath);
            if (texEntry) {
              const texBytes = await getData(texEntry, false);
              const texExt = mat.map_Kd.split('.').pop().toLowerCase();
              const texMime = `image/${texExt === 'jpg' ? 'jpeg' : texExt}`;
              textures[mat.map_Kd] = toDataUri(texBytes, texMime);
            }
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
            onBakeToSprite={model => renderSpriteBakerRef.current?.(model)}
          />,
          'preview'
        );
      } else if (extension === 'gltf') {
        // A .gltf may reference external buffers/textures by relative path.
        // A data-URI src has no base URL for those to resolve against, so
        // resolve each reference against the .gltf's location in the package
        // and embed it as a data URI, making the preview self-contained.
        // Missing files don't block the preview: they are collected and
        // shown as warnings alongside whatever did resolve.
        const modelBytes = await getData(entry, false);
        const modelTabId = getEntryFullPath(entry);

        let gltfJson = null;
        let parseError = null;
        try {
          gltfJson = JSON.parse(new TextDecoder().decode(modelBytes));
        } catch (e) {
          parseError = e && e.message ? e.message : 'unknown parse error';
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

        const isExternalRef = uri =>
          typeof uri === 'string' &&
          uri.length > 0 &&
          !uri.startsWith('data:') &&
          !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(uri);
        // Normalize a ref path against the .gltf's directory: collapse
        // `a/../b` -> `b`, drop `./` segments, and clamp `..` at the package
        // root so a ref can never resolve above it.
        const normalizePath = p => {
          const out = [];
          for (const part of p.split('/')) {
            if (part === '' || part === '.') continue;
            if (part === '..') {
              if (out.length > 0) out.pop();
              // else: clamp at root — drop the segment
            } else {
              out.push(part);
            }
          }
          return out.join('/');
        };
        const findEntryForRef = ref => {
          let decoded = ref;
          try {
            decoded = decodeURIComponent(ref);
          } catch {
            // keep the raw ref on malformed escapes
          }
          const resolved = normalizePath(modelDir + decoded);
          return allEntries.find(e => (e.fullName || e.name) === resolved) || null;
        };
        const guessImageMime = ref => {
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

        // Resolve each external ref independently: embed what can be embedded
        // and collect the missing ones. A missing .bin or texture degrades the
        // preview (untextured/missing geometry) but must not block the whole
        // model — the missing files are passed through to the preview so it
        // can warn about them.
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
            onBakeToSprite={model => renderSpriteBakerRef.current?.(model)}
          />,
          'preview'
        );
      } else {
        // For GLB and other model files, pass as data URI + resolve sibling Textures/*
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
            onBakeToSprite={model => renderSpriteBakerRef.current?.(model)}
          />,
          'preview'
        );
      }
    },
    [getData, toDataUri, zip]
  );

  const renderMapEditor = useCallback(
    async entry => {
      debug('App', 'Loading map editor for:', entry.name);
      debug('App', 'Zip object:', zip);
      debug('App', 'Zip type:', typeof zip);
      debug('App', 'Zip methods:', zip ? Object.keys(zip) : 'no zip');

      // Helper to get full path of an entry
      const getEntryFullPath = ent => {
        // If entry already has fullName, use it
        if (ent.fullName) return ent.fullName;

        // Otherwise, traverse up the parent chain to build the path
        const pathParts = [];
        let current = ent;
        while (current) {
          if (current.name) {
            pathParts.unshift(current.name);
          }
          current = current.parent;
        }
        return pathParts.join('/');
      };

      const entryFullPath = getEntryFullPath(entry);

      // Get all entries from zip filesystem - try multiple approaches
      let allEntries = [];
      if (zip) {
        if (typeof zip.entries === 'function') {
          allEntries = Array.from(zip.entries());
          debug('App', 'Got entries from zip.entries():', allEntries.length);
        } else if (zip.root) {
          // Build a map of full paths to actual entry objects
          const buildEntryMap = (node, path = '', map = new Map()) => {
            if (node.children) {
              node.children.forEach(child => {
                const fullPath = path ? `${path}/${child.name}` : child.name;
                // Skip macOS metadata
                if (fullPath.includes('__MACOSX') || child.name.startsWith('._')) {
                  return;
                }
                if (!child.directory) {
                  map.set(fullPath, child); // Store actual entry object
                }
                buildEntryMap(child, fullPath, map);
              });
            }
            return map;
          };

          const entryMap = buildEntryMap(zip.root);
          allEntries = Array.from(entryMap.entries()).map(([fullPath, ent]) => {
            ent.fullName = fullPath;
            return ent;
          });
          debug('App', 'Got entries from root:', allEntries.length);
        }
      }
      debug(
        'App',
        'Available files in package:',
        allEntries.map(e => e.fullName || e.name)
      );

      // Filter out macOS metadata files
      allEntries = allEntries.filter(e => {
        const fullPath = e.fullName || e.name;
        return (
          !fullPath.includes('__MACOSX') && !fullPath.split('/').some(part => part.startsWith('._'))
        );
      });
      debug('App', 'Filtered files (no macOS junk):', allEntries.length);

      // Load map.json
      const mapContent = await getData(entry, true);
      let mapData = null;
      let cellsData = null;
      let tilesetName = null;

      try {
        mapData = JSON.parse(mapContent);
        tilesetName = mapData.tileset;
        debug('App', 'Map data loaded, tileset:', tilesetName);
        debug('App', 'Full map data:', mapData);
      } catch (err) {
        console.error('Failed to parse map.json:', err);
      }

      // Load cells.json, heights.json, and attributes.json from the same directory
      let heightsData = null;
      let attributesData = null;
      if (allEntries.length > 0) {
        try {
          // Extract the directory from the map file path
          const mapDir = entryFullPath.substring(0, entryFullPath.lastIndexOf('/') + 1);
          const cellsFileName = 'cells.json';
          const heightsFileName = 'heights.json';
          const attributesFileName = 'attributes.json';

          debug('App', 'Map file path:', entryFullPath);
          debug('App', 'Searching for cells.json and heights.json in directory:', mapDir);

          // Find cells.json in the same directory as map.json
          const cellsFile = allEntries.find(e => {
            const fullPath = e.fullName || e.name;
            const exactMatch = fullPath === `${mapDir}${cellsFileName}`;
            if (exactMatch) {
              debug('App', 'Found exact match for cells.json:', fullPath);
            }
            return exactMatch;
          });

          if (cellsFile) {
            debug('App', 'Found cells.json at:', cellsFile.fullName || cellsFile.name);
            try {
              const cellsContent = await getData(cellsFile, true);
              debug(
                'App',
                'Cells content type:',
                typeof cellsContent,
                'length:',
                cellsContent?.length
              );
              debug('App', 'Cells content preview:', cellsContent?.substring(0, 100));
              if (cellsContent) {
                const parsedCells = JSON.parse(cellsContent);
                debug(
                  'App',
                  'Parsed cells data type:',
                  Array.isArray(parsedCells) ? 'array' : typeof parsedCells
                );
                debug('App', 'Cells data:', parsedCells);

                // Check if cells.json has extends
                if (parsedCells.extends && Array.isArray(parsedCells.extends)) {
                  debug('App', '[Cells] Found extends:', parsedCells.extends);

                  // Load and merge extended cells
                  let mergedCells = parsedCells.cells || [];

                  for (const extendMapName of parsedCells.extends) {
                    try {
                      debug('App', '[Cells] Loading extended map:', extendMapName);
                      const extendCellsPath = `maps/${extendMapName}/cells.json`;
                      const extendCellsFile = allEntries.find(
                        e => (e.fullName || e.name) === extendCellsPath
                      );

                      if (extendCellsFile) {
                        const extendCellsContent = await getData(extendCellsFile, true);
                        const extendCellsData = JSON.parse(extendCellsContent);

                        // Get the cells array (handle both array format and object format)
                        const extendCells = Array.isArray(extendCellsData)
                          ? extendCellsData
                          : extendCellsData.cells;

                        if (extendCells && Array.isArray(extendCells)) {
                          debug(
                            'App',
                            '[Cells] Extending with cells from',
                            extendMapName,
                            ':',
                            extendCells.length,
                            'rows'
                          );

                          // Prepend extended base rows to match core-js Zone.js extends order
                          mergedCells = [...extendCells, ...mergedCells];
                        }
                      } else {
                        console.warn('[Cells] Extended map cells not found:', extendCellsPath);
                      }
                    } catch (extErr) {
                      console.error('[Cells] Failed to load extended map:', extendMapName, extErr);
                    }
                  }

                  cellsData = mergedCells;
                  debug('App', '[Cells] Final merged cells:', cellsData.length, 'rows');
                } else if (Array.isArray(parsedCells)) {
                  // Simple array format
                  cellsData = parsedCells;
                  debug('App', 'Cells data loaded:', cellsData.length, 'x', cellsData[0]?.length);
                } else if (parsedCells.cells && Array.isArray(parsedCells.cells)) {
                  // Object format with cells property
                  cellsData = parsedCells.cells;
                  debug(
                    'App',
                    'Cells data loaded from .cells property:',
                    cellsData.length,
                    'x',
                    cellsData[0]?.length
                  );
                } else {
                  console.error('ERROR: cells.json format not recognized!', parsedCells);
                  cellsData = null;
                }
              } else {
                console.error('cells.json getData returned null');
              }
            } catch (parseErr) {
              console.error('Failed to parse cells.json:', parseErr);
            }
          } else {
            console.warn('cells.json not found in directory:', mapDir);
            console.warn(
              'Available files:',
              allEntries.map(e => e.fullName || e.name)
            );
          }

          // Find heights.json in the same directory as map.json
          const heightsFile = allEntries.find(e => {
            const fullPath = e.fullName || e.name;
            const exactMatch = fullPath === `${mapDir}${heightsFileName}`;
            return exactMatch;
          });

          if (heightsFile) {
            debug('App', 'Found heights.json at:', heightsFile.fullName || heightsFile.name);
            try {
              const heightsContent = await getData(heightsFile, true);
              debug(
                'App',
                'Heights content type:',
                typeof heightsContent,
                'length:',
                heightsContent?.length
              );
              if (heightsContent) {
                heightsData = JSON.parse(heightsContent);
                debug(
                  'App',
                  'Heights data loaded:',
                  heightsData.length,
                  'x',
                  heightsData[0]?.length
                );
              } else {
                console.warn('heights.json getData returned null');
              }
            } catch (parseErr) {
              console.error('Failed to parse heights.json:', parseErr);
            }
          } else {
            debug(
              'App',
              'heights.json not found in directory:',
              mapDir,
              '(this is OK for maps without custom heights)'
            );
          }

          // Find attributes.json in the same directory as map.json
          const attributesFile = allEntries.find(e => {
            const fullPath = e.fullName || e.name;
            return fullPath === `${mapDir}${attributesFileName}`;
          });
          if (attributesFile) {
            try {
              const attrContent = await getData(attributesFile, true);
              if (attrContent) {
                const parsedAttr = JSON.parse(attrContent);
                if (Array.isArray(parsedAttr)) {
                  attributesData = parsedAttr;
                } else if (parsedAttr && Array.isArray(parsedAttr.geoPanels)) {
                  const idToColor = ['none', 'red', 'blue', 'green', 'yellow', 'purple', 'aqua'];
                  const h = parsedAttr.geoPanels.length;
                  const w = parsedAttr.geoPanels[0]?.length || 0;
                  const grid = Array.from({ length: h }, (_, y) =>
                    Array.from({ length: w }, (_, x) => ({
                      geoColor: idToColor[parsedAttr.geoPanels[y]?.[x] || 0] || 'none',
                    }))
                  );
                  for (const sym of parsedAttr.geoSymbols || []) {
                    if (grid[sym.y]?.[sym.x]) {
                      grid[sym.y][sym.x].geoSymbol = sym.isNull ? 'null' : sym.effect || 'none';
                    }
                  }
                  if (Array.isArray(parsedAttr.basePanel)) {
                    const [bx, by] = parsedAttr.basePanel;
                    if (grid[by]?.[bx]) grid[by][bx].basePanel = true;
                  }
                  attributesData = grid;
                }
              }
            } catch (parseErr) {
              console.error('Failed to parse attributes.json:', parseErr);
            }
          }
        } catch (err) {
          console.error('Failed to load cells.json/heights.json/attributes.json:', err);
        }
      }

      // Combine map, cells, heights, and attributes data
      const combinedContent = {
        ...mapData,
        cells: cellsData || mapData?.cells || [],
        heights: heightsData || mapData?.heights || null,
        attributes: attributesData || mapData?.attributes || null,
      };

      debug(
        'App',
        'Combined content - cells:',
        Array.isArray(combinedContent.cells)
          ? `${combinedContent.cells.length} rows`
          : typeof combinedContent.cells,
        'heights:',
        combinedContent.heights ? 'present' : 'none'
      );
      debug(
        'App',
        'Final cells dimensions:',
        combinedContent.cells?.length,
        'x',
        combinedContent.cells?.[0]?.length
      );

      // Load tileset and its dependencies
      let tileset = null;
      let geometry = null;
      let tiles = null;
      let textureAtlas = null;

      if (tilesetName && allEntries.length > 0) {
        try {
          debug('App', 'Loading tileset:', tilesetName);
          debug(
            'App',
            'Available tileset files:',
            allEntries
              .filter(e => (e.fullName || e.name).includes('tileset'))
              .map(e => e.fullName || e.name)
          );

          // Use extends-aware tileset loader
          try {
            const resolvedTileset = await loadTilesetWithExtends(zip, tilesetName, getData);
            debug('App', 'Tileset loaded with extends support:', resolvedTileset);
            tileset = resolvedTileset;
            geometry = resolvedTileset.geometry || {};
            tiles = resolvedTileset.tiles || {};
            debug(
              'App',
              'Tileset loaded - geometry:',
              Object.keys(geometry).length,
              'tiles:',
              Object.keys(tiles).length
            );

            // Load texture atlas. Resolve exact-first against real package
            // paths: the old `endsWith(src)` match could select a same-named
            // image from an unrelated folder (e.g. tiles/floor.png instead of
            // tilesets/atlas.png), which silently mistextured whole maps.
            if (resolvedTileset.src) {
              debug('App', 'Loading texture:', resolvedTileset.src);
              const textureName = resolvedTileset.src;
              const packagePaths = allEntries.map(e => e.fullName || e.name);
              const resolved = resolveAssetPath(textureName, packagePaths, {
                fromPath: `tilesets/${tilesetName}/tileset.json`,
              });
              const textureFile = resolved
                ? allEntries.find(e => (e.fullName || e.name) === resolved)
                : null;

              if (textureFile) {
                debug('App', 'Found texture at:', textureFile.fullName || textureFile.name);
                const textureBytes = await getData(textureFile, false);
                if (textureBytes) {
                  const ext = resolvedTileset.src.split('.').pop().toLowerCase();
                  const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
                  textureAtlas = toDataUri(textureBytes, mime);
                  debug(
                    'App',
                    'Texture atlas loaded, size:',
                    textureBytes.length,
                    'bytes',
                    'mime:',
                    mime
                  );
                } else {
                  console.error(
                    'Failed to get texture bytes for:',
                    textureFile.fullName || textureFile.name
                  );
                }
              } else {
                console.warn('Texture not found:', textureName);
                console.warn(
                  'Available image files:',
                  packagePaths.filter(p => /\.(png|jpg|jpeg|gif|bmp|webp)$/i.test(p))
                );
              }
            }
          } catch (extendsErr) {
            console.error('Failed to load tileset with extends:', extendsErr);
            console.error('Error details:', extendsErr.message);

            // Fallback: try loading without extends support
            // Search more broadly for the tileset file
            let tilesetFile = allEntries.find(e => {
              const fullPath = e.fullName || e.name;
              return (
                fullPath.includes(`tilesets/${tilesetName}`) && fullPath.endsWith('tileset.json')
              );
            });

            // Try fuzzy match if exact not found
            if (!tilesetFile) {
              tilesetFile = allEntries.find(e => {
                const fullPath = e.fullName || e.name;
                return fullPath.includes(tilesetName) && fullPath.endsWith('tileset.json');
              });
            }

            if (tilesetFile) {
              debug('App', 'Found tileset (fallback):', tilesetFile.fullName || tilesetFile.name);
              const tilesetContent = await getData(tilesetFile, true);
              if (tilesetContent && typeof tilesetContent === 'string') {
                const tilesetData = JSON.parse(tilesetContent);
                debug('App', 'Tileset loaded (fallback without extends)');
                tileset = tilesetData;
                geometry = tilesetData.geometry || {};
                tiles = tilesetData.tiles || {};
              }
            }
          }
        } catch (err) {
          console.error('Failed to load tileset dependencies:', err);
        }
      }

      debug('App', 'Rendering MapEditor3D with:', {
        hasTileset: !!tileset,
        hasGeometry: !!geometry,
        hasTiles: !!tiles,
        hasTexture: !!textureAtlas,
        cellsSize: combinedContent.cells?.length,
      });

      const mapTabId = getEntryFullPath(entry);
      // Share the opened map's data reactively with project tools (portals,
      // lights, menu, behavior, scene test).
      setActiveMapData(combinedContent);
      setActiveMapPath(mapTabId);
      openTab(
        mapTabId,
        entry.name,
        <UnifiedMapEditor
          key={mapTabId}
          content={combinedContent}
          documentPath={mapTabId}
          tileset={tileset}
          geometry={geometry}
          tiles={tiles}
          textureAtlas={textureAtlas}
          zip={zip}
          entryName={entry.name}
          manifest={manifestData}
          onOpenAsset={assetPath => {
            const targetEntry = findEntryByPath(assetPath);
            if (targetEntry && openFileRef.current) {
              openFileRef.current(targetEntry);
            } else {
              toast(`Linked asset not found: ${assetPath}`);
            }
          }}
          onCreateAsset={async (assetPath, options = {}) => {
            if (!zip || !assetPath) {
              toast.info('Open or create a package first to create linked assets.');
              return;
            }
            const clean = String(assetPath).trim().replace(/^\/+/, '');
            const existing = findEntryByPath(clean);
            if (existing) {
              if (options.open !== false && openFileRef.current) openFileRef.current(existing);
              return;
            }
            let starter = '';
            if (clean.endsWith('.pxs')) {
              starter = `-- ${clean}\nfunction onInteract(ctx)\n  pixos.sprite_dialogue("npc", "Hello!")\nend\n`;
            } else if (clean.endsWith('.pxc')) {
              starter = `# ${clean}\nHERO: Ready!\n`;
            } else if (clean.startsWith('sprites/') && clean.endsWith('.json')) {
              const spriteName = clean.replace(/^sprites\//, '').replace(/\.json$/i, '');
              starter = JSON.stringify(
                {
                  id: spriteName,
                  src: `textures/sprites/${spriteName}.png`,
                  sheetSize: [128, 128],
                  tileSize: [32, 32],
                  defaultAnimation: 'idle',
                  animations: {
                    idle: {
                      frameTime: 220,
                      loop: true,
                      frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
                    },
                  },
                  frames: { S: [[0, 0]], N: [[0, 32]], E: [[0, 64]], W: [[0, 96]] },
                },
                null,
                2
              );
            } else if (clean.endsWith('.json')) {
              starter = '{\n}\n';
            }
            await writeFile(clean, starter);
            refreshPackageView();
            toast(`Created ${clean}`);
            const created = findEntryByPath(clean);
            if (options.open !== false && created && openFileRef.current)
              openFileRef.current(created);
          }}
          onNewNpc={ctx => {
            setNewNpcContext(ctx || null);
            setNewNpcDialogOpen(true);
          }}
          onNewPortal={ctx => {
            setNewPortalContext(ctx || null);
            setNewPortalDialogOpen(true);
          }}
          onTestScene={async (spawnOverride = null) => {
            await flushDirtySavesRef.current?.();
            const mapId = mapTabId.includes('maps/') ? mapTabId.split('/')[1] : null;
            setActiveSceneMapId(mapId || manifestData?.initialZones?.[0] || 'battle');
            setActiveSceneModeId(null);
            setSceneTestSpawnOverride(
              spawnOverride &&
                typeof spawnOverride === 'object' &&
                typeof spawnOverride.x === 'number'
                ? spawnOverride
                : null
            );
            setSceneTestScope('scene');
            setSceneTestOpen(true);
          }}
          onSave={async obj => {
            // Full path of the map.json entry. Derived here (not from an
            // outer-scope name) and used for every sidecar + status report.
            const fullPath = mapTabId;
            const siblingPath = suffix => fullPath.replace(/(^|\/)map\.json$/i, `$1${suffix}`);
            try {
              debug('App', '[MapEditor] Saving map data:', obj);
              // Split the sidecar layout. `cells`/`heights`/`attributes` stay
              // in their sidecar files so map.json stays clean.
              const { cells, heights, attributes, ...mapOnlyData } = obj;

              await writeFile(fullPath, JSON.stringify(mapOnlyData, null, 2));

              if (Array.isArray(cells)) {
                await writeFile(siblingPath('cells.json'), JSON.stringify(cells));
              }
              if (Array.isArray(heights) && heights.length > 0) {
                await writeFile(siblingPath('heights.json'), JSON.stringify(heights));
              }
              if (Array.isArray(attributes) && attributes.length > 0) {
                const colorToId = {
                  none: 0,
                  red: 1,
                  blue: 2,
                  green: 3,
                  yellow: 4,
                  purple: 5,
                  aqua: 6,
                  null: 0,
                };
                const geoPanels = attributes.map(row =>
                  (Array.isArray(row) ? row : []).map(
                    c => colorToId[String(c?.geoColor || 'none').toLowerCase()] ?? 0
                  )
                );
                const geoSymbols = [];
                let basePanel = null;
                attributes.forEach((row, y) => {
                  (Array.isArray(row) ? row : []).forEach((c, x) => {
                    if (c?.geoSymbol && c.geoSymbol !== 'none') {
                      geoSymbols.push({
                        id: `geo_sym_${x}_${y}`,
                        x,
                        y,
                        colorId: geoPanels[y]?.[x] || 0,
                        effect: c.geoSymbol,
                        isNull: c.geoSymbol === 'null',
                      });
                    }
                    if (c?.basePanel) basePanel = [x, y];
                  });
                });
                await writeFile(
                  siblingPath('attributes.json'),
                  JSON.stringify(
                    { geoPanels, geoSymbols, ...(basePanel ? { basePanel } : {}) },
                    null,
                    2
                  )
                );
              }

              setActiveMapData(obj);
              refreshPackageView();
              reportSaveOk(fullPath, `Saved map: ${entry.name}`);
            } catch (err) {
              console.error('[MapEditor] Save failed:', err);
              reportSaveError(fullPath, err);
              // Propagate so the editor keeps its unsaved-changes indicator.
              throw err;
            }
          }}
          onRegisterUndoHandler={handler => {
            if (handler) {
              bus.setUndoHandler(handler);
            } else {
              bus.setUndoHandler(null);
            }
          }}
        />
      );
    },
    [getData, zip, toDataUri, getEntryFullPath, openTab, refreshPackageView, writeFile]
  );

  const buildTilesetSiblings = useCallback(
    filePath => {
      const idx = filePath.lastIndexOf('/');
      const prefix = idx >= 0 ? `${filePath.substring(0, idx)}/` : '';
      const tilesetPath = `${prefix}tileset.json`;
      const tilesPath = `${prefix}tiles.json`;
      const geoPath = `${prefix}geometry.json`;
      return [
        {
          id: 'tileset',
          label: 'Tileset',
          path: findEntryByPath(tilesetPath) ? tilesetPath : null,
        },
        { id: 'tiles', label: 'Tiles', path: findEntryByPath(tilesPath) ? tilesPath : null },
        { id: 'geometry', label: 'Geometry 3D', path: findEntryByPath(geoPath) ? geoPath : null },
      ];
    },
    [findEntryByPath]
  );

  const handleOpenSiblingPath = useCallback(
    targetPath => {
      const entry = findEntryByPath(targetPath);
      if (entry && openFileRef.current) {
        openFileRef.current(entry);
      }
    },
    [findEntryByPath]
  );

  // (P3-10) Tile editor migrated: sibling-file discovery goes through
  // the repository (not zip.root traversal); save via command bus.
  const renderTileEditor = useCallback(
    async entry => {
      const tileContent = await getData(entry, true);
      const entryPath = getEntryFullPath(entry);
      debug('App', '[TileEditor] Loading tiles:', tileContent);

      let geometryContent = null;
      let textureList = [];
      let tilesetData = null;
      let atlasSrc = null;
      try {
        const parentPath = entryPath.substring(0, entryPath.lastIndexOf('/'));
        const geometryPath = `${parentPath}/geometry.json`;
        const geometryEntry = findEntryByPath(geometryPath);
        if (geometryEntry) {
          geometryContent = await getData(geometryEntry, true);
          debug('App', '[TileEditor] Loaded geometry context');
        }
        const tilesetEntry = findEntryByPath(`${parentPath}/tileset.json`);
        if (tilesetEntry) {
          const tileset = JSON.parse(await getData(tilesetEntry, true));
          tilesetData = tileset;
          if (tileset.textures) {
            textureList = Object.keys(tileset.textures);
            debug('App', '[TileEditor] Loaded texture list:', textureList);
          }
          if (tileset.src) {
            const packagePaths = [];
            const collect = node => {
              for (const child of node?.children || []) {
                const p = getEntryFullPath(child);
                if (!child.directory) packagePaths.push(p);
                else collect(child);
              }
            };
            collect(zip?.root);
            const resolvedPath = resolveAssetPath(tileset.src, packagePaths, {
              fromPath: `${parentPath}/tileset.json`,
            });
            const imageEntry = resolvedPath ? findEntryByPath(resolvedPath) : null;
            if (imageEntry) {
              const ext = resolvedPath.split('.').pop().toLowerCase();
              const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
              atlasSrc = toDataUri(await getData(imageEntry, false), mime);
            }
          }
        }
      } catch (err) {
        console.warn('[TileEditor] Could not load sibling files:', err);
      }

      const siblingLinks = buildTilesetSiblings(entryPath);
      openTab(
        entryPath,
        entry.name,
        <TileEditorTool
          key={entryPath}
          documentPath={entryPath}
          core={toolCore}
          text={tileContent}
          initialProps={{
            geometryContent,
            textureList,
            tilesetData,
            atlasSrc,
            siblingLinks,
            onOpenSibling: handleOpenSiblingPath,
          }}
        />
      );
    },
    [
      buildTilesetSiblings,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleOpenSiblingPath,
      openTab,
      toDataUri,
      toolCore,
      zip,
    ]
  );

  const renderGeometryEditor = useCallback(
    async entry => {
      const geoContent = await getData(entry, true);

      // Geometry JSON always opens in the full 3D editor. It understands
      // both the legacy { geometry: {...} } wrapper and flat shape maps,
      // and — unlike the old "not yet implemented" stub — can create new
      // shapes. Invalid JSON is reported inside the editor with a recovery
      // path instead of silently falling back to a dead-end modal.
      const editorContent = geoContent;
      const EditorComponent = GeometryEditor3D;
      const geoTabId = getEntryFullPath(entry);

      const siblingLinks = buildTilesetSiblings(geoTabId);
      openTab(
        geoTabId,
        entry.name,
        <EditorComponent
          key={geoTabId}
          documentPath={geoTabId}
          content={editorContent}
          siblingLinks={siblingLinks}
          onOpenSibling={handleOpenSiblingPath}
          onSave={async obj => {
            try {
              const fullPath = getEntryFullPath(entry);
              const data = JSON.stringify(obj, null, 2);
              await writeFile(fullPath, data);
              debug('App', '[GeometryEditor] Saved:', fullPath);
              reportSaveOk(fullPath, 'Geometry saved successfully!');
            } catch (err) {
              reportSaveError(geoTabId, err);
            }
          }}
        />
      );
    },
    [buildTilesetSiblings, getData, getEntryFullPath, handleOpenSiblingPath, openTab, writeFile]
  );

  const renderTilesetEditor = useCallback(
    async entry => {
      const content = await getData(entry, true);
      const path = getEntryFullPath(entry);
      let images = assets;

      // Tiles are 3D geometry stacks, not atlas cells. Load the tileset's
      // sibling tiles.json + geometry.json so the preview can render the
      // actual tile that consumes each texture (matching the engine).
      let tiles = null;
      let geometry = null;
      const textureUsage = {};
      try {
        const parentPath = path.substring(0, path.lastIndexOf('/'));
        const tilesEntry = findEntryByPath(`${parentPath}/tiles.json`);
        const geometryEntry = findEntryByPath(`${parentPath}/geometry.json`);
        if (tilesEntry) tiles = JSON.parse(await getData(tilesEntry, true));
        if (geometryEntry) geometry = JSON.parse(await getData(geometryEntry, true));
        // Map texture → the first tile name that references it, so selecting a
        // texture in the atlas shows that tile's real geometry.
        for (const [tileName, tileDef] of Object.entries(tiles || {})) {
          if (!Array.isArray(tileDef)) continue;
          for (let i = 1; i < tileDef.length; i += 3) {
            const tex = tileDef[i];
            if (tex && !(tex in textureUsage)) textureUsage[tex] = tileName;
          }
        }
      } catch (err) {
        console.warn('[TilesetEditor] Could not load tiles/geometry siblings:', err);
      }

      try {
        const source = JSON.parse(content).src;
        const sourceName = String(source || '')
          .split('/')
          .pop();
        const packagePaths = [];
        const collect = node => {
          for (const child of node?.children || []) {
            const p = getEntryFullPath(child);
            if (!child.directory) packagePaths.push(p);
            else collect(child);
          }
        };
        collect(zip?.root);
        const resolvedPath = resolveAssetPath(source, packagePaths, { fromPath: path });
        let imageEntry = resolvedPath ? findEntryByPath(resolvedPath) : null;
        if (imageEntry) {
          const imagePath = getEntryFullPath(imageEntry);
          const extension = imagePath.split('.').pop().toLowerCase();
          const mime = extension === 'jpg' ? 'image/jpeg' : `image/${extension}`;
          const uri = toDataUri(await getData(imageEntry, false), mime);
          images = [
            ...assets.filter(image => image.name !== sourceName),
            { name: sourceName, path: imagePath, uri },
          ];
        }
      } catch (err) {
        console.warn('[TilesetEditor] Could not load tileset sheet preview:', err);
      }
      const siblingLinks = buildTilesetSiblings(path);
      openTab(
        path,
        entry.name,
        <TilesetEditor
          key={path}
          documentPath={path}
          content={content}
          images={images}
          tiles={tiles}
          geometry={geometry}
          textureUsage={textureUsage}
          siblingLinks={siblingLinks}
          onOpenSibling={handleOpenSiblingPath}
          onSave={async next => {
            try {
              await writeFile(path, JSON.stringify(next, null, 2));
              refreshPackageView();
              reportSaveOk(path, 'Tileset saved successfully.');
            } catch (err) {
              reportSaveError(path, err);
            }
          }}
        />
      );
    },
    [
      assets,
      buildTilesetSiblings,
      findEntryByPath,
      getData,
      getEntryFullPath,
      handleOpenSiblingPath,
      openTab,
      refreshPackageView,
      toDataUri,
      writeFile,
      zip,
    ]
  );

  // (P3-10) Sprite editor migrated: repository-backed asset resolution,
  // command-bus save (undoable), shell commands.  No direct ZIP path.
  const renderSpriteEditor = useCallback(
    async entry => {
      const spriteContent = await getData(entry, true);
      const fullPath = getEntryFullPath(entry);
      const resolveSpriteImage = async src => {
        const target = src.replace(/^\/+/, '');
        let imageEntry = findEntryByPath(target);
        if (!imageEntry && zip?.root?.children) {
          const walk = (node, parentPath = '') => {
            for (const child of node?.children || []) {
              const path = parentPath ? `${parentPath}/${child.name}` : child.name;
              if (!child.directory && (path === target || child.name === target.split('/').pop())) {
                return child;
              }
              if (child.directory) {
                const found = walk(child, path);
                if (found) return found;
              }
            }
            return null;
          };
          imageEntry = walk(zip.root);
        }
        if (!imageEntry) throw new Error(`Spritesheet image not found in package: ${src}`);
        const imagePath = getEntryFullPath(imageEntry);
        const extension = imagePath.split('.').pop().toLowerCase();
        const mime = extension === 'jpg' ? 'image/jpeg' : `image/${extension}`;
        return toDataUri(await getData(imageEntry, false), mime);
      };
      openTab(
        fullPath,
        entry.name,
        <SpriteEditorTool
          key={fullPath}
          documentPath={fullPath}
          core={toolCore}
          text={spriteContent}
          initialProps={{ resolveSpriteImage }}
        />
      );
    },
    [findEntryByPath, getData, getEntryFullPath, toDataUri, zip, toolCore, openTab]
  );

  const renderCutsceneTool = useCallback(
    async entry => {
      const cutsceneContent = await getData(entry, true);
      const fileExtension = entry.name.match(/\.\w+$/)?.[0] || '.pxc';

      // Asset loader function that loads from ZIP with proper MIME types
      const assetLoader = async path => {
        try {
          debug('App', '[assetLoader] Loading asset:', path);
          // Clean the path
          let cleanPath = path.replace(/^data:/, '').replace(/^assets\//, '');
          debug('App', '[assetLoader] Clean path:', cleanPath);

          // Helper to find asset by normalized path first, falling back to basename
          const findAsset = (node, targetName, allowBasename = true) => {
            const normTarget = String(targetName || '').replace(/^\/+/, '');
            const matches = [];
            const walk = (cur, curPath = '') => {
              if (!cur?.children) return;
              for (const child of cur.children) {
                const fullPath = curPath ? `${curPath}/${child.name}` : child.name;
                if (!child.directory) {
                  if (fullPath === normTarget) {
                    matches.unshift(child);
                  } else if (
                    allowBasename &&
                    (child.name === normTarget || fullPath.endsWith(`/${normTarget}`))
                  ) {
                    matches.push(child);
                  }
                } else {
                  walk(child, fullPath);
                }
              }
            };
            walk(node);
            return matches[0] || null;
          };

          // First try direct match
          let assetEntry = findAsset(zip, cleanPath);

          // If not found, try common prefix and extension fixes for sprites and audio
          if (!assetEntry) {
            // For sprite assets like "characters/male"
            if (
              cleanPath.startsWith('characters/') ||
              cleanPath.startsWith('npc/') ||
              cleanPath.startsWith('sprites/')
            ) {
              // Try image formats FIRST (cutscene needs pixels, not JSON)
              // Then fall back to JSON definition
              const trialPaths = [
                cleanPath.startsWith('sprites/')
                  ? cleanPath + '.png'
                  : 'sprites/' + cleanPath + '.png',
                cleanPath.startsWith('sprites/')
                  ? cleanPath + '.gif'
                  : 'sprites/' + cleanPath + '.gif',
                cleanPath.startsWith('sprites/') ? cleanPath : 'sprites/' + cleanPath,
                cleanPath + '.png',
                cleanPath + '.gif',
                cleanPath.startsWith('sprites/')
                  ? cleanPath + '.json'
                  : 'sprites/' + cleanPath + '.json',
                cleanPath + '.json',
              ];
              for (const trial of trialPaths) {
                assetEntry = findAsset(zip, trial);
                if (assetEntry) {
                  debug('App', '[assetLoader] Found sprite at:', trial);
                  break;
                }
              }
            }

            // For texture/backdrop files
            if (!assetEntry && cleanPath.startsWith('textures/')) {
              const trialTexturePaths = [
                cleanPath,
                cleanPath + '.png',
                cleanPath + '.gif',
                cleanPath + '.jpg',
                cleanPath + '.jpeg',
              ];
              for (const trial of trialTexturePaths) {
                assetEntry = findAsset(zip, trial);
                if (assetEntry) break;
              }
            }

            // For audio files, try prefixing with "audio/"
            if (!assetEntry && cleanPath.match(/\.mp3$|\.wav$|\.ogg$/)) {
              const trialAudioPath = 'audio/' + cleanPath.replace(/^audio\//, '');
              assetEntry = findAsset(zip, trialAudioPath);
            }

            // For direct portrait references (like fire_portrait, water_portrait)
            if (!assetEntry && cleanPath.match(/_portrait$/)) {
              const trialPortraitPaths = [
                'textures/' + cleanPath + '.gif',
                'textures/' + cleanPath + '.png',
                cleanPath + '.gif',
                cleanPath + '.png',
              ];
              for (const trial of trialPortraitPaths) {
                assetEntry = findAsset(zip, trial);
                if (assetEntry) break;
              }
            }

            // Last resort: try without any prefix if it has an extension
            if (!assetEntry && cleanPath.match(/\.\w+$/)) {
              assetEntry = findAsset(zip, cleanPath.split('/').pop());
            }
          }

          if (!assetEntry) {
            // Only warn if it's not an intermediate search path
            // (e.g., don't warn for .json when looking for .gif)
            if (!path.match(/\.(json|gif|png)$/)) {
              console.warn(`Asset not found in ZIP: ${path}`);
            }
            return null;
          }

          // Get the data and convert to data URI
          const data = await getData(assetEntry, false);
          const ext = assetEntry.name.split('.').pop().toLowerCase();
          const mimeMap = {
            png: 'image/png',
            jpg: 'image/jpeg',
            jpeg: 'image/jpeg',
            gif: 'image/gif',
            webp: 'image/webp',
            svg: 'image/svg+xml',
            mp3: 'audio/mpeg',
            wav: 'audio/wav',
            ogg: 'audio/ogg',
            json: 'application/json',
          };
          const mimeType = mimeMap[ext] || 'application/octet-stream';
          debug('App', '[assetLoader] Returning data URI with MIME type:', mimeType);
          return toDataUri(data, mimeType);
        } catch (err) {
          console.error(`Failed to load asset ${path}:`, err);
          return null;
        }
      };

      const cutsceneTabId = getEntryFullPath(entry);
      openTab(
        cutsceneTabId,
        entry.name,
        <CutsceneTool
          key={cutsceneTabId}
          documentPath={cutsceneTabId}
          content={cutsceneContent}
          fileExtension={fileExtension}
          assetLoader={assetLoader}
          liveMapData={activeMapData}
          liveMapName={activeMapPath}
          onSave={async data => {
            try {
              const fullPath = getEntryFullPath(entry);
              // Save as-is if it's a string (DSL), or stringify if it's an object (JSON)
              const saveData =
                typeof data === 'string' ? data : JSON.stringify({ events: data }, null, 2);
              await writeFile(fullPath, saveData);
              debug('App', '[CutsceneTool] Saved:', fullPath);
              reportSaveOk(fullPath, 'Cutscene saved successfully!');
            } catch (err) {
              reportSaveError(cutsceneTabId, err);
            }
          }}
          assets={assets}
        />
      );
    },
    [getData, zip, assets, toDataUri, getEntryFullPath, openTab]
  );

  /**
   * Render the AI Generator panel for creating game assets with AI.
   */
  const renderAIGenerator = useCallback(() => {
    if (!AIGenerator) {
      toast?.info?.('AI Generator is disabled in this build');
      return;
    }
    const activeDoc =
      typeof activeTabId === 'string' && activeTabId.includes('/')
        ? {
            path: activeTabId,
            kind: resolveToolForFile(activeTabId)?.id || 'document',
            content: toolCore?.store?.getDocument?.(activeTabId)?.content ?? '',
          }
        : null;
    openTab(
      'ai-generator',
      'AI Generator',
      <AIGenerator
        key="ai-generator"
        writeFile={writeFile}
        projectRepository={toolCore.repository}
        currentDocument={activeDoc}
        refreshFolder={() => {
          refreshPackageView();
          buildAssetList(zip);
        }}
        onFileGenerated={() => {
          refreshPackageView();
          buildAssetList(zip);
        }}
      />,
      'tool'
    );
  }, [
    writeFile,
    toolCore.repository,
    toolCore?.store,
    activeTabId,
    zip,
    buildAssetList,
    refreshPackageView,
    openTab,
    toast,
  ]);

  const handleImportBakedSprite = useCallback(
    async ({ spriteId, pngBlob, spriteJson, pixoscriptDecl = null }) => {
      if (!zip) {
        toast.warning('Open or create a package first to import baked sprites.');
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
      toast.success(
        `Imported baked sprite '${spriteId}' (${linkedCount} linked animations · ${jsonPath}${pixoscriptDecl ? ` + ${pxsPath}` : ''})`
      );
      const createdEntry = findEntryByPath(jsonPath);
      if (createdEntry && openFileRef.current) {
        openFileRef.current(createdEntry);
      }
    },
    [zip, writeFile, manifestData, refreshPackageView, buildAssetList, toast, findEntryByPath]
  );

  const handleImportBakedLayerSet = useCallback(
    async ({ baseId, layers = [] }) => {
      if (!zip) {
        toast.warning('Open or create a package first to import baked layers.');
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
      toast.success(
        `Imported ${layers.length} modular sprite layer(s) for '${baseId}' into package.`
      );
    },
    [zip, writeFile, manifestData, refreshPackageView, buildAssetList, toast]
  );

  const renderSpriteBaker = useCallback(
    (initialModel = null) => {
      openTab(
        'sprite-baker',
        '3D Sprite Baker',
        <SpriteBaker
          key={`sprite-baker-${initialModel?.name || 'default'}`}
          initialModelUrl={initialModel?.url || null}
          initialModelName={initialModel?.name || ''}
          initialMtlContent={initialModel?.mtlContent || ''}
          initialTextures={initialModel?.textures || null}
          hasPackage={Boolean(zip)}
          onImportBakedSprite={handleImportBakedSprite}
          onImportBakedLayerSet={handleImportBakedLayerSet}
        />,
        'tool'
      );
    },
    [openTab, zip, handleImportBakedSprite, handleImportBakedLayerSet]
  );
  const renderSpriteBakerRef = useRef(renderSpriteBaker);
  renderSpriteBakerRef.current = renderSpriteBaker;

  // Map a data sidecar path to the document that owns it, when present.
  // Declared before openFile because both reference it in dependency arrays.
  const resolveSidecarParent = useCallback(
    entry => {
      if (!entry || entry.directory) return null;
      const path = getEntryFullPath(entry);
      if (!path) return null;
      const base = path.split('/').pop().toLowerCase();
      if (!SIDECARS.has(base)) return null;
      const dir = path.slice(0, path.lastIndexOf('/') + 1);
      for (const parent of ['map.json', 'tileset.json']) {
        const candidate = findEntryByPath(`${dir}${parent}`);
        if (candidate) return candidate;
      }
      return null;
    },
    [getEntryFullPath, findEntryByPath]
  );

  // Open file and route to correct editor/viewer
  const openFile = useCallback(
    async (entry, { openRaw = false, lineNumber = null } = {}) => {
      if (!entry) return;

      // Data sidecars are owned by their parent document unless explicitly
      // opened raw ("edit by hand" from Managed files in Asset Catalog).
      if (!openRaw) {
        const parentEntry = resolveSidecarParent(entry);
        if (parentEntry) entry = parentEntry;
      }

      // Remember recently opened assets so the catalog can offer a Recent
      // filter (persisted across sessions).
      if (!entry.directory) recordRecentAsset(getEntryFullPath(entry));

      // (UX Phase 1) If this document already has a tab, focus it instead of
      // reloading — unless jumping to a specific line from Global Search.
      if (!entry.directory) {
        const existingId = getEntryFullPath(entry);
        if (tabsRef.current.some(t => t.id === existingId) && !lineNumber) {
          setActiveTabId(existingId);
          return;
        }
      }

      // If it's a directory, check if it's a map directory and auto-load map.json
      if (entry.directory) {
        debug('App', '[App] Directory selected:', entry.name);

        // Check if this looks like a map directory (maps/* pattern)
        const isMapDir = entry.name.includes('/maps/') || entry.name.endsWith('/maps');

        if (isMapDir && zip) {
          try {
            // Try to find map.json in this directory
            const allEntries = getZipEntries(zip);
            const mapJsonPath = entry.name.endsWith('/')
              ? `${entry.name}map.json`
              : `${entry.name}/map.json`;

            const mapJsonEntry = allEntries.find(e => {
              const fullPath = getEntryFullPath(e) || e.name;
              return fullPath === mapJsonPath;
            });

            if (mapJsonEntry) {
              debug('App', '[App] Auto-loading map.json from directory:', mapJsonPath);
              renderMapEditor(mapJsonEntry);
              return;
            } else {
              debug('App', '[App] No map.json found in directory:', entry.name);
              toast.warning('No map.json found in this directory', { title: 'Nothing to open' });
              return;
            }
          } catch (err) {
            console.error('[App] Failed to auto-load map from directory:', err);
          }
        }

        // Not a map directory or failed to load - transient feedback only
        toast.info('Directory selected. Choose a file to open it.');
        return;
      }

      const name = entry.name.toLowerCase();
      if (openRaw) {
        renderScriptEditor(entry, name.endsWith('.json') ? 'json' : 'plaintext', lineNumber);
        return;
      }
      if (name.endsWith('.pxs')) {
        renderScriptEditor(entry, 'lua', lineNumber);
        return;
      }
      if (name.endsWith('.pxc')) {
        renderCutsceneTool(entry);
        return;
      }
      if (name.endsWith('.pxa')) {
        const rawBytes = await getData(entry, false);
        if (rawBytes) {
          setAvatarViewerData({
            bytes: rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes),
            fileName: entry.name,
          });
          setAvatarViewerOpen(true);
        }
        return;
      }
      if (name.endsWith('.txt')) {
        renderScriptEditor(entry, 'plaintext', lineNumber);
        return;
      }
      if (name.endsWith('.json')) {
        // Explicit suffix matchers run before content heuristics so `.vfx.json`
        // timelines aren't misrouted to CutsceneTool by their `tracks` field.
        if (name.endsWith('.vfx.json')) {
          const fullPath = getEntryFullPath(entry) || name;
          const text = await getData(entry, true);
          let parsedVfx = {};
          try {
            parsedVfx = JSON.parse(text || '{}');
          } catch {
            /* ignore */
          }
          let companionPxcText = '';
          if (
            (!Array.isArray(parsedVfx.tracks) || parsedVfx.tracks.length === 0) &&
            parsedVfx.cutawayScript
          ) {
            const pxcEntry = findEntryByPath(parsedVfx.cutawayScript);
            if (pxcEntry) {
              companionPxcText = (await getData(pxcEntry, true)) || '';
            }
          }
          openTab(
            fullPath,
            entry.name,
            <VFXSkillEditor
              key={fullPath}
              documentPath={fullPath}
              initialSkillName={
                parsedVfx.name || parsedVfx.id || entry.name.replace(/\.vfx\.json$/i, '')
              }
              initialTracks={parsedVfx.tracks || null}
              initialPxcContent={companionPxcText}
              initialMetadata={parsedVfx}
              packageFiles={Array.from(assetCatalog.byPath.keys())}
              onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onSelectVfxFile={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onSave={async vfxData => {
                await writeFileRef.current?.(fullPath, JSON.stringify(vfxData, null, 2));
                refreshPackageViewRef.current?.();
                reportSaveOk(fullPath, `Saved ${entry.name}`);
              }}
              onExportPxc={async pxcSource => {
                const pxcPath = fullPath.replace(/\.vfx\.json$/i, '.pxc');
                await writeFileRef.current?.(pxcPath, pxcSource);
                refreshPackageViewRef.current?.();
                reportSaveOk(pxcPath, `Exported ${pxcPath}`);
              }}
            />
          );
          return;
        }
        // Content-aware routing: read the JSON and sniff its structure to
        // determine the asset type. Falls back to filename heuristics if
        // the content can't be read or doesn't match a known shape.
        const routeByContent = obj => {
          if (!obj || typeof obj !== 'object') return null;
          // Map: bounds + tileset + sprites array
          if (Array.isArray(obj.bounds) && typeof obj.tileset === 'string') {
            return 'map';
          }
          // Tileset: tileSize + sheetSize + textures map
          if (
            typeof obj.tileSize === 'number' &&
            obj.sheetSize &&
            typeof obj.textures === 'object'
          ) {
            return 'tileset';
          }
          // Sprite: frames object (direction -> coordinates)
          if (obj.frames && typeof obj.frames === 'object') {
            return 'sprite';
          }
          // Cutscene: nodes/timeline/tracks
          if (obj.nodes || obj.timeline || obj.tracks) {
            return 'cutscene';
          }
          // Geometry: named shapes with vertex arrays
          const keys = Object.keys(obj);
          if (
            keys.length > 0 &&
            keys.every(k => {
              const v = obj[k];
              return v && typeof v === 'object' && Array.isArray(v.vertices);
            })
          ) {
            return 'geometry';
          }
          return null;
        };
        try {
          const text = await getData(entry, true);
          if (text) {
            const obj = JSON.parse(text);
            const kind = routeByContent(obj);
            if (kind === 'map') {
              renderMapEditor(entry);
              return;
            }
            if (kind === 'tileset') {
              renderTilesetEditor(entry);
              return;
            }
            if (kind === 'sprite') {
              renderSpriteEditor(entry);
              return;
            }
            if (kind === 'cutscene') {
              renderCutsceneTool(entry);
              return;
            }
            if (kind === 'geometry') {
              renderGeometryEditor(entry);
              return;
            }
          }
        } catch {
          // Fall through to filename heuristics
        }
        const fullPath = getEntryFullPath(entry) || name;
        const fullLower = fullPath.toLowerCase();
        const base = name.split('/').pop();
        // Only the map document opens the map editor. Sidecars such as
        // cells.json/heights.json are data, not map documents.
        if (base === 'map.json' || fullLower.endsWith('/map.json')) {
          renderMapEditor(entry);
          return;
        }
        if (base === 'geometry.json' || fullLower.includes('geometry')) {
          renderGeometryEditor(entry);
          return;
        }
        if (base === 'tileset.json') {
          renderTilesetEditor(entry);
          return;
        }
        // `cells.json`/`heights.json` are sidecars consumed by the map editor —
        // opening them in the tile editor was wrong and confusing. Show them
        // as JSON text so they are still inspectable.
        if (base === 'cells.json' || base === 'heights.json') {
          renderScriptEditor(entry, 'json');
          return;
        }
        if (base === 'tiles.json' || base === 'tiles.tile' || fullLower.includes('/tiles')) {
          renderTileEditor(entry);
          return;
        }
        if (base === 'menus.json' || base === 'menu.json') {
          const text = await getData(entry, true);
          openTab(
            fullPath,
            entry.name,
            <MenuEditorTool
              key={fullPath}
              documentPath={fullPath}
              core={toolCore}
              text={text}
              initialProps={{
                theme: manifestDataRef.current?.theme || null,
                onSaveTheme: nextTheme => {
                  const baseManifest = manifestDataRef.current;
                  if (!baseManifest) return;
                  handleSaveManifestRef.current?.({ ...baseManifest, theme: nextTheme });
                },
                onOpenHudStudio: () => handleRailToolSelectRef.current?.('hud-editor'),
              }}
            />
          );
          return;
        }
        if (
          /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|bills|stages|senators|statuses|outfits)\.json$/i.test(
            fullLower
          )
        ) {
          const text = await getData(entry, true);
          const packageFilePaths = Array.from(assetCatalog.byPath.keys());
          openTab(
            fullPath,
            entry.name,
            <RPGDatabaseEditor
              key={fullPath}
              documentPath={fullPath}
              filePath={fullPath}
              content={text}
              packageFiles={packageFilePaths}
              onOpenAsset={targetPath => {
                const targetEntry = findEntryByPath(targetPath);
                if (targetEntry) openFileRef.current?.(targetEntry);
              }}
              onCreateAsset={async (targetPath, rowData) => {
                if (!zip) return;
                let scaffold = '';
                if (targetPath.endsWith('.vfx.json')) {
                  scaffold = JSON.stringify(
                    {
                      id: rowData?.id || 'skill',
                      tracks: [
                        {
                          id: 't1',
                          timeMs: 0,
                          command: '@camera',
                          args: 'zoom [distance=11] [pitch=24] [duration=300]',
                        },
                        {
                          id: 't2',
                          timeMs: 250,
                          command: '@sprite',
                          args: 'hero anim [name=skill]',
                        },
                        {
                          id: 't3',
                          timeMs: 450,
                          command: '@vfx',
                          args: 'fire [x=5] [y=5] [z=1] [count=48]',
                        },
                      ],
                    },
                    null,
                    2
                  );
                } else if (targetPath.endsWith('.pxc')) {
                  scaffold = `# ${rowData?.name || 'Skill Cutaway'}\n@live3d on\n@end\n`;
                } else {
                  scaffold = `-- ${targetPath}\nreturn nil\n`;
                }
                await writeFileRef.current?.(targetPath, scaffold);
                refreshPackageViewRef.current?.();
                handleAssetSelectRef.current?.(targetPath);
              }}
              onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
              onSelectTable={async tableKey => {
                const tablePath = `data/${tableKey}.json`;
                let targetEntry = findEntryByPath(tablePath);
                if (!targetEntry && zip) {
                  await writeFile(tablePath, '[]');
                  refreshPackageView();
                  targetEntry = findEntryByPath(tablePath);
                }
                if (targetEntry) openFileRef.current?.(targetEntry);
              }}
              onSave={async serialized => {
                await writeFile(fullPath, serialized);
                refreshPackageView();
                reportSaveOk(fullPath, `Saved ${entry.name}`);
              }}
            />
          );
          return;
        }
        if (
          /(?:^|\/)characters\/[^/]+\.json$/i.test(fullLower) ||
          /(?:^|\/)data\/character-schema\.json$/i.test(fullLower)
        ) {
          const text = await getData(entry, true);
          const packageFilePaths = Array.from(assetCatalog.byPath.keys());
          openTab(
            fullPath,
            entry.name,
            <CharacterBuilder
              key={fullPath}
              documentPath={fullPath}
              filePath={fullPath}
              initialContent={text}
              zip={zip}
              packageFiles={packageFilePaths}
              writeFile={writeFile}
              onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
              onSelectCharacter={targetPath => handleAssetSelectRef.current?.(targetPath)}
              onOpenAvatarHub={(bytes, fileName) => {
                setAvatarViewerData({ bytes, fileName });
                setAvatarViewerOpen(true);
              }}
              onRefresh={() => {
                refreshPackageViewRef.current?.();
                buildAssetListRef.current?.(zip);
              }}
              onSave={async serialized => {
                await writeFileRef.current?.(fullPath, serialized);
                refreshPackageViewRef.current?.();
                reportSaveOk(fullPath, `Saved ${entry.name}`);
              }}
            />
          );
          return;
        }
        if (fullLower.includes('cutscene')) {
          renderCutsceneTool(entry);
          return;
        }
        if (fullLower.includes('sprite')) {
          renderSpriteEditor(entry);
          return;
        }
        renderScriptEditor(entry, 'json');
        return;
      }
      if (['.png', '.gif', '.jpg', '.jpeg', '.bmp'].some(ext => name.endsWith(ext))) {
        renderImagePreview(entry);
        return;
      }
      if (['.mp3', '.wav', '.ogg'].some(ext => name.endsWith(ext))) {
        renderAudioPreview(entry);
        return;
      }
      if (['.obj', '.mtl', '.gltf', '.glb'].some(ext => name.endsWith(ext))) {
        renderModelPreview(entry);
        return;
      }
      // Unknown file types fallback - transient feedback, no tab
      toast.warning(`No registered viewer for ${name}`, { title: 'Cannot open' });
    },
    [
      renderScriptEditor,
      renderMapEditor,
      renderGeometryEditor,
      renderTileEditor,
      renderTilesetEditor,
      renderCutsceneTool,
      renderImagePreview,
      renderAudioPreview,
      renderModelPreview,
      getEntryFullPath,
      recordRecentAsset,
      toast,
      zip,
      resolveSidecarParent,
    ]
  );

  // --- AssetsPanel wiring (replaces legacy ZipManager sidebar) ---

  // Load a .zip/.pxz package file, inspect a .pxa avatar, or import a .pxpack asset pack.
  const handleLoadPackageFile = useCallback(
    async file => {
      if (!file) return;
      if (/\.pxpack$/i.test(file.name)) {
        try {
          const loaded = await loadPack([file]);
          setInitialPack(loaded);
          setAssetImportInitialFormat('pack');
          setAssetImportOpen(true);
          toast(`Loaded PixoPack: ${loaded.manifest?.name || file.name}`);
        } catch (err) {
          toast.error(`Failed to open PixoPack: ${err.message || err}`);
        }
        return;
      }
      if (/\.pxa$/i.test(file.name)) {
        try {
          const buf = await file.arrayBuffer();
          setAvatarViewerData({ bytes: new Uint8Array(buf), fileName: file.name });
          setAvatarViewerOpen(true);
          toast(`Opened avatar: ${file.name}`);
        } catch (err) {
          toast(`Failed to open avatar: ${err.message}`);
        }
        return;
      }
      if (dirtyPathsRef.current.length > 0) {
        const ok = await confirm(
          `You have ${dirtyPathsRef.current.length} unsaved file(s). Load "${file.name}" and discard unsaved changes?`
        );
        if (!ok) return;
      }
      try {
        const fs = await loadZipFile(file);
        setTabs([]);
        setActiveTabId(null);
        setStoreDirtyPaths([]);
        setDirectDirtyPaths([]);
        setZip(fs);
        setPendingPackageOverview(true);
        toast(`Loaded package: ${file.name}`);
      } catch (err) {
        toast(`Failed to load package: ${err.message}`);
      }
    },
    [confirm, loadZipFile, toast]
  );

  const handleLoadEmberfallHavenDemo = useCallback(async () => {
    try {
      const response = await fetch(emberfallHavenPackageUrl);
      if (!response.ok) throw new Error(`Demo package request failed (${response.status})`);
      const blob = await response.blob();
      await handleLoadPackageFile(
        new File([blob], 'emberfall-haven.pxz', { type: 'application/zip' })
      );
    } catch (err) {
      toast(`Failed to load Emberfall Haven: ${err.message}`);
    }
  }, [handleLoadPackageFile, toast]);

  const handleLoadSkywardCitadelDemo = useCallback(async () => {
    try {
      const response = await fetch(skywardCitadelPackageUrl);
      if (!response.ok) throw new Error(`Demo package request failed (${response.status})`);
      const blob = await response.blob();
      await handleLoadPackageFile(
        new File([blob], 'skyward-citadel.pxz', { type: 'application/zip' })
      );
    } catch (err) {
      toast(`Failed to load Skyward Citadel: ${err.message}`);
    }
  }, [handleLoadPackageFile, toast]);

  const handleLoadVerdantSanctumDemo = useCallback(async () => {
    try {
      const response = await fetch(verdantSanctumPackageUrl);
      if (!response.ok) throw new Error(`Demo package request failed (${response.status})`);
      const blob = await response.blob();
      await handleLoadPackageFile(
        new File([blob], 'verdant-sanctum.pxz', { type: 'application/zip' })
      );
    } catch (err) {
      toast(`Failed to load Verdant Sanctum: ${err.message}`);
    }
  }, [handleLoadPackageFile, toast]);

  const handleLoadAetherChroniclesDemo = useCallback(async () => {
    try {
      const response = await fetch(aetherChroniclesPackageUrl);
      if (!response.ok) throw new Error(`Demo package request failed (${response.status})`);
      const blob = await response.blob();
      await handleLoadPackageFile(
        new File([blob], 'aether-chronicles.pxz', { type: 'application/zip' })
      );
    } catch (err) {
      toast(`Failed to load Aether Chronicles: ${err.message}`);
    }
  }, [handleLoadPackageFile, toast]);

  const handleLoadRemoteCartridge = useCallback(
    async (rawUrl, fallbackName = 'cartridge.pxz') => {
      const trimmed = String(rawUrl || '').trim();
      if (!trimmed) return;
      if (
        /^\s*(javascript|vbscript|data|file):/i.test(trimmed) ||
        trimmed.startsWith('//') ||
        (/^[a-z][a-z\d+.-]*:/i.test(trimmed) && !/^https?:/i.test(trimmed))
      ) {
        toast('Blocked unsafe cartridge URL.');
        return;
      }
      let resolved = trimmed;
      if (resolved.startsWith('demos/')) {
        resolved = `../${resolved}`;
      } else if (resolved.startsWith('/packages/demos/')) {
        resolved = `../demos/${resolved.slice('/packages/demos/'.length)}`;
      } else if (resolved.startsWith('/demos/')) {
        resolved = `../demos/${resolved.slice('/demos/'.length)}`;
      }
      try {
        const response = await fetch(resolved);
        if (!response.ok) throw new Error(`Cartridge request failed (${response.status})`);
        const ct = (response.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) {
          throw new Error(`Cartridge URL "${resolved}" returned HTML instead of a .pxz archive.`);
        }
        const blob = await response.blob();
        const name = decodeURIComponent(resolved.split(/[?#]/)[0].split('/').pop() || fallbackName);
        await handleLoadPackageFile(new File([blob], name, { type: 'application/zip' }));
      } catch (err) {
        toast(`Failed to open cartridge: ${err.message}`);
      }
    },
    [handleLoadPackageFile, toast]
  );

  const handleLoadLanternPlazaDemo = useCallback(() => {
    return handleLoadRemoteCartridge(
      '../demos/lantern-plaza-mp/lantern-plaza-mp.pxz',
      'lantern-plaza-mp.pxz'
    );
  }, [handleLoadRemoteCartridge]);

  const handleLoadElementalTrialsDemo = useCallback(() => {
    return handleLoadRemoteCartridge(
      '../demos/example-spritz/elemental-trials.pxz',
      'elemental-trials.pxz'
    );
  }, [handleLoadRemoteCartridge]);

  const [remixSource, setRemixSource] = useState(null);
  const bootQueryHandledRef = useRef(false);
  useEffect(() => {
    if (bootQueryHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const demoId = (params.get('demo') || '').trim().toLowerCase();
    const pxzRaw = (params.get('pxz') || '').trim();
    const packRaw = (params.get('pack') || '').trim();
    if (!demoId && !pxzRaw && !packRaw) return;
    bootQueryHandledRef.current = true;
    if (packRaw) {
      loadPackFromUrl(packRaw)
        .then(loaded => {
          setInitialPack(loaded);
          setAssetImportInitialFormat('pack');
          setAssetImportOpen(true);
          toast(`Loaded PixoPack: ${loaded.manifest?.name || packRaw}`);
        })
        .catch(err => {
          toast.error(`Failed to load PixoPack: ${err.message || err}`);
        });
      if (!demoId && !pxzRaw) return;
    }
    setRemixSource(
      demoId ||
        pxzRaw
          .split(/[?#]/)[0]
          .split('/')
          .pop()
          ?.replace(/\.pxz$/i, '') ||
        'cartridge'
    );
    const demoLoaders = {
      'emberfall-haven': handleLoadEmberfallHavenDemo,
      'skyward-citadel': handleLoadSkywardCitadelDemo,
      'verdant-sanctum': handleLoadVerdantSanctumDemo,
      'aether-chronicles': handleLoadAetherChroniclesDemo,
      'lantern-plaza-mp': handleLoadLanternPlazaDemo,
      'example-spritz': handleLoadElementalTrialsDemo,
      'elemental-trials': handleLoadElementalTrialsDemo,
    };
    if (demoId && demoLoaders[demoId]) {
      demoLoaders[demoId]();
      return;
    }
    if (pxzRaw) {
      handleLoadRemoteCartridge(pxzRaw);
      return;
    }
    if (demoId && /^[a-z0-9-]+$/i.test(demoId)) {
      handleLoadRemoteCartridge(`../demos/${demoId}/${demoId}.pxz`, `${demoId}.pxz`);
    }
  }, [
    handleLoadEmberfallHavenDemo,
    handleLoadSkywardCitadelDemo,
    handleLoadVerdantSanctumDemo,
    handleLoadAetherChroniclesDemo,
    handleLoadLanternPlazaDemo,
    handleLoadElementalTrialsDemo,
    handleLoadRemoteCartridge,
    toast,
  ]);

  // Hidden file input change -> load the chosen package.
  const handlePackageFileInputChange = useCallback(
    e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) handleLoadPackageFile(file);
    },
    [handleLoadPackageFile]
  );

  // Drag-drop onto the AssetsPanel: .zip/.pxz/.pxa/.pxpack opens the matching flow,
  // other files are added to the package root.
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
        toast('Load a package first, then drop files to add them.');
        return;
      }
      try {
        for (const f of fileList) {
          await zip.root.addFile(f);
        }
        // Force assetGroups + openFile tree to refresh with a new FS reference.
        setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
        toast(`Added ${fileList.length} file(s)`);
      } catch (err) {
        toast(`Failed to add files: ${err.message}`);
      }
    },
    [zip, handleLoadPackageFile, toast]
  );

  const handleAssetFileInputChange = useCallback(
    event => {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      if (files.length) handleAssetsDropFiles(files);
    },
    [handleAssetsDropFiles]
  );

  // Open assets in the package tool that owns their domain. Mode scripts and
  // shader sources are edited through their package-aware tools, while other
  // files continue to open as document tabs.
  const openPackageAsset = useCallback(
    (path, entry, opts = {}) => {
      const modeMatch = path.match(
        /^modes\/([^/]+)\/(?:mode\.json|(?:setup|update|teardown)\.pxs)$/i
      );
      if (modeMatch && !opts.openRaw) {
        setSelectedMode(modeMatch[1]);
        handleRailToolSelectRef.current?.('mode-editor', { mode: modeMatch[1] });
        return;
      }
      if (/^shaders\/.*\.pxsl$/i.test(path) && !opts.openRaw) {
        setSelectedShader(path);
        handleRailToolSelectRef.current?.('shader-editor', { shader: path });
        return;
      }
      const target = opts.openRaw ? entry : resolveSidecarParent(entry) || entry;
      const tool = target ? resolveToolForFile(getEntryFullPath(target) || path) : null;
      if (tool) setActiveTool(tool.id);
      openFile(target, opts);
    },
    [openFile, resolveSidecarParent, getEntryFullPath]
  );

  // Open an asset from the panel in its owning editor.
  const handleAssetSelect = useCallback(
    (id, opts = {}) => {
      const entry = findEntryByPath(id);
      if (!entry) return;
      openPackageAsset(id, entry, opts);
    },
    [findEntryByPath, openPackageAsset]
  );

  // Open a linked asset (cross-asset reference) in its registered editor.
  const handleAssetLink = useCallback(
    (path, label, opts = {}) => {
      const entry = findEntryByPath(path);
      if (entry) {
        openPackageAsset(path, entry, opts);
      } else {
        toast(`Linked asset not found: ${label || path}`);
      }
    },
    [findEntryByPath, openPackageAsset, toast]
  );

  // Register cross-tool asset navigation on the shared CommandBus (ED-07).
  useEffect(() => {
    if (!bus || typeof bus.registerService !== 'function') return undefined;
    bus.registerService('openAssetReference', (assetPath, opts) => {
      handleAssetLink(assetPath, assetPath, opts);
    });
    return () => {
      bus.unregisterService?.('openAssetReference');
    };
  }, [bus, handleAssetLink]);

  const [newFileDialogOpen, setNewFileDialogOpen] = useState(false);
  const [newFileInitialTemplate, setNewFileInitialTemplate] = useState('pxs');
  const [newNpcDialogOpen, setNewNpcDialogOpen] = useState(false);
  const [newNpcContext, setNewNpcContext] = useState(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const availableNpcSprites = useMemo(() => {
    const set = new Set();
    if (Array.isArray(manifestData?.sprites)) {
      manifestData.sprites.forEach(id => {
        if (id && !String(id).startsWith('objects/') && !String(id).startsWith('furniture/')) {
          set.add(String(id));
        }
      });
    }
    for (const filePath of assetCatalog.byPath.keys()) {
      const match = filePath.match(/^sprites\/(.+)\.json$/);
      if (match && !match[1].startsWith('objects/') && !match[1].startsWith('furniture/')) {
        set.add(match[1]);
      }
    }
    return Array.from(set).sort();
  }, [manifestData, assetCatalog]);

  const availableNpcMaps = useMemo(() => {
    const set = new Set();
    if (Array.isArray(manifestData?.maps)) {
      manifestData.maps.forEach(id => {
        if (id) set.add(String(id));
      });
    }
    for (const filePath of assetCatalog.byPath.keys()) {
      const match = filePath.match(/^maps\/([^/]+)\/map\.json$/);
      if (match) set.add(match[1]);
    }
    return Array.from(set).sort();
  }, [manifestData, assetCatalog]);

  const availableNpcImageAssets = useMemo(() => {
    return Array.from(assetCatalog.byPath.keys())
      .filter(filePath => /\.(png|jpe?g|webp|gif)$/i.test(filePath))
      .sort()
      .map(path => ({ path }));
  }, [assetCatalog]);

  const intentTxRef = useRef(null);
  if (!intentTxRef.current) {
    intentTxRef.current = createIntentTransactionManager();
  }
  useEffect(() => {
    intentTxRef.current?.clear();
  }, [zip]);

  const readIntentFile = useCallback(
    async path => {
      const entry = findEntryByPath(path);
      if (!entry) return null;
      const data = await getData(entry, true);
      return typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    },
    [findEntryByPath, getData]
  );

  const removeIntentFile = useCallback(
    async path => {
      if (!zip) return;
      const entry = findEntryByPath(path);
      if (entry) {
        await zip.remove(entry);
      }
    },
    [findEntryByPath, zip]
  );

  const syncAfterIntentReplay = useCallback(
    async touchedPaths => {
      const paths = new Set(touchedPaths || []);
      if (paths.has('manifest.json')) {
        const rawManifest = await readIntentFile('manifest.json');
        if (rawManifest) {
          try {
            setManifestData(JSON.parse(rawManifest));
          } catch {
            /* ignore malformed manifest */
          }
        }
      }
      if (activeMapPathRef.current && paths.has(activeMapPathRef.current)) {
        const rawMap = await readIntentFile(activeMapPathRef.current);
        if (rawMap) {
          try {
            const parsedMap = JSON.parse(rawMap);
            setActiveMapData(parsedMap);
            document.dispatchEvent(
              new CustomEvent('px:map-mode', {
                detail: {
                  replaceSprites: Array.isArray(parsedMap.sprites) ? parsedMap.sprites : [],
                },
              })
            );
          } catch {
            /* ignore malformed map */
          }
        }
      }
      refreshPackageView();
    },
    [readIntentFile, refreshPackageView]
  );

  const handleUndoLastIntent = useCallback(async () => {
    if (!zip || !intentTxRef.current?.canUndo()) {
      toast('Nothing to undo from recent intent actions.');
      return;
    }
    const undone = await intentTxRef.current.undo({
      writeFile,
      removeFile: removeIntentFile,
    });
    if (undone) {
      await syncAfterIntentReplay(undone.changes.map(c => c.path));
      toast(`Undid: ${undone.label}`);
    }
  }, [removeIntentFile, syncAfterIntentReplay, toast, writeFile, zip]);

  const handleRedoLastIntent = useCallback(async () => {
    if (!zip || !intentTxRef.current?.canRedo()) {
      toast('Nothing to redo from recent intent actions.');
      return;
    }
    const redone = await intentTxRef.current.redo({
      writeFile,
      removeFile: removeIntentFile,
    });
    if (redone) {
      await syncAfterIntentReplay(redone.changes.map(c => c.path));
      toast(`Redid: ${redone.label}`);
    }
  }, [removeIntentFile, syncAfterIntentReplay, toast, writeFile, zip]);

  const handleUndoLastIntentRef = useRef(handleUndoLastIntent);
  handleUndoLastIntentRef.current = handleUndoLastIntent;
  const handleRedoLastIntentRef = useRef(handleRedoLastIntent);
  handleRedoLastIntentRef.current = handleRedoLastIntent;

  const handleExecuteNewNpc = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      const mapPath =
        plan.placeOnMap && plan.targetMapId ? `maps/${plan.targetMapId}/map.json` : null;
      const touchedPaths = [
        plan.spriteFile?.path,
        plan.scriptFile.path,
        'manifest.json',
        mapPath,
      ].filter(Boolean);

      let placedId = plan.slug;
      let nextManifest = null;
      let mapUpdateInfo = null;

      await intentTxRef.current.execute({
        label: `New NPC "${plan.displayName}"`,
        touchedPaths,
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          if (plan.spriteFile) {
            await writeFile(plan.spriteFile.path, plan.spriteFile.content);
          }
          await writeFile(plan.scriptFile.path, plan.scriptFile.content);
          nextManifest = applyManifestPatch(manifestDataRef.current || {}, plan.manifestPatch);
          await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));

          if (mapPath) {
            const mapEntry = findEntryByPath(mapPath);
            if (mapEntry) {
              const rawMapText = await getData(mapEntry);
              const parsedMap =
                typeof rawMapText === 'string' ? JSON.parse(rawMapText) : rawMapText || {};
              const { mapData: nextMapData, placedSprite } = appendPlacedSpriteToMap(
                parsedMap,
                plan.placedSprite
              );
              placedId = placedSprite.id;
              await writeFile(mapPath, JSON.stringify(nextMapData, null, 2));
              mapUpdateInfo = { mapEntry, nextMapData, placedSprite };
            }
          }
        },
      });

      if (nextManifest) setManifestData(nextManifest);
      if (mapUpdateInfo) {
        const { mapEntry, nextMapData, placedSprite } = mapUpdateInfo;
        if (activeMapPathRef.current === mapPath) {
          setActiveMapData(nextMapData);
          document.dispatchEvent(
            new CustomEvent('px:map-mode', {
              detail: {
                mode: 'sprites',
                addSprite: placedSprite,
                selectSpriteId: placedSprite.id,
              },
            })
          );
        } else {
          pendingMapModeRef.current = {
            mode: 'sprites',
            selectSpriteId: placedSprite.id,
          };
          openFileRef.current?.(mapEntry);
        }
      }

      refreshPackageView();
      bumpQuest('changed');
      bumpQuest('addedNpc');
      setNewNpcDialogOpen(false);
      setNewNpcContext(null);
      toast(
        plan.placeOnMap && plan.targetMapId
          ? `Created NPC "${placedId}" and placed on ${plan.targetMapId}`
          : `Created NPC "${placedId}" (${plan.scriptFile.path})`
      );
    },
    [
      bumpQuest,
      findEntryByPath,
      getData,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      toast,
      writeFile,
      zip,
    ]
  );

  const [newRoomDialogOpen, setNewRoomDialogOpen] = useState(false);
  const [newRoomContext, setNewRoomContext] = useState(null);
  const [newPortalDialogOpen, setNewPortalDialogOpen] = useState(false);
  const [newPortalContext, setNewPortalContext] = useState(null);
  const [newQuestDialogOpen, setNewQuestDialogOpen] = useState(false);

  const availableRoomTilesets = useMemo(() => {
    const set = new Set();
    if (Array.isArray(manifestData?.tilesets)) {
      manifestData.tilesets.forEach(id => {
        if (id) set.add(String(id));
      });
    }
    for (const filePath of assetCatalog.byPath.keys()) {
      const match = filePath.match(/^tilesets\/([^/]+)\//);
      if (match) set.add(match[1]);
    }
    return Array.from(set).sort();
  }, [manifestData, assetCatalog]);

  const handleExecuteNewRoom = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      const sourceMapPath =
        plan.connectFromMap && plan.sourceMapId && plan.sourcePortalSprite
          ? `maps/${plan.sourceMapId}/map.json`
          : null;
      const touchedPaths = [
        plan.mapFile.path,
        plan.cellsFile.path,
        'manifest.json',
        sourceMapPath,
      ].filter(Boolean);

      let nextManifest = null;
      let sourceUpdate = null;

      await intentTxRef.current.execute({
        label: `New Room "${plan.displayName}"`,
        touchedPaths,
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          await writeFile(plan.mapFile.path, plan.mapFile.content);
          await writeFile(plan.cellsFile.path, plan.cellsFile.content);
          nextManifest = applyRoomManifestPatch(manifestDataRef.current || {}, plan.manifestPatch);
          await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));

          if (sourceMapPath) {
            const sourceEntry = findEntryByPath(sourceMapPath);
            if (sourceEntry) {
              const rawText = await getData(sourceEntry);
              const parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText || {};
              const { mapData: nextSourceMap, placedSprite } = appendPlacedSpriteToMap(
                parsed,
                plan.sourcePortalSprite
              );
              await writeFile(sourceMapPath, JSON.stringify(nextSourceMap, null, 2));
              sourceUpdate = { nextSourceMap, placedSprite };
            }
          }
        },
      });

      if (nextManifest) setManifestData(nextManifest);
      if (sourceUpdate && activeMapPathRef.current === sourceMapPath) {
        setActiveMapData(sourceUpdate.nextSourceMap);
        document.dispatchEvent(
          new CustomEvent('px:map-mode', {
            detail: {
              mode: 'portals',
              addSprite: sourceUpdate.placedSprite,
              portalId: sourceUpdate.placedSprite.id,
            },
          })
        );
      }

      refreshPackageView();
      bumpQuest('changed');
      if (plan.connectFromMap && plan.sourceMapId) {
        bumpQuest('linkedPortal');
      }
      const createdMapEntry = findEntryByPath(plan.mapFile.path);
      if (createdMapEntry) {
        openFileRef.current?.(createdMapEntry);
      }
      setNewRoomDialogOpen(false);
      setNewRoomContext(null);
      toast(
        plan.connectFromMap && plan.sourceMapId
          ? `Created room "${plan.slug}" linked from ${plan.sourceMapId}`
          : `Created room "${plan.slug}"`
      );
    },
    [
      bumpQuest,
      findEntryByPath,
      getData,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleExecuteNewPortal = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      const sourceMapPath = `maps/${plan.sourceMapId}/map.json`;
      const targetMapPath =
        plan.twoWay && plan.targetMapId && plan.returnPortalSprite
          ? `maps/${plan.targetMapId}/map.json`
          : null;
      const sourceEntry = findEntryByPath(sourceMapPath);
      if (!sourceEntry) {
        throw new Error(`Source map "${plan.sourceMapId}" was not found in package.`);
      }

      let nextSourceMap = null;
      let placedSource = null;
      let nextTargetMap = null;

      await intentTxRef.current.execute({
        label: `New Portal "${plan.portalId}"`,
        touchedPaths: [sourceMapPath, targetMapPath].filter(Boolean),
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          const rawSource = await getData(sourceEntry);
          const parsedSource =
            typeof rawSource === 'string' ? JSON.parse(rawSource) : rawSource || {};
          const sourceRes = appendPlacedSpriteToMap(parsedSource, plan.sourcePortalSprite);
          nextSourceMap = sourceRes.mapData;
          placedSource = sourceRes.placedSprite;
          await writeFile(sourceMapPath, JSON.stringify(nextSourceMap, null, 2));

          if (targetMapPath) {
            const targetEntry = findEntryByPath(targetMapPath);
            if (targetEntry) {
              const rawTarget = await getData(targetEntry);
              const parsedTarget =
                typeof rawTarget === 'string' ? JSON.parse(rawTarget) : rawTarget || {};
              const targetRes = appendPlacedSpriteToMap(parsedTarget, {
                ...plan.returnPortalSprite,
                targetPortal: placedSource.id,
              });
              nextTargetMap = targetRes.mapData;
              await writeFile(targetMapPath, JSON.stringify(nextTargetMap, null, 2));
            }
          }
        },
      });

      if (nextTargetMap && targetMapPath && activeMapPathRef.current === targetMapPath) {
        setActiveMapData(nextTargetMap);
      }

      if (activeMapPathRef.current === sourceMapPath) {
        setActiveMapData(nextSourceMap);
        document.dispatchEvent(
          new CustomEvent('px:map-mode', {
            detail: {
              mode: 'portals',
              addSprite: placedSource,
              portalId: placedSource.id,
            },
          })
        );
      } else {
        pendingMapModeRef.current = {
          mode: 'portals',
          portalId: placedSource.id,
        };
        openFileRef.current?.(sourceEntry);
      }

      refreshPackageView();
      bumpQuest('changed');
      bumpQuest('linkedPortal');
      setNewPortalDialogOpen(false);
      setNewPortalContext(null);
      toast(
        plan.twoWay && plan.targetMapId
          ? `Linked two-way portal "${placedSource.id}" (${plan.sourceMapId} ⇄ ${plan.targetMapId})`
          : `Created portal "${placedSource.id}" on ${plan.sourceMapId}`
      );
    },
    [
      bumpQuest,
      findEntryByPath,
      getData,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      toast,
      writeFile,
      zip,
    ]
  );

  const handleExecuteNewQuest = useCallback(
    async plan => {
      if (!zip || !plan?.valid) return;
      let nextManifest = null;
      await intentTxRef.current.execute({
        label: `New Quest "${plan.title}"`,
        touchedPaths: [plan.scriptFile.path, plan.databasePath, 'manifest.json'],
        readFile: readIntentFile,
        writeFile,
        removeFile: removeIntentFile,
        apply: async () => {
          await writeFile(plan.scriptFile.path, plan.scriptFile.content);
          let existingDb = null;
          const dbEntry = findEntryByPath(plan.databasePath);
          if (dbEntry) {
            try {
              const rawDb = await getData(dbEntry);
              existingDb = typeof rawDb === 'string' ? JSON.parse(rawDb) : rawDb;
            } catch {
              existingDb = null;
            }
          }
          const nextDb = mergeQuestIntoDatabase(existingDb, plan.questRecord);
          await writeFile(plan.databasePath, JSON.stringify(nextDb, null, 2));
          nextManifest = applyManifestPatch(manifestDataRef.current || {}, plan.manifestPatch);
          await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
        },
      });
      if (nextManifest) setManifestData(nextManifest);
      refreshPackageView();
      bumpQuest('changed');
      const scriptEntry = findEntryByPath(plan.scriptFile.path);
      if (scriptEntry) {
        openFileRef.current?.(scriptEntry);
      }
      setNewQuestDialogOpen(false);
      toast(`Created quest "${plan.title}" (${plan.scriptFile.path})`);
    },
    [
      bumpQuest,
      findEntryByPath,
      getData,
      readIntentFile,
      refreshPackageView,
      removeIntentFile,
      toast,
      writeFile,
      zip,
    ]
  );
  const [activeSceneMapId, setActiveSceneMapId] = useState(null);
  const [activeSceneModeId, setActiveSceneModeId] = useState(null);
  // Selected mode/shader for editing (null = create new).
  // Persistent update log (changelog) for the project.
  const [updateLog, setUpdateLog] = useState([]);
  const openFileRef = useRef(null);

  useEffect(() => {
    openFileRef.current = openFile;
  }, [openFile]);

  // Load manifest.json and project-log.json whenever zip changes
  useEffect(() => {
    if (!zip) {
      setManifestData(null);
      setUpdateLog([]);
      return;
    }
    const manifestEntry = findEntryByPath('manifest.json');
    if (manifestEntry) {
      (async () => {
        try {
          const txt = manifestEntry.getText
            ? await manifestEntry.getText()
            : await manifestEntry.async('string');
          setManifestData(JSON.parse(txt));
        } catch (e) {
          console.warn('Failed to parse manifest.json:', e);
        }
      })();
    }
    const logEntry = findEntryByPath('project-log.json');
    if (logEntry) {
      (async () => {
        try {
          const txt = await getData(logEntry, true);
          const parsed = JSON.parse(txt || '[]');
          setUpdateLog(Array.isArray(parsed) ? parsed : []);
        } catch (e) {
          console.warn('Failed to parse project-log.json:', e);
          setUpdateLog([]);
        }
      })();
    } else {
      setUpdateLog([]);
    }
  }, [zip, findEntryByPath, getData]);

  const handleSaveManifest = useCallback(
    async newManifest => {
      if (!zip) {
        toast('Open or create a project before saving manifest.json');
        return;
      }
      try {
        const jsonStr = JSON.stringify(newManifest, null, 2);
        await writeFile('manifest.json', jsonStr);
        setManifestData(newManifest);
        toast('Project settings saved');
        setProjectSettingsOpen(false);
      } catch (err) {
        toast(`Failed to save settings: ${err.message}`);
      }
    },
    [zip, writeFile, toast]
  );
  handleSaveManifestRef.current = handleSaveManifest;
  writeFileRef.current = writeFile;
  buildAssetListRef.current = buildAssetList;

  const handleSaveMode = useCallback(
    async (mode, originalMode) => {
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
      setSelectedMode(null);
      toast(`Saved ${mode.name} mode and scripts`);
    },
    [findEntryByPath, manifestData, refreshPackageView, toast, writeFile, zip]
  );

  const handleDeleteMode = useCallback(
    async mode => {
      if (!zip || !manifestData) return;
      for (const file of ['setup.pxs', 'update.pxs', 'teardown.pxs', 'mode.json']) {
        const entry = findEntryByPath(`modes/${mode.name}/${file}`);
        if (entry) await zip.remove(entry);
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
      setSelectedMode(null);
      toast(`Deleted ${mode.name} mode`);
    },
    [findEntryByPath, manifestData, refreshPackageView, toast, writeFile, zip]
  );

  const handleSaveShader = useCallback(
    async shaderData => {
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
      setSelectedShader(null);
      toast(`Saved ${path}`);
    },
    [findEntryByPath, manifestData, refreshPackageView, toast, writeFile, zip]
  );

  const handleDeleteShader = useCallback(
    async shaderItem => {
      if (!zip || !manifestData) return;
      const path = shaderItem.path;
      if (path) {
        const entry = findEntryByPath(path);
        if (entry) await zip.remove(entry);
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
      setSelectedShader(null);
      toast(path ? `Deleted ${path}` : 'Deleted shader');
    },
    [findEntryByPath, manifestData, refreshPackageView, toast, writeFile, zip]
  );

  const handlePreviewMode = useCallback(
    modeName => {
      const mapId = manifestData?.initialZones?.[0] || manifestData?.maps?.[0] || 'battle';
      setActiveSceneMapId(mapId);
      setActiveSceneModeId(modeName);
      setSceneTestScope('scene');
      setSceneTestOpen(true);
    },
    [manifestData]
  );

  const readMapSkybox = useCallback(
    async mapId => {
      const entry = findEntryByPath(`maps/${mapId}/map.json`);
      if (!entry) return '';
      const map = JSON.parse(await getData(entry, true));
      return map.skyboxShader || map.skybox || '';
    },
    [findEntryByPath, getData]
  );

  const handleApplySkybox = useCallback(
    async ({ mapId, shader }) => {
      const path = `maps/${mapId}/map.json`;
      const entry = findEntryByPath(path);
      if (!entry) throw new Error(`Map not found in package: ${mapId}`);
      const current = JSON.parse(await getData(entry, true));
      const updated = { ...current, skyboxShader: shader };
      delete updated.skybox;
      await writeFile(path, JSON.stringify(updated, null, 2));
      if (activeMapPath === path) setActiveMapData(updated);
      refreshPackageView();
      toast(`Applied ${shader} skybox to ${mapId}`);
    },
    [activeMapPath, findEntryByPath, getData, refreshPackageView, toast, writeFile]
  );

  const openOverviewTab = useCallback(() => {
    openTab(
      'project-overview',
      'World Overview',
      <ProjectOverview
        key="project-overview"
        zip={zip}
        onOpenMap={entryOrPath => {
          if (typeof entryOrPath === 'string') {
            const entry = findEntryByPath(entryOrPath);
            if (entry) openFile(entry);
          } else if (entryOrPath) {
            openFile(entryOrPath);
          }
        }}
        onInspectPortal={(mapPath, portalId) => {
          const entry = findEntryByPath(mapPath);
          if (entry) {
            openFile(entry);
            setTimeout(() => {
              document.dispatchEvent(
                new CustomEvent('px:map-mode', { detail: { mode: 'portals', portalId } })
              );
            }, 80);
          }
        }}
        onOpenTriggerDrawer={() => setTriggerDrawerOpen(true)}
        onOpenSettings={() => setProjectSettingsOpen(true)}
        onOpenHudStudio={() => handleRailToolSelectRef.current?.('hud-editor')}
        onTestScene={mapId => {
          setActiveSceneMapId(mapId);
          setActiveSceneModeId(null);
          setSceneTestScope('scene');
          setSceneTestOpen(true);
        }}
        onExport={async () => {
          await flushDirtySaves();
          setExportDialogOpen(true);
        }}
        onAddAsset={() => setNewFileDialogOpen(true)}
        onCreatePortalLink={async ({ sourceMapId, targetMapId, portalId }) => {
          const mapPath = `maps/${sourceMapId}/map.json`;
          const entry = findEntryByPath(mapPath);
          if (!entry) {
            toast.error(`Source map not found: ${sourceMapId}`);
            return;
          }
          const raw = await getData(entry, true);
          const mapObj = JSON.parse(raw || '{}');
          const nextSprites = [
            ...(mapObj.sprites || []),
            {
              id: portalId,
              type: 'furniture/portal',
              pos: [1, 1, 0],
              zones: [targetMapId],
              facing: 'Down',
            },
          ];
          const updated = { ...mapObj, sprites: nextSprites };
          await writeFile(mapPath, JSON.stringify(updated, null, 2));
          if (activeMapPath === mapPath) setActiveMapData(updated);
          refreshPackageView();
          toast.success(`Linked ${sourceMapId} -> ${targetMapId} via ${portalId}`);
        }}
      />,
      'tool'
    );
  }, [
    zip,
    findEntryByPath,
    getData,
    writeFile,
    activeMapPath,
    refreshPackageView,
    openFile,
    openTab,
    toast,
  ]);

  usePackageLoadOrientation({
    zip,
    pending: pendingPackageOverview,
    onOpenOverview: openOverviewTab,
    onComplete: () => setPendingPackageOverview(false),
  });

  const handleCreateFileFromDialog = useCallback(
    async (name, content, extraFiles = [], manifestPatch = null) => {
      if (!zip) return;
      const clean = name.trim().replace(/^\/+/, '');
      try {
        if (findEntryByPath(clean)) {
          toast(`A file named "${clean}" already exists.`);
          return;
        }
        await writeFile(clean, content || '');
        for (const extra of extraFiles) {
          if (extra?.path) {
            await writeFile(extra.path, extra.content ?? '');
          }
        }
        if (typeof manifestPatch === 'function' && manifestData) {
          const patch = manifestPatch(manifestData);
          if (patch && typeof patch === 'object') {
            const nextManifest = { ...manifestData, ...patch };
            await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
            setManifestData(nextManifest);
          }
        }
        refreshPackageView();
        toast(`Created ${clean}`);
        const entry = findEntryByPath(clean);
        if (entry) openFile(entry);
      } catch (err) {
        toast(`Failed to create file: ${err.message}`);
      }
    },
    [zip, findEntryByPath, writeFile, manifestData, refreshPackageView, openFile, toast]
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
        toast(`Imported ${list.length} asset(s) into ${prefix || 'package root'}`);
      } catch (err) {
        toast(`Failed to import assets: ${err.message}`);
      }
    },
    [zip, writeFile, refreshPackageView, toast]
  );

  // When rail tool is clicked: open/focus its modal, matching tab, package file, or standalone studio.
  const handleRailToolSelect = useCallback(
    (toolId, opts = {}) => {
      setActiveTool(toolId);
      if (toolId === 'settings') {
        setProjectSettingsOpen(true);
        return;
      }
      if (toolId === 'world-overview' || toolId === 'project-overview') {
        openOverviewTab();
        return;
      }
      if (toolId === 'ai-generator') {
        renderAIGenerator();
        return;
      }
      if (toolId === 'sprite-baker') {
        renderSpriteBaker();
        return;
      }
      if (toolId === 'hud-editor') {
        openTab(
          'hud-editor',
          'HUD & UI Studio',
          <HudEditorTool
            key="hud-editor"
            tabId="hud-editor"
            manifest={manifestDataRef.current}
            onSaveManifest={nextManifest => handleSaveManifestRef.current?.(nextManifest)}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'mode-editor') {
        const targetMode = opts?.mode !== undefined ? opts.mode : selectedMode || null;
        openTab(
          'mode-editor',
          'Game Modes',
          <ModeEditor
            key={`mode-editor-${targetMode || 'default'}`}
            embedded
            mode={targetMode}
            modes={manifestData?.modes || []}
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            manifestMaps={manifestData?.maps || []}
            readScript={readPackageText}
            onSave={handleSaveMode}
            onDelete={handleDeleteMode}
            onPreview={handlePreviewMode}
            onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onOpenInScriptEditor={scriptPath =>
              handleAssetSelectRef.current?.(scriptPath, { openRaw: true })
            }
            onClose={() => {
              setSelectedMode(null);
              doCloseTab('mode-editor');
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'skybox-editor') {
        openTab(
          'skybox-editor',
          'Skybox Presets',
          <SkyboxEditor
            key="skybox-editor"
            embedded
            maps={manifestData?.maps || []}
            readMapSkybox={readMapSkybox}
            onApply={handleApplySkybox}
            onClose={() => doCloseTab('skybox-editor')}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'shader-editor') {
        const targetShader = opts?.shader !== undefined ? opts.shader : selectedShader || null;
        openTab(
          'shader-editor',
          'Shader Editor',
          <ShaderEditor
            key={`shader-editor-${targetShader || 'default'}`}
            embedded
            shader={targetShader}
            shaders={manifestData?.shaders || []}
            readShader={readPackageText}
            onSave={handleSaveShader}
            onDelete={handleDeleteShader}
            onClose={() => {
              setSelectedShader(null);
              doCloseTab('shader-editor');
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'portal-editor' || toolId === 'light-editor' || toolId === 'behavior-editor') {
        const modeMap = {
          'portal-editor': 'portals',
          'light-editor': 'lights',
          'behavior-editor': 'objects',
        };
        const targetMode = modeMap[toolId];
        const mapTab = tabsRef.current.find(tab => {
          try {
            return resolveToolForFile(tab.id)?.id === 'map-editor';
          } catch {
            return false;
          }
        });
        if (mapTab) {
          setActiveTabId(mapTab.id);
          setTimeout(() => {
            document.dispatchEvent(
              new CustomEvent('px:map-mode', { detail: { mode: targetMode } })
            );
          }, 0);
          return;
        }
        if (zip) {
          const mapTool = getTool('map-editor');
          const candidates = [];
          const walk = node => {
            if (!node?.children) return;
            for (const child of node.children) {
              if (child.directory) walk(child);
              else {
                const candidatePath = child.fullName || getEntryFullPath(child) || child.name;
                if (mapTool?.matches?.(candidatePath)) {
                  candidates.push({ entry: child, path: candidatePath.toLowerCase() });
                }
              }
            }
          };
          walk(zip.root || zip);
          if (candidates.length > 0 && openFileRef.current) {
            const initialZone = manifestData?.initialZones?.[0]?.toLowerCase();
            const chosen =
              (initialZone && candidates.find(c => c.path === `maps/${initialZone}/map.json`)) ||
              candidates.find(c => c.path.endsWith('/map.json')) ||
              candidates[0];
            pendingMapModeRef.current = targetMode;
            openFileRef.current(chosen.entry);
            return;
          }
        }
        if (toolId === 'portal-editor') setPortalEditorOpen(true);
        else if (toolId === 'light-editor') setLightEditorOpen(true);
        else setBehaviorEditorOpen(true);
        return;
      }
      if (toolId === 'network-editor') {
        openTab(
          'network-editor',
          'Network & Multiplayer',
          <NetworkEditor
            key="network-editor"
            embedded
            network={manifestData?.network}
            onSave={async network => {
              const nextManifest = {
                ...(manifestData || {
                  title: 'Untitled Game',
                  version: '1.0.0',
                  initialZones: ['main'],
                  maps: ['main'],
                  modes: ['explore'],
                }),
                network,
              };
              await handleSaveManifest(nextManifest);
              doCloseTab('network-editor');
            }}
            onClose={() => doCloseTab('network-editor')}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'update-tracker') {
        openTab(
          'update-tracker',
          'Update History',
          <UpdateTracker
            key="update-tracker"
            embedded
            entries={updateLog}
            onAdd={entry => {
              const next = [...updateLog, entry];
              setUpdateLog(next);
              if (zip) {
                writeFile('project-log.json', JSON.stringify(next, null, 2)).catch(() => {});
              }
            }}
            onClose={() => doCloseTab('update-tracker')}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'menu-editor') {
        const existingMenuTab = tabsRef.current.find(
          t => t.id === 'menus.json' || t.id === 'menu.json' || t.id.endsWith('/menus.json')
        );
        if (existingMenuTab) {
          setActiveTabId(existingMenuTab.id);
          return;
        }
        const menusEntry = zip
          ? findEntryByPath('menus.json') || findEntryByPath('menu.json')
          : null;
        if (menusEntry && openFileRef.current) {
          openFileRef.current(menusEntry);
          return;
        }
        if (activeMapPath && activeMapData?.menu) {
          setMenuEditorOpen(true);
          return;
        }
        const defaultMenus = JSON.stringify(
          {
            menus: {
              main: {
                title: 'Main Menu',
                items: [{ id: 'start', label: 'Start Game', action: 'close_menu' }],
              },
            },
          },
          null,
          2
        );
        openTab(
          'menus.json',
          'menus.json',
          <MenuEditorTool
            key="menus.json"
            documentPath="menus.json"
            core={toolCore}
            text={defaultMenus}
            initialProps={{
              theme: manifestData?.theme || null,
              onSaveTheme: nextTheme =>
                handleSaveManifest({ ...(manifestData || {}), theme: nextTheme }),
              onOpenHudStudio: () => handleRailToolSelectRef.current?.('hud-editor'),
            }}
          />
        );
        return;
      }

      const resolvedToolId = toolId === 'geometry-editor-3d' ? 'geometry-editor' : toolId;

      // Find the most recent tab whose file or ID resolves to this tool
      const matchingTabs = tabsRef.current.filter(tab => {
        if (tab.id === toolId || tab.id === resolvedToolId) return true;
        try {
          const tool = resolveToolForFile(tab.id);
          return tool && (tool.id === toolId || tool.id === resolvedToolId);
        } catch {
          return false;
        }
      });
      if (matchingTabs.length > 0) {
        setActiveTabId(matchingTabs[matchingTabs.length - 1].id);
        return;
      }

      // If no matching tab, check if zip has a matching file to open
      if (zip) {
        const toolDef = getTool(resolvedToolId);
        if (toolDef && toolDef.matches) {
          const candidates = [];
          const walk = node => {
            if (!node?.children) return;
            for (const child of node.children) {
              if (child.directory) {
                walk(child);
              } else {
                const candidatePath = child.fullName || getEntryFullPath(child) || child.name;
                if (toolDef.matches(candidatePath)) {
                  candidates.push({ entry: child, path: candidatePath.toLowerCase() });
                }
              }
            }
          };
          walk(zip.root || zip);
          if (candidates.length > 0 && openFileRef.current) {
            const initialZone = manifestData?.initialZones?.[0]?.toLowerCase();
            let chosen = candidates[0];
            if (toolId === 'map-editor') {
              chosen =
                (initialZone && candidates.find(c => c.path === `maps/${initialZone}/map.json`)) ||
                candidates.find(c => c.path.endsWith('/map.json')) ||
                candidates[0];
            } else if (toolId === 'tile-editor') {
              chosen =
                candidates.find(c => c.path.endsWith('/tiles.json')) ||
                candidates.find(c => c.path.endsWith('/tileset.json')) ||
                candidates[0];
            } else if (toolId === 'model-preview') {
              chosen = candidates.find(c => /\.(glb|gltf|obj)$/i.test(c.path)) || candidates[0];
            }
            openFileRef.current(chosen.entry);
            return;
          }
        }
      }

      // Standalone / scratch fallbacks so every tool opens immediately even if no file exists yet
      if (toolId === 'vfx-skill-editor') {
        const firstVfxPath = Array.from(assetCatalog.byPath.keys())
          .filter(p => p.endsWith('.vfx.json'))
          .sort()[0];
        if (firstVfxPath) {
          const entry = findEntryByPath(firstVfxPath);
          if (entry) {
            openFileRef.current?.(entry);
            return;
          }
        }
        openTab(
          'vfx-skill-editor',
          'VFX & Skill Editor',
          <VFXSkillEditor
            key="vfx-skill-editor"
            documentPath="vfx-skill-editor"
            initialSkillName="Crimson Flame"
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onSelectVfxFile={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onSave={async vfxData => {
              if (!zip) {
                toast.info('Open or create a package to save VFX files.');
                return;
              }
              const slug =
                String(vfxData?.id || 'skill')
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]+/g, '_')
                  .replace(/^_+|_+$/g, '') || 'skill';
              const vfxPath = `vfx/${slug}.vfx.json`;
              await writeFile(vfxPath, JSON.stringify(vfxData, null, 2));
              refreshPackageView();
              reportSaveOk(vfxPath, `Saved ${vfxPath}`);
              toast(`Saved ${vfxPath}`);
            }}
            onExportPxc={async (pxcSource, skillLabel) => {
              if (!zip) {
                toast.info('Open or create a package to save exported .pxc files.');
                return;
              }
              const slug =
                String(skillLabel || 'crimson_flame')
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]+/g, '_')
                  .replace(/^_+|_+$/g, '') || 'crimson_flame';
              const pxcPath = `vfx/${slug}.pxc`;
              await writeFile(pxcPath, pxcSource);
              refreshPackageView();
              reportSaveOk(pxcPath, `Exported ${pxcPath}`);
              toast(`Exported ${pxcPath}`);
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'rpg-database-editor') {
        const firstDbPath = Array.from(assetCatalog.byPath.keys())
          .filter(p =>
            /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|bills|stages|senators|statuses|outfits)\.json$/i.test(
              p
            )
          )
          .sort()[0];
        if (firstDbPath) {
          const entry = findEntryByPath(firstDbPath);
          if (entry) {
            openFileRef.current?.(entry);
            return;
          }
        }
        const loadTableIntoTab = async tableKey => {
          const tablePath = `data/${tableKey}.json`;
          let targetEntry = findEntryByPath(tablePath);
          if (!targetEntry && zip) {
            await writeFile(tablePath, '[]');
            refreshPackageView();
            targetEntry = findEntryByPath(tablePath);
          }
          if (targetEntry) {
            openFileRef.current?.(targetEntry);
          } else {
            toast.info('Open or create a package to edit State Database tables.');
          }
        };
        openTab(
          'rpg-database-editor',
          'State Database',
          <RPGDatabaseEditor
            key="rpg-database-editor"
            documentPath="rpg-database-editor"
            filePath="data/flags.json"
            content="[]"
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            onOpenAsset={targetPath => {
              const targetEntry = findEntryByPath(targetPath);
              if (targetEntry) openFileRef.current?.(targetEntry);
            }}
            onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
            onSelectTable={loadTableIntoTab}
            onSave={async (serialized, tableKey) => {
              if (!zip) {
                toast.info('Open or create a package to save RPG database tables.');
                return;
              }
              const targetPath = `data/${tableKey || 'classes'}.json`;
              await writeFile(targetPath, serialized);
              refreshPackageView();
              reportSaveOk(targetPath, `Saved ${targetPath}`);
              toast(`Saved ${targetPath}`);
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'character-builder') {
        const firstCharPath = Array.from(assetCatalog.byPath.keys())
          .filter(p => /^characters\/[^/]+\.json$/i.test(p))
          .sort()[0];
        if (firstCharPath) {
          const entry = findEntryByPath(firstCharPath);
          if (entry) {
            openFileRef.current?.(entry);
            return;
          }
        }
        openTab(
          'character-builder',
          'Character Builder',
          <CharacterBuilder
            key="character-builder"
            documentPath="character-builder"
            filePath="characters/hero_custom.json"
            zip={zip}
            packageFiles={Array.from(assetCatalog.byPath.keys())}
            writeFile={writeFile}
            onOpenAsset={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onOpenTool={targetToolId => handleRailToolSelectRef.current?.(targetToolId)}
            onSelectCharacter={targetPath => handleAssetSelectRef.current?.(targetPath)}
            onOpenAvatarHub={(bytes, fileName) => {
              setAvatarViewerData({ bytes, fileName });
              setAvatarViewerOpen(true);
            }}
            onRefresh={() => {
              refreshPackageView();
              buildAssetList(zip);
            }}
          />,
          'tool'
        );
        return;
      }
      if (resolvedToolId === 'geometry-editor') {
        const defaultGeo = JSON.stringify(
          {
            block: {
              vertices: [
                [
                  [0, 0, 0],
                  [1, 0, 0],
                  [1, 1, 0],
                ],
              ],
              surfaces: [
                [
                  [0, 0],
                  [1, 0],
                  [1, 1],
                ],
              ],
              type: 0,
            },
          },
          null,
          2
        );
        openTab(
          'geometry-editor',
          '3D Block Geometry',
          <GeometryEditor3D
            key="geometry-editor"
            documentPath="geometry-editor"
            content={defaultGeo}
            onSave={async obj => {
              if (!zip) {
                toast.info('Open or create a package to save geometry.');
                return;
              }
              const targetPath = 'tilesets/default/geometry.json';
              await writeFile(targetPath, JSON.stringify(obj, null, 2));
              refreshPackageView();
              reportSaveOk(targetPath, `Saved ${targetPath}`);
            }}
          />,
          'tool'
        );
        return;
      }
      if (toolId === 'cutscene-tool') {
        openTab(
          'cutscene-tool',
          'Cutscene Editor',
          <CutsceneTool
            key="cutscene-tool"
            documentPath="cutscene-tool"
            content={'# New SpritzCut Scene\nHERO: Ready for battle!\n'}
            fileExtension=".pxc"
            assets={assets}
            onSave={async data => {
              if (!zip) {
                toast.info('Open or create a package to save cutscenes.');
                return;
              }
              const targetPath = 'cutscenes/new_scene.pxc';
              const saveData =
                typeof data === 'string' ? data : JSON.stringify({ events: data }, null, 2);
              await writeFile(targetPath, saveData);
              refreshPackageView();
              reportSaveOk(targetPath, `Saved ${targetPath}`);
            }}
          />,
          'tool'
        );
        return;
      }

      if (zip) {
        const creatable = [
          'map-editor',
          'sprite-editor',
          'tileset-editor',
          'tile-editor',
          'script-editor',
        ];
        if (!opts?.skipCreatePrompt && creatable.includes(toolId)) {
          toast.info('No matching asset found in this package — create or import one.');
          setNewFileDialogOpen(true);
        } else {
          toast.info('No matching asset open for this perspective yet.');
        }
      } else {
        toast.info('Open or create a package first to edit project assets.');
      }
    },
    [
      zip,
      manifestData,
      activeMapPath,
      activeMapData,
      assets,
      findEntryByPath,
      getEntryFullPath,
      openOverviewTab,
      renderAIGenerator,
      renderSpriteBaker,
      openTab,
      writeFile,
      refreshPackageView,
      toast,
      toolCore,
    ]
  );

  const handleSelectPerspective = useCallback(
    nextPerspective => {
      setPerspective(nextPerspective);
      if (getPerspectiveForTool(activeTool) !== nextPerspective) {
        handleRailToolSelect(getDefaultToolForPerspective(nextPerspective), {
          skipCreatePrompt: true,
        });
      }
    },
    [activeTool, handleRailToolSelect]
  );

  // Expose a stable AX/DX inspection & automation bridge for tests and agents.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.__PIXO_EDITOR__ = {
      getState: () => ({
        loaded: Boolean(zip),
        packageTitle: manifestData?.title || null,
        initialZones: manifestData?.initialZones || [],
        activeTool,
        activeTabId,
        openTabs: tabsRef.current.map(t => ({
          id: t.id,
          label: t.label,
          dirty: dirtyPaths.includes(t.id),
        })),
        dirtyPaths,
        validationReport,
        assetCount: catalogWithSync.total,
      }),
      selectTool: toolId => handleRailToolSelect(toolId),
      openAsset: path => {
        const entry = findEntryByPath(path);
        if (entry && openFileRef.current) {
          openFileRef.current(entry);
          return true;
        }
        return false;
      },
      validate: () => validatePackage(),
    };
    return () => {
      delete window.__PIXO_EDITOR__;
    };
  }, [
    zip,
    manifestData,
    activeTool,
    activeTabId,
    dirtyPaths,
    validationReport,
    catalogWithSync.total,
    handleRailToolSelect,
    findEntryByPath,
    validatePackage,
  ]);

  // Create a new file using the in-app NewFileDialog.
  const handleAssetAdd = useCallback(() => {
    if (!zip) {
      toast('Load or create a package first, then add files.');
      return;
    }
    setNewFileDialogOpen(true);
  }, [zip, toast]);

  const handleLoadTemplate = useCallback(
    async template => {
      if (dirtyPathsRef.current.length > 0) {
        const ok = await confirm(
          `You have ${dirtyPathsRef.current.length} unsaved file(s). Load "${template.name}" and discard unsaved changes?`
        );
        if (!ok) return;
      }
      try {
        const fs = zipService.createZipFileSystem();
        const files = template.files || {};
        const ensureDir = (root, segments) => {
          let node = root;
          for (const seg of segments) {
            if (!seg) continue;
            let child = node.children?.find(c => c.directory && c.name === seg);
            if (!child) {
              child = node.addDirectory(seg);
            }
            node = child;
          }
          return node;
        };
        const findNested = (root, targetPath) => {
          const parts = targetPath.split('/').filter(Boolean);
          let node = root;
          for (let i = 0; i < parts.length; i++) {
            const seg = parts[i];
            const isLast = i === parts.length - 1;
            const child = node.children?.find(c =>
              isLast ? !c.directory && c.name === seg : c.directory && c.name === seg
            );
            if (!child) return null;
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
        setTabs([]);
        setActiveTabId(null);
        setStoreDirtyPaths([]);
        setDirectDirtyPaths([]);
        setZip(fs);
        toast(`Loaded template: ${template.name}`);
        setTimeout(() => {
          const firstMap =
            Object.keys(files).find(p => p.startsWith('maps/') && p.endsWith('/map.json')) ||
            Object.keys(files).find(p => p.includes('map') && p.endsWith('.json'));
          if (firstMap) {
            const entry =
              findNested(fs.root, firstMap) ||
              fs.root.children.find(c => c.name === firstMap || firstMap.endsWith(c.name));
            if (entry && openFileRef.current) openFileRef.current(entry);
          }
        }, 150);
      } catch (err) {
        toast(`Failed to load template: ${err.message}`);
      }
    },
    [confirm, toast]
  );

  const handleCreateBlankProject = useCallback(() => {
    // Reuse the starter's valid tileset + textures, but clear the stage so
    // "New empty project" is actually empty (only the player avatar remains).
    const starter = templatesData?.templates?.find(t => t.id === 'blank');
    const starterMapPath = starter
      ? Object.keys(starter.files || {}).find(p => p.startsWith('maps/') && p.endsWith('/map.json'))
      : null;
    if (starter && starterMapPath) {
      const files = { ...starter.files };
      const map = JSON.parse(JSON.stringify(files[starterMapPath]));
      map.sprites = (map.sprites || []).filter(s => s.bindCamera);
      map.portals = [];
      map.lights = [];
      map.objects = [];
      files[starterMapPath] = map;
      const cellsPath = starterMapPath.replace(/map\.json$/, 'cells.json');
      const prevCells = files[cellsPath];
      const h = Array.isArray(prevCells) ? prevCells.length : map.bounds?.[3] || 10;
      const w = Array.isArray(prevCells?.[0]) ? prevCells[0].length : map.bounds?.[2] || 10;
      files[cellsPath] = Array.from({ length: h }, () => Array(w).fill('FLOOR'));
      handleLoadTemplate({ ...starter, id: 'blank-workspace', name: 'Empty Zone', files });
      return;
    }
    const floorRow = Array(10).fill('FLOOR');
    const blank = {
      name: 'Blank Project',
      files: {
        'manifest.json': {
          title: 'My First World',
          version: '1.0.0',
          description: 'A new PixoSpritz game',
          author: '',
          format: 'spritz',
          formatVersion: '1.1.0',
          initialZones: ['main'],
          maps: ['main'],
          modes: ['explore'],
          tilesets: ['default'],
          scripts: ['scripts/main.pxs'],
          cutscenes: ['cutscenes/intro.pxc'],
        },
        'tilesets/default/tileset.json': {
          name: 'default',
          tileSize: 16,
          sheetSize: [64, 64],
          textures: {
            FLOOR: [0, 0],
            WALL: [1, 0],
          },
        },
        'tilesets/default/geometry.json': {
          FLAT: {
            vertices: [
              [
                [0, 0, 0],
                [1, 0, 0],
                [1, 1, 0],
              ],
              [
                [0, 0, 0],
                [1, 1, 0],
                [0, 1, 0],
              ],
            ],
            surfaces: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
              ],
              [
                [0, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
          BLOCK: {
            vertices: [
              [
                [0, 0, 1],
                [1, 0, 1],
                [1, 1, 1],
              ],
              [
                [0, 0, 1],
                [1, 1, 1],
                [0, 1, 1],
              ],
            ],
            surfaces: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
              ],
              [
                [0, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
        },
        'tilesets/default/tiles.json': {
          FLOOR: ['FLAT', 'FLOOR', 0],
          WALL: ['BLOCK', 'WALL', 0],
        },
        'maps/main/map.json': {
          id: 'main',
          name: 'Main Map',
          bounds: [0, 0, 10, 10],
          mode: 'explore',
          tileset: 'default',
          sprites: [],
          portals: [],
          lights: [],
          objects: [],
        },
        'maps/main/cells.json': Array.from({ length: 10 }, () => [...floorRow]),
        'modes/explore/setup.pxs':
          '-- Explore mode setup\nfunction onStart()\n  pixos.set_flag("started", true)\nend\n',
        'modes/explore/update.pxs':
          '-- Explore mode per-frame update\nfunction onUpdate(dt)\nend\n',
        'menus.json': {
          menus: {
            pause: {
              title: 'Paused',
              items: [
                { id: 'resume', label: 'Resume', action: 'close_menu' },
                { id: 'save', label: 'Save Game', action: 'save_game' },
              ],
            },
          },
        },
        'cutscenes/intro.pxc': '# Intro Cutscene\nHERO: Ready to explore this world!\n',
        'scripts/main.pxs':
          '-- Main game script\nfunction onStart()\n  print("Game started!")\nend\n',
      },
    };
    handleLoadTemplate(blank);
  }, [handleLoadTemplate]);

  const handleRailToolSelectRef = useRef(handleRailToolSelect);
  handleRailToolSelectRef.current = handleRailToolSelect;
  handleAssetSelectRef.current = handleAssetSelect;

  // Delete the currently selected asset (active tab) with preventive reference check.
  const handleAssetDelete = useCallback(async () => {
    const targetId = activeTabId;
    if (!targetId) {
      toast('Select an asset first.');
      return;
    }
    const entry = findEntryByPath(targetId);
    if (!entry) {
      toast('Selected asset not found.');
      return;
    }
    const catalogItem = catalogWithSync.byPath.get(targetId);
    const refs = (catalogItem?.referencedBy || []).map(r => r.label || r.path);
    const refWarning =
      refs.length > 0
        ? ` Warning: Referenced by ${refs.slice(0, 4).join(', ')}${refs.length > 4 ? ` (+${refs.length - 4} more)` : ''}. Deleting this may break those assets.`
        : '';
    const ok = await confirm(`Delete ${entry.name}? This cannot be undone.${refWarning}`);
    if (!ok) return;
    try {
      await zip.remove(entry);
      setZip(Object.assign(Object.create(Object.getPrototypeOf(zip)), zip));
      // Close the tab if it was open
      setTabs(prev => prev.filter(t => t.id !== targetId));
      if (activeTabId === targetId) {
        setActiveTabId(prev => {
          const remaining = tabsRef.current.filter(t => t.id !== targetId);
          return remaining.length ? remaining[remaining.length - 1].id : null;
        });
      }
      toast(`Deleted ${entry.name}`);
    } catch (err) {
      toast(`Failed to delete: ${err.message}`);
    }
  }, [activeTabId, findEntryByPath, catalogWithSync, confirm, zip, toast]);

  const hasContent = tabs.length > 0;
  const activeTab = tabs.find(t => t.id === activeTabId) || null;
  const errorCount = validationReport?.errors?.length ?? 0;
  const warningCount = validationReport?.warnings?.length ?? 0;
  const activeTabLabel = activeTab?.label || 'Choose an asset from the sidebar';

  // Data derived from the currently opened map tab, shared with project tools.
  const mapData = activeMapData || {};
  const mapPortals = (mapData.sprites || [])
    .filter(s => (Array.isArray(s.zones) && s.zones.length > 0) || s.targetUri || s.url)
    .map(s => ({
      id: s.id,
      x: typeof s.pos === 'number' ? s.pos : (s.pos?.[0] ?? 0),
      y: typeof s.pos === 'number' ? 0 : (s.pos?.[1] ?? 0),
      z: typeof s.pos === 'number' ? 0 : (s.pos?.[2] ?? 0),
      targetMap: Array.isArray(s.zones) ? s.zones[0] || null : null,
      targetPortal: s.targetPortal || null,
      targetUri: s.targetUri || s.url || null,
    }));
  // Light schema bridge. The map renderer/engine store colors as 0-255 with
  // `density`; the LightEditor works in 0-1 colors with `intensity`/`radius`.
  // Without this adapter a light created in one tool renders wrong in the
  // other.
  const toLightEditor = light => {
    const source = light && typeof light === 'object' ? light : {};
    return {
      ...source,
      color: Array.isArray(source.color)
        ? source.color.map(v => (Number(v) > 1 ? Number(v) / 255 : Number(v)))
        : [1, 1, 1],
      intensity:
        typeof source.intensity === 'number'
          ? source.intensity
          : typeof source.density === 'number'
            ? source.density
            : 1,
      radius: typeof source.radius === 'number' ? source.radius : 10,
    };
  };
  const toMapLight = (light, baseLight = null) => {
    const { intensity, ...rest } = light || {};
    const merged = { ...(baseLight || {}), ...rest };
    let color = merged.color;
    if (Array.isArray(light?.color)) {
      color = light.color.map(v => Math.round(Number(v) <= 1 ? Number(v) * 255 : Number(v)));
    } else if (!Array.isArray(color)) {
      color = [255, 255, 255];
    }
    return {
      ...merged,
      color,
      density:
        typeof intensity === 'number'
          ? intensity
          : typeof merged.density === 'number'
            ? merged.density
            : 1,
    };
  };
  const mapLights = Array.isArray(mapData.lights) ? mapData.lights : [];
  const mapMenu = mapData.menu || null;
  const mapObjects = Array.isArray(mapData.objects) ? mapData.objects : [];

  const selectedAsset = catalogWithSync.byPath.get(activeTabId);
  const validationIssues = useMemo(() => validationReport?.issues || [], [validationReport]);
  const issuesByPath = useMemo(() => {
    const map = new Map();
    for (const issue of validationIssues) {
      const p = issue?.path;
      if (!p) continue;
      const list = map.get(p) || [];
      list.push(issue);
      map.set(p, list);
    }
    return map;
  }, [validationIssues]);
  const thumbnails = useMemo(() => {
    const map = new Map();
    for (const a of assets) {
      if (a?.path && a?.uri) map.set(a.path, a.uri);
    }
    return map;
  }, [assets]);

  return (
    <>
      <EditorShell
        project={{
          zip,
          manifest: manifestData,
          dirtyPaths,
          errorCount,
          warningCount,
          validationIssues,
          issuesByPath,
          thumbnails,
          validationState: validationReport ? 'complete' : 'pending',
          selectedAssetId: selectedAsset?.path || null,
          selectedAsset,
          assetCategories: catalogWithSync.categories,
          recentPaths: recentAssets,
          cartridgeBytes,
        }}
        onSave={() => {
          // Save the active document, or the first dirty document when the
          // active tab is an overview/preview with nothing to save.
          const active = tabs.find(t => t.id === activeTabId);
          const dirty = dirtyPathsRef.current;
          const target =
            active && dirty.includes(active.id) ? active : tabs.find(t => dirty.includes(t.id));
          if (!target) {
            toast.info('No unsaved changes to save');
            return;
          }
          document.dispatchEvent(
            new CustomEvent('px:shell-save', {
              detail: { tabId: target.id },
            })
          );
        }}
        onSaveAll={handleSaveAll}
        autosaveEnabled={autosaveEnabled}
        onToggleAutosave={handleToggleAutosave}
        onUndo={() => bus.undo()}
        onRedo={() => bus.redo()}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        onOpenAsText={path => {
          const entry = findEntryByPath(path);
          if (entry) renderScriptEditor(entry, 'json');
        }}
        onExport={async () => {
          await flushDirtySaves();
          setExportDialogOpen(true);
        }}
        onOpenPackage={() => zipFileInputRef.current?.click()}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onConsoleExecute={cmd => {
          const input = cmd.trim();
          consoleState.info(`> ${input}`);
          if (input === 'help') {
            consoleState.info(
              'Studio diagnostic commands: help, clear, state(), tabs(), assets(), manifest(), problems(), validate()'
            );
          } else if (input === 'clear') {
            consoleState.clear();
          } else if (input === 'state()') {
            consoleState.info(
              JSON.stringify({
                package: manifestData?.title || null,
                activeTabId,
                dirtyCount: dirtyPaths.length,
                errors: errorCount,
                warnings: warningCount,
              })
            );
          } else if (input === 'tabs()') {
            consoleState.info(tabs.map(tab => tab.id).join('\n') || 'No open documents');
          } else if (input === 'assets()') {
            const paths = Array.from(assetCatalog.byPath.keys()).sort();
            consoleState.info(
              paths.length ? `${paths.length} asset(s):\n${paths.join('\n')}` : 'No package loaded.'
            );
          } else if (input === 'manifest()') {
            consoleState.info(
              manifestData ? JSON.stringify(manifestData, null, 2) : 'No manifest loaded.'
            );
          } else if (input === 'problems()') {
            consoleState.info(
              validationIssues.length
                ? validationIssues
                    .map(
                      issue =>
                        `[${issue.severity || 'issue'}] ${issue.path || 'package'}: ${issue.message}`
                    )
                    .join('\n')
                : 'No package or linkage issues detected.'
            );
          } else if (input === 'validate()') {
            validatePackage();
            consoleState.info('Package validation triggered.');
          } else {
            consoleState.warn(
              `Unknown command: ${input}. Type "help" for available Studio diagnostic commands.`
            );
          }
        }}
        onOpenSkyboxEditor={() => handleRailToolSelect('skybox-editor')}
        onOpenShortcutHelp={() => setShortcutsOpen(true)}
        onOpenGettingStarted={() => setHelpHubOpen(true)}
        onOpenWorld={openOverviewTab}
        onOpenSettings={() => setProjectSettingsOpen(true)}
        onOpenHudStudio={() => handleRailToolSelectRef.current?.('hud-editor')}
        onPlay={async () => {
          await flushDirtySaves();
          if (errorCount > 0) {
            toast.warning(`Package has ${errorCount} validation error(s) — check Problems dock.`);
          }
          const mapId = activeTabId?.includes('maps/') ? activeTabId.split('/')[1] : null;
          setActiveSceneMapId(mapId || manifestData?.initialZones?.[0] || 'battle');
          setActiveSceneModeId(null);
          setSceneTestScope('scene');
          setSceneTestOpen(true);
        }}
        onPlayGame={async () => {
          await flushDirtySaves();
          setActiveSceneMapId(null);
          setActiveSceneModeId(null);
          setSceneTestScope('game');
          setSceneTestOpen(true);
        }}
        onToolChange={handleRailToolSelect}
        activeTool={activeTool}
        perspective={perspective}
        onSelectPerspective={handleSelectPerspective}
        toolOwnsInspector={TOOLS_WITH_OWN_INSPECTOR.has(activeTool)}
        assetsOpen={assetsOpen}
        onToggleAssets={nextOpen =>
          setAssetsOpen(current => (typeof nextOpen === 'boolean' ? nextOpen : !current))
        }
        onAssetSelect={handleAssetSelect}
        onAssetLink={handleAssetLink}
        onAssetAdd={handleAssetAdd}
        onAssetImport={() => assetFileInputRef.current?.click()}
        onAssetDelete={handleAssetDelete}
        onAssetsDropFiles={handleAssetsDropFiles}
        consoleState={consoleState}
        activeTabLabel={activeTabLabel}
        tabs={tabs.map(t => ({ id: t.id, label: t.label, kind: t.kind }))}
        activeTabId={activeTabId}
        onSelectTab={setActiveTabId}
        onCloseTab={closeTab}
        onValidate={validatePackage}
        showConsole={showConsole}
        onToggleConsole={nextOpen =>
          setShowConsole(current => (typeof nextOpen === 'boolean' ? nextOpen : !current))
        }
      >
        {zip && recoveryInfo?.hasRecovery && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '6px 14px',
              background: 'rgba(251, 191, 36, 0.14)',
              borderBottom: '1px solid rgba(251, 191, 36, 0.4)',
              fontSize: 12,
              color: 'var(--color-text-primary, #e2e8f0)',
            }}
          >
            <span>
              <strong>Unsaved session detected:</strong> {recoveryInfo.batches?.length || 1}{' '}
              uncommitted edit batch(es) recorded in the recovery journal.
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={async () => {
                  const batches = recoveryInfo.batches || [];
                  let restoredFiles = 0;
                  const touchedDocs = new Set();
                  for (const batch of batches) {
                    if (Array.isArray(batch?.documents)) {
                      for (const doc of batch.documents) touchedDocs.add(doc);
                    }
                    if (batch?.payload?.files && typeof batch.payload.files === 'object') {
                      for (const [filePath, content] of Object.entries(batch.payload.files)) {
                        await writeFile(filePath, content);
                        restoredFiles += 1;
                      }
                    }
                  }
                  if (restoredFiles > 0) {
                    refreshPackageView();
                    await buildAssetList(zip);
                    toast.success(`Restored ${restoredFiles} file(s) from recovery journal.`);
                  } else if (touchedDocs.size > 0) {
                    for (const docPath of touchedDocs) {
                      handleAssetSelect(docPath);
                    }
                    toast.info(
                      `Re-opened ${touchedDocs.size} previously edited document(s) from the recovery journal.`
                    );
                  } else {
                    toast.info('Recovery journal inspected — no file snapshots to replay.');
                  }
                  await dismissRecovery();
                }}
                style={{
                  background: 'rgba(251, 191, 36, 0.25)',
                  border: '1px solid rgba(251, 191, 36, 0.7)',
                  borderRadius: 4,
                  color: 'inherit',
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 8px',
                  cursor: 'pointer',
                }}
              >
                Restore
              </button>
              <button
                type="button"
                onClick={dismissRecovery}
                style={{
                  background: 'transparent',
                  border: '1px solid rgba(251, 191, 36, 0.5)',
                  borderRadius: 4,
                  color: 'inherit',
                  fontSize: 11,
                  padding: '2px 8px',
                  cursor: 'pointer',
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {zip && remixSource && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '6px 14px',
              background: 'rgba(56, 189, 248, 0.12)',
              borderBottom: '1px solid rgba(56, 189, 248, 0.35)',
              fontSize: 12,
              color: 'var(--color-text-primary, #e2e8f0)',
            }}
          >
            <span>
              <strong>Remixing {manifestData?.title || remixSource}:</strong> Changes are yours —
              export anytime to create your own <code>.pxz</code> cartridge.
            </span>
            <button
              type="button"
              onClick={() => setRemixSource(null)}
              aria-label="Dismiss remix banner"
              style={{
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
                fontSize: 14,
                padding: '0 4px',
              }}
            >
              ×
            </button>
          </div>
        )}
        {hasContent ? (
          <Suspense fallback={<div className="editor-tool-loading">Loading tool…</div>}>
            {tabs.map(tab => (
              <div
                key={tab.id}
                className="editor-tabpanel"
                hidden={tab.id !== activeTabId}
                role="tabpanel"
                id={`editor-panel-${encodeURIComponent(tab.id)}`}
                aria-labelledby={`editor-tab-${encodeURIComponent(tab.id)}`}
              >
                <ErrorBoundary toolName={tab.label} onReset={() => closeTab(tab.id)}>
                  {tab.element}
                </ErrorBoundary>
              </div>
            ))}
          </Suspense>
        ) : (
          <div className="editor-empty-state">
            <div
              className="editor-empty-state__eyebrow"
              style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
            >
              <span>PACKAGE WORKBENCH</span>
              <button
                type="button"
                onClick={() => {
                  setCreatorGateReason('');
                  setCreatorGateOpen(true);
                }}
                style={{
                  background: creatorSession?.user
                    ? 'rgba(78, 205, 196, 0.16)'
                    : 'rgba(255, 107, 157, 0.14)',
                  border: creatorSession?.user
                    ? '1px solid rgba(78, 205, 196, 0.45)'
                    : '1px solid rgba(255, 107, 157, 0.45)',
                  color: 'inherit',
                  borderRadius: 999,
                  padding: '2px 10px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {creatorSession?.user
                  ? `Creator: @${creatorSession.user.username || creatorSession.user.displayName}`
                  : demoModeBadge
                    ? 'Public Demo Mode · Sign In for Full Studio'
                    : 'Sign In to Creator Account'}
              </button>
            </div>
            <h2 className="editor-empty-state__title">Start with a world.</h2>
            <p className="editor-empty-state__desc">
              Play a finished cartridge, or make your own from a template. Everything is
              local-first: your worlds stay on your machine until you choose to share them.
            </p>
            <div className="editor-start-hero">
              <button
                type="button"
                className="editor-start-card editor-start-card--primary"
                onClick={handleLoadEmberfallHavenDemo}
              >
                <span className="editor-start-card__kicker">Play a world</span>
                <strong>Emberfall Haven</strong>
                <span>
                  The flagship HD-2D vertical slice. Explore a finished world before you build one.
                </span>
              </button>
              <button
                type="button"
                className="editor-start-card"
                onClick={() => setStartIntent('make')}
              >
                <span className="editor-start-card__kicker">Make a world</span>
                <strong>Start from a template</strong>
                <span>Pick a goal-shaped starter and make it yours. No setup, no install.</span>
              </button>
            </div>
            <div className="editor-empty-state__secondary">
              <button
                type="button"
                className="editor-empty-state__textbtn"
                onClick={() => zipFileInputRef.current?.click()}
              >
                Open a .pxz package
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                className="editor-empty-state__textbtn"
                onClick={() => setShowMoreStart(v => !v)}
                aria-expanded={showMoreStart}
              >
                {showMoreStart ? 'Fewer ways to start' : 'More ways to start'}
              </button>
            </div>
            {showMoreStart && (
              <div className="editor-empty-state__more">
                <UIButton variant="secondary" size="md" onClick={handleLoadSkywardCitadelDemo}>
                  Skyward Citadel (platformer)
                </UIButton>
                <UIButton variant="secondary" size="md" onClick={handleLoadVerdantSanctumDemo}>
                  Verdant Sanctum (tactical)
                </UIButton>
                <UIButton variant="secondary" size="md" onClick={handleLoadAetherChroniclesDemo}>
                  Aether Chronicles (HD-2D)
                </UIButton>
                <UIButton variant="secondary" size="md" onClick={handleLoadLanternPlazaDemo}>
                  Lantern Plaza (multiplayer)
                </UIButton>
                <UIButton variant="secondary" size="md" onClick={handleLoadElementalTrialsDemo}>
                  The Elemental Trials (starter)
                </UIButton>
                <UIButton variant="ghost" size="md" onClick={handleCreateBlankProject}>
                  New empty project
                </UIButton>
                <UIButton
                  variant="ghost"
                  size="md"
                  onClick={() => {
                    setAvatarViewerData(null);
                    setAvatarViewerOpen(true);
                  }}
                >
                  Inspect a .pxa avatar
                </UIButton>
              </div>
            )}
            <div className="editor-empty-state__loop" aria-label="PixoSpritz workflow">
              <div className="editor-empty-state__loop-step">
                <span className="editor-empty-state__loop-num">01 · World</span>
                <strong>Paint &amp; Link Maps</strong>
                <span>Build 2.5D zones and connect doorways in the World Graph.</span>
              </div>
              <div className="editor-empty-state__loop-step">
                <span className="editor-empty-state__loop-num">02 · Craft</span>
                <strong>Sprites &amp; Tilesets</strong>
                <span>Slice 8-direction animations and compose 3D tile blocks.</span>
              </div>
              <div className="editor-empty-state__loop-step">
                <span className="editor-empty-state__loop-num">03 · Direct</span>
                <strong>Scripts &amp; Cutscenes</strong>
                <span>Wire NPC hooks in PixoScript and stage dialogue in SpritzCut.</span>
              </div>
              <div className="editor-empty-state__loop-step">
                <span className="editor-empty-state__loop-num">04 · Ship</span>
                <strong>Playtest &amp; Export</strong>
                <span>Test live with Ctrl+T and export a single .pxz package.</span>
              </div>
            </div>
            {startIntent === 'make' && (
              <div className="editor-empty-state__quickstart">
                <h3 className="editor-empty-state__quickstart-title">Choose a starting point</h3>
                <div className="editor-quickstart-grid">
                  {templatesData.templates.map(t => (
                    <button
                      type="button"
                      key={t.id}
                      className="editor-quickstart-card"
                      onClick={() => handleLoadTemplate(t)}
                    >
                      <div className="editor-quickstart-card__title">
                        <span className="editor-quickstart-card__icon" aria-hidden="true">
                          {t.icon || '📄'}
                        </span>
                        <span>{t.name}</span>
                        {t.difficulty && (
                          <span className="editor-quickstart-card__level">{t.difficulty}</span>
                        )}
                      </div>
                      <p className="editor-quickstart-card__desc">{t.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </EditorShell>
      <input
        ref={zipFileInputRef}
        type="file"
        accept=".zip,.pxz,.pxa,.pxpack"
        hidden
        tabIndex={-1}
        aria-label="Open a PixoSpritz package"
        onChange={handlePackageFileInputChange}
      />
      <input
        ref={assetFileInputRef}
        type="file"
        multiple
        hidden
        tabIndex={-1}
        aria-label="Import package assets"
        onChange={handleAssetFileInputChange}
      />
      <ConfirmDialog />
      <HelpHub
        open={helpHubOpen}
        onClose={() => setHelpHubOpen(false)}
        onOpenTour={() => {
          setHelpHubOpen(false);
          setShowWizard(true);
        }}
        onOpenShortcuts={() => {
          setHelpHubOpen(false);
          setShortcutsOpen(true);
        }}
        onOpenDocs={() => window.open('https://pixospritz.com/docs.html', '_blank', 'noopener')}
        onResetQuest={resetQuest}
      />
      {zip && (
        <FirstCartridgeQuest
          quest={quest}
          onDismiss={dismissQuest}
          onReset={resetQuest}
          onAction={stepId => {
            const activeMapMatch = (activeMapPathRef.current || '').match(
              /(?:^|\/)maps\/([^/]+)\//
            );
            const defaultMapId =
              activeMapMatch?.[1] ||
              manifestDataRef.current?.initialZones?.[0] ||
              manifestDataRef.current?.maps?.[0] ||
              '';
            if (stepId === 'openedMap') {
              handleRailToolSelect('map-editor');
            } else if (stepId === 'tested') {
              flushDirtySaves().then(() => {
                setActiveSceneMapId(null);
                setSceneTestScope('scene');
                setSceneTestOpen(true);
              });
            } else if (stepId === 'addedNpc') {
              setNewNpcContext(defaultMapId ? { mapId: defaultMapId } : null);
              setNewNpcDialogOpen(true);
            } else if (stepId === 'linkedPortal') {
              setNewPortalContext(defaultMapId ? { mapId: defaultMapId } : null);
              setNewPortalDialogOpen(true);
            } else if (stepId === 'exported') {
              flushDirtySaves().then(() => setExportDialogOpen(true));
            }
          }}
        />
      )}
      {showWizard && (
        <FirstTimeWizard
          onClose={handleWizardClose}
          onTryDemo={handleLoadVerdantSanctumDemo}
          onOpenPackage={() => zipFileInputRef.current?.click()}
          onCreateBlank={handleCreateBlankProject}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      )}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        zip={zip}
        readText={entry => getData(entry, true)}
        onSelectPath={(path, lineNumber) => {
          const entry = findEntryByPath(path);
          if (entry) openFile(entry, { lineNumber });
        }}
      />
      <ShortcutHelp open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {Boolean(pendingCloseTab) && (
        <Modal
          title="Unsaved changes"
          onClose={() => setPendingCloseTab(null)}
          modalStyle={{ width: 'min(100%, 420px)' }}
          footer={
            <>
              <UIButton variant="ghost" onClick={() => setPendingCloseTab(null)}>
                Keep editing
              </UIButton>
              <UIButton
                variant="danger"
                onClick={() => {
                  const target = pendingCloseTab;
                  setPendingCloseTab(null);
                  doCloseTab(target);
                }}
              >
                Close without saving
              </UIButton>
            </>
          }
        >
          <p
            style={{
              margin: 0,
              fontSize: '13px',
              color: 'var(--color-text-secondary)',
              lineHeight: 1.5,
            }}
          >
            “{tabs.find(t => t.id === pendingCloseTab)?.label || pendingCloseTab}” has unsaved
            changes. Closing now will lose them.
          </p>
        </Modal>
      )}
      <NewFileDialog
        open={newFileDialogOpen}
        initialTemplate={newFileInitialTemplate}
        onClose={() => {
          setNewFileDialogOpen(false);
          setNewFileInitialTemplate('pxs');
        }}
        onCreate={handleCreateFileFromDialog}
        onImportFiles={handleImportFilesToFolder}
      />
      <NewNpcIntentDialog
        open={newNpcDialogOpen}
        onClose={() => {
          setNewNpcDialogOpen(false);
          setNewNpcContext(null);
        }}
        onSubmit={handleExecuteNewNpc}
        existingSprites={availableNpcSprites}
        imageAssets={availableNpcImageAssets}
        maps={availableNpcMaps}
        initialContext={newNpcContext}
      />
      <NewRoomIntentDialog
        open={newRoomDialogOpen}
        onClose={() => {
          setNewRoomDialogOpen(false);
          setNewRoomContext(null);
        }}
        onSubmit={handleExecuteNewRoom}
        existingMaps={availableNpcMaps}
        availableTilesets={availableRoomTilesets}
        initialContext={newRoomContext}
      />
      <NewPortalIntentDialog
        open={newPortalDialogOpen}
        onClose={() => {
          setNewPortalDialogOpen(false);
          setNewPortalContext(null);
        }}
        onSubmit={handleExecuteNewPortal}
        maps={availableNpcMaps}
        initialContext={newPortalContext}
      />
      <NewQuestIntentDialog
        open={newQuestDialogOpen}
        onClose={() => setNewQuestDialogOpen(false)}
        onSubmit={handleExecuteNewQuest}
      />
      <ExportDialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        zip={zip}
        repository={toolCore?.repository}
        errorCount={errorCount}
        warningCount={warningCount}
        dirtyCount={dirtyPaths.length}
        onNavigateFile={path => handleAssetSelect(path)}
        onExportPack={() => setPackExportOpen(true)}
        defaultFileName={
          manifestData?.title?.toLowerCase().replace(/\s+/g, '-') || 'pixospritz-game'
        }
      />
      <PackExportDialog
        open={packExportOpen}
        onClose={() => setPackExportOpen(false)}
        zip={zip}
        repository={toolCore?.repository}
        manifestData={manifestData}
      />
      <CreatorAccountGate
        open={creatorGateOpen}
        reason={creatorGateReason}
        onClose={() => setCreatorGateOpen(false)}
        onSessionChange={next => setCreatorSession(next)}
        onContinueDemo={() => toast.info('Continuing in Public Demo Mode')}
      />
      <TriggerReferenceDrawer
        open={triggerDrawerOpen}
        zip={zip}
        onClose={() => setTriggerDrawerOpen(false)}
        onOpenFile={path => handleAssetSelect(path)}
      />
      <AssetImportDialog
        open={assetImportOpen}
        initialFormat={assetImportInitialFormat}
        initialPack={initialPack}
        existingPaths={
          assetImportOpen && zip
            ? getZipEntries(zip)
                .filter(entry => !entry.directory)
                .map(entry => getEntryFullPath(entry))
                .filter(Boolean)
            : []
        }
        onClose={() => {
          setAssetImportOpen(false);
          setInitialPack(null);
          setAssetImportInitialFormat(null);
        }}
        onWriteFiles={async filesMap => {
          if (!zip) return;
          for (const [path, content] of Object.entries(filesMap || {})) {
            await writeFile(path, content);
          }
          refreshPackageView();
          await buildAssetList(zip);
        }}
        onManifestPatch={async patchFn => {
          if (!zip || !manifestData || typeof patchFn !== 'function') return;
          const patch = patchFn(manifestData);
          if (patch && typeof patch === 'object') {
            const next = { ...manifestData, ...patch };
            await writeFile('manifest.json', JSON.stringify(next, null, 2));
            setManifestData(next);
          }
        }}
        onOpenAsset={path => handleAssetSelect(path)}
      />
      {projectSettingsOpen && (
        <ProjectSettings
          manifest={manifestData || DEFAULT_PROJECT_MANIFEST}
          onSave={handleSaveManifest}
          onOpenHudStudio={() => handleRailToolSelect('hud-editor')}
          onOpenAvatarViewer={() => setAvatarViewerOpen(true)}
          onClose={() => setProjectSettingsOpen(false)}
        />
      )}
      {avatarViewerOpen && (
        <AvatarArchiveViewer
          projectManifest={manifestData || DEFAULT_PROJECT_MANIFEST}
          initialBytes={avatarViewerData?.bytes || null}
          initialFileName={avatarViewerData?.fileName || ''}
          onOpenSaveBindings={async () => {
            setAvatarViewerOpen(false);
            if (zip) {
              let entry = findEntryByPath('data/state-schema.json');
              if (!entry) {
                await writeFile('data/state-schema.json', '[]');
                refreshPackageView();
                entry = findEntryByPath('data/state-schema.json');
              }
              if (entry) openFileRef.current?.(entry);
            } else {
              handleRailToolSelect('rpg-database-editor');
            }
          }}
          onOpenByocSettings={() => {
            setAvatarViewerOpen(false);
            setProjectSettingsOpen(true);
          }}
          onClose={() => {
            setAvatarViewerOpen(false);
            setAvatarViewerData(null);
          }}
        />
      )}
      {portalEditorOpen && (
        <PortalEditor
          portals={mapPortals}
          availableMaps={manifestData?.maps || []}
          portalsByMap={portalsByMap}
          currentMapId={activeMapPath ? activeMapPath.split('/')[1] || null : null}
          onAdd={portal => {
            if (!zip || !activeMapPath) return;
            const mapData = stripMapSidecars(activeMapData);
            const targetUri = portal.targetUri || portal.url || null;
            const next = {
              ...mapData,
              sprites: [
                ...(mapData.sprites || []),
                {
                  id: portal.id,
                  type: 'furniture/portal',
                  pos: [portal.x, portal.y, portal.z],
                  zones: !targetUri && portal.targetMap ? [portal.targetMap] : [],
                  targetPortal: !targetUri ? portal.targetPortal || null : null,
                  ...(targetUri ? { targetUri } : {}),
                  facing: 'Down',
                },
              ],
            };
            return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
              setActiveMapData(next);
              bumpQuest('changed');
              bumpQuest('linkedPortal');
              setPortalEditorOpen(false);
              toast('Portal added');
            });
          }}
          onUpdate={(portalId, updates) => {
            if (!zip || !activeMapPath) return;
            const mapData = stripMapSidecars(activeMapData);
            const { x, y, z, targetMap, targetPortal, targetUri, url, ...restUpdates } =
              updates || {};
            const next = {
              ...mapData,
              sprites: (mapData.sprites || []).map(s => {
                if (s.id !== portalId) return s;
                const prevPos = Array.isArray(s.pos) ? s.pos : [0, 0, 0];
                const nextPos = [
                  x !== undefined ? x : (prevPos[0] ?? 0),
                  y !== undefined ? y : (prevPos[1] ?? 0),
                  z !== undefined ? z : (prevPos[2] ?? 0),
                ];
                const resolvedUri = targetUri !== undefined ? targetUri : url;
                const updated = {
                  ...s,
                  ...restUpdates,
                  pos: nextPos,
                  zones: targetMap !== undefined ? (targetMap ? [targetMap] : []) : s.zones,
                  targetPortal: targetPortal !== undefined ? targetPortal : s.targetPortal || null,
                };
                if (resolvedUri !== undefined) {
                  if (resolvedUri) updated.targetUri = resolvedUri;
                  else delete updated.targetUri;
                  delete updated.url;
                }
                return updated;
              }),
            };
            return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
              setActiveMapData(next);
              toast('Portal updated');
            });
          }}
          onDelete={portalId => {
            if (!zip || !activeMapPath) return;
            const mapData = stripMapSidecars(activeMapData);
            const next = {
              ...mapData,
              sprites: (mapData.sprites || []).filter(s => s.id !== portalId),
            };
            return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
              setActiveMapData(next);
              toast('Portal deleted');
            });
          }}
          onClose={() => setPortalEditorOpen(false)}
        />
      )}
      {behaviorEditorOpen &&
        (() => {
          const activeBehaviorObj =
            mapObjects.find(o => o?.id === selectedBehaviorObjectId) || mapObjects[0] || null;
          return (
            <BehaviorEditor
              object={activeBehaviorObj}
              objects={mapObjects}
              onSelectObject={setSelectedBehaviorObjectId}
              onSave={data => {
                if (!zip || !activeMapPath || !activeBehaviorObj) return;
                const mapData = stripMapSidecars(activeMapData);
                const next = {
                  ...mapData,
                  objects: (mapData.objects || []).map(o =>
                    o.id === activeBehaviorObj.id
                      ? { ...o, behaviors: data.behaviors, scripts: data.scripts }
                      : o
                  ),
                };
                return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
                  setActiveMapData(next);
                  setBehaviorEditorOpen(false);
                  toast('Behavior saved');
                });
              }}
              onClose={() => setBehaviorEditorOpen(false)}
            />
          );
        })()}
      {lightEditorOpen && (
        <LightEditor
          lights={mapLights.map(toLightEditor)}
          onAdd={light => {
            if (!zip || !activeMapPath) return;
            const mapData = stripMapSidecars(activeMapData);
            const next = { ...mapData, lights: [...(mapData.lights || []), toMapLight(light)] };
            return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
              setActiveMapData(next);
              setLightEditorOpen(false);
              toast('Light added');
            });
          }}
          onUpdate={(lightId, updates) => {
            if (!zip || !activeMapPath) return;
            const mapData = stripMapSidecars(activeMapData);
            const next = {
              ...mapData,
              lights: (mapData.lights || []).map(l =>
                l.id === lightId ? toMapLight(updates, l) : l
              ),
            };
            return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
              setActiveMapData(next);
              toast('Light updated');
            });
          }}
          onDelete={lightId => {
            if (!zip || !activeMapPath) return;
            const mapData = stripMapSidecars(activeMapData);
            const next = {
              ...mapData,
              lights: (mapData.lights || []).filter(l => l.id !== lightId),
            };
            return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
              setActiveMapData(next);
              toast('Light deleted');
            });
          }}
          onClose={() => setLightEditorOpen(false)}
        />
      )}
      {sceneTestOpen && (
        <SceneTest
          mapId={activeSceneMapId || manifestData?.initialZones?.[0] || 'battle'}
          mode={activeSceneModeId}
          zip={zip}
          scope={sceneTestScope}
          spawnOverride={sceneTestSpawnOverride}
          onClose={() => {
            setSceneTestOpen(false);
            setSceneTestSpawnOverride(null);
          }}
          onInspectTarget={target => {
            setSceneTestOpen(false);
            setSceneTestSpawnOverride(null);
            if (!target) return;
            if (target.kind === 'portal') {
              handleRailToolSelect('portal-editor');
              toast(`Inspecting portal: ${target.label}`);
              return;
            }
            const entry = target.path ? findEntryByPath(target.path) : null;
            if (entry) {
              openPackageAsset(target.path, entry);
              toast(`Inspecting ${target.label} (${target.path})`);
              return;
            }
            const mapPath = target.zoneId ? `maps/${target.zoneId}/map.json` : null;
            const mapFallback = mapPath ? findEntryByPath(mapPath) : null;
            if (mapFallback) {
              openPackageAsset(mapPath, mapFallback);
              toast(`Opened zone ${target.zoneId} for ${target.label}`);
            } else {
              toast(`Could not locate ${target.path || target.label} in this package.`);
            }
          }}
          onError={err => toast(`Scene test error: ${err.message}`)}
        />
      )}
      {menuEditorOpen && (
        <MenuEditor
          menu={mapMenu}
          theme={manifestData?.theme || null}
          onSaveTheme={nextTheme =>
            handleSaveManifest({ ...(manifestData || {}), theme: nextTheme })
          }
          onOpenHudStudio={() => {
            setMenuEditorOpen(false);
            handleRailToolSelect('hud-editor');
          }}
          onSave={menu => {
            if (!zip) return;
            if (activeMapPath) {
              const mapData = stripMapSidecars(activeMapData);
              const next = { ...mapData, menu };
              return writeFile(activeMapPath, JSON.stringify(next, null, 2)).then(() => {
                setActiveMapData(next);
                setMenuEditorOpen(false);
                toast('Menu saved');
              });
            }
            return writeFile('menus.json', JSON.stringify(menu, null, 2)).then(() => {
              refreshPackageView();
              setMenuEditorOpen(false);
              toast('Saved menus.json');
            });
          }}
          onClose={() => setMenuEditorOpen(false)}
        />
      )}
      {saveStatus.kind !== 'idle' && (
        <div
          className={`editor-save-status editor-save-status--${saveStatus.kind}`}
          role="status"
          aria-live="polite"
        >
          {saveStatus.message}
        </div>
      )}
    </>
  );
};

export default App;
