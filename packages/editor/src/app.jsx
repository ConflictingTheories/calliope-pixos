/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor App
 * Thin shell composition root for PixoSpritz Studio.
 * Orchestrates the five core controller hooks (useProjectLifecycle,
 * useWorkspaceTabs, useModalManager, usePlaytestSession, useExportPipeline)
 * along with validation, unified history, demo loading, intent actions,
 * tool openers, and shell commands.
 */

import { useState, useEffect, useCallback, useRef, useMemo, Suspense } from 'react';
import { ShellInspectorScope } from '@pixospritz/ui';
import { TOOLS_WITH_OWN_INSPECTOR } from './shell/perspectives.js';
import { commands } from './shell/commands/commands.js';
import { useSaveStatus } from './shell/saveStatus.js';
import { useProjectLifecycle } from './shared/hooks/useProjectLifecycle.js';
import { useWorkspaceTabs } from './shared/hooks/useWorkspaceTabs.js';
import { useModalManager } from './shared/hooks/useModalManager.js';
import { usePlaytestSession } from './shared/hooks/usePlaytestSession.js';
import { useExportPipeline } from './shared/hooks/useExportPipeline.js';
import { useProjectValidation } from './shared/hooks/useProjectValidation.js';
import { useDemoLoader } from './shared/hooks/useDemoLoader.js';
import { useUnifiedHistory } from './shared/hooks/useUnifiedHistory.js';
import { useIntentActions } from './shared/hooks/useIntentActions.js';
import { useToolOpeners } from './shell/useToolOpeners.jsx';
import { useShellCommands } from './shell/useShellCommands.js';
import { resolveMonacoLanguage } from './shared/monacoLanguages.js';
import { usePackageLoadOrientation } from './shell/usePackageLoadOrientation.js';
import { useConfirm } from './shared/hooks/useConfirm.jsx';
import { useToast } from './shared/components/Toast.jsx';
import { useConsole } from './tools/script-editor/ConsolePanel.jsx';
import { addLogListener, removeLogListener } from 'pixospritz-core/engine/utils/debugLogger.js';
import { readCreatorSession, isDemoQueryMode } from './project/CreatorAccountGate.jsx';
import { advanceQuest, emptyQuest, loadQuest, QUEST_KEY, saveQuest } from './onboarding/quest.js';
import EditorShell from './shell/EditorShell.jsx';
import WelcomeEmptyState from './shell/WelcomeEmptyState.jsx';
import EditorModals from './shell/EditorModals.jsx';
import ErrorBoundary from './shared/components/ErrorBoundary.jsx';
import './shell/EditorShell.css';
import './shell/tabs.css';

/**
 * @returns {JSX.Element}
 */
const App = () => {
  const toast = useToast();
  const { confirm, ConfirmDialog } = useConfirm();
  const consoleState = useConsole();
  const saveStatus = useSaveStatus();

  const zipFileInputRef = useRef(null);
  const assetFileInputRef = useRef(null);
  const openFileRef = useRef(null);
  const resetTabsRef = useRef(null);
  const sceneTestOpenRef = useRef(false);
  const pendingMapModeRef = useRef(null);

  useEffect(() => {
    document.documentElement.removeAttribute('app-loading');
  }, []);

  // Theme & creator session preferences (defaults to sunlit Sky-Prism light mode)
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('pixospritz_theme') || 'light';
    } catch {
      return 'light';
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

  const [creatorSession, setCreatorSession] = useState(() => readCreatorSession());
  const [demoModeBadge] = useState(() => isDemoQueryMode());

  // First-cartridge onboarding quest state
  const [quest, setQuest] = useState(() => loadQuest());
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

  // Hook up core engine logger to the Studio console panel
  useEffect(() => {
    const handleLog = msg => {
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

  // 1. Modal & panel visibility controller
  const modals = useModalManager();

  // 2. Project & ZIP lifecycle controller
  const lifecycle = useProjectLifecycle({
    toast,
    confirm,
    modals,
    sceneTestOpenRef,
    openFileRef,
    resetTabsRef,
  });

  // 3. Multi-document workspace tabs & perspective controller
  const workspace = useWorkspaceTabs({
    dirtyPathsRef: lifecycle.dirtyPathsRef,
    clearDirtyPath: lifecycle.clearDirtyPath,
    hasZip: Boolean(lifecycle.zip),
  });
  resetTabsRef.current = () => {
    workspace.setTabs([]);
    workspace.setActiveTabId(null);
  };

  // Unified preflight validation controller
  const { validationReport, validatePackage } = useProjectValidation({
    zip: lifecycle.zip,
    manifestData: lifecycle.manifestData,
    dirtyPaths: lifecycle.dirtyPaths,
  });
  const errorCount = validationReport?.errors?.length ?? 0;
  const warningCount = validationReport?.warnings?.length ?? 0;

  // 4. Live playtest session controller
  const playtest = usePlaytestSession({
    flushDirtySavesRef: lifecycle.flushDirtySavesRef,
    manifestDataRef: lifecycle.manifestDataRef,
    activeTabIdRef: workspace.activeTabIdRef,
    errorCount,
    toast,
    onSceneRendered: useCallback(() => bumpQuest('tested'), [bumpQuest]),
  });
  sceneTestOpenRef.current = playtest.sceneTestOpen;

  // 5. Cartridge & pack export pipeline controller
  const exportPipeline = useExportPipeline({
    flushDirtySaves: lifecycle.flushDirtySaves,
    onExported: useCallback(() => bumpQuest('exported'), [bumpQuest]),
  });

  // Cross-asset creator intent transactions (New NPC / Room / Portal / Quest)
  const intents = useIntentActions({
    zip: lifecycle.zip,
    manifestData: lifecycle.manifestData,
    manifestDataRef: lifecycle.manifestDataRef,
    setManifestData: lifecycle.setManifestData,
    assetCatalog: lifecycle.assetCatalog,
    activeMapPathRef: lifecycle.activeMapPathRef,
    setActiveMapData: lifecycle.setActiveMapData,
    pendingMapModeRef,
    findEntryByPath: lifecycle.findEntryByPath,
    getData: lifecycle.getData,
    writeFile: lifecycle.writeFile,
    refreshPackageView: lifecycle.refreshPackageView,
    openFileRef,
    bumpQuest,
    modals,
    toast,
  });

  // Unified tab-scoped undo/redo across active tool, CommandBus, and intent stack
  const unifiedHistory = useUnifiedHistory({
    bus: lifecycle.toolCore.bus,
    intentTx: intents.intentTxRef.current,
    activeTabId: workspace.activeTabId,
    onUndoIntent: () => intents.handleUndoLastIntentRef.current?.(),
    onRedoIntent: () => intents.handleRedoLastIntentRef.current?.(),
    commands,
    toast,
  });

  // Tool renderers, file openers, and rail tool routing
  const openers = useToolOpeners({
    lifecycle,
    workspace,
    modals,
    playtest,
    exportPipeline,
    pendingMapModeRef,
    openFileRef,
    toast,
    confirm,
  });

  const handleOpenFolderProjectRef = useRef(lifecycle.handleOpenFolderProject);
  handleOpenFolderProjectRef.current = lifecycle.handleOpenFolderProject;

  // Global command palette & keyboard shortcut registrations
  useShellCommands({
    modals,
    exportPipeline,
    playtest,
    sessionRef: lifecycle.sessionRef,
    activeMapPathRef: lifecycle.activeMapPathRef,
    manifestDataRef: lifecycle.manifestDataRef,
    activeTabIdRef: workspace.activeTabIdRef,
    dirtyPathsRef: lifecycle.dirtyPathsRef,
    flushDirtySavesRef: lifecycle.flushDirtySavesRef,
    handleRailToolSelectRef: openers.handleRailToolSelectRef,
    handleUndoLastIntentRef: intents.handleUndoLastIntentRef,
    handleRedoLastIntentRef: intents.handleRedoLastIntentRef,
    handleOpenFolderProjectRef,
    toast,
  });

  // Demo loader & boot query handler
  const { loadDemo, remixSource, setRemixSource } = useDemoLoader({
    handleLoadPackageFile: lifecycle.handleLoadPackageFile,
    toast,
    onPackLoaded: modals.openPackImport,
  });

  usePackageLoadOrientation({
    zip: lifecycle.zip,
    pending: lifecycle.pendingPackageOverview,
    onOpenOverview: openers.openOverviewTab,
    onComplete: () => lifecycle.setPendingPackageOverview(false),
    pendingTemplateOpen: lifecycle.pendingTemplateOpen,
    onClearPendingTemplate: () => lifecycle.setPendingTemplateOpen(null),
    findEntryByPath: lifecycle.findEntryByPath,
    onOpenFile: openers.openFile,
  });

  // Dispatch deferred map mode change once a newly opened map activates
  useEffect(() => {
    if (!lifecycle.activeMapPath || !pendingMapModeRef.current) return;
    const pending = pendingMapModeRef.current;
    pendingMapModeRef.current = null;
    const detail = typeof pending === 'string' ? { mode: pending } : pending;
    document.dispatchEvent(new CustomEvent('px:map-mode', { detail }));
  }, [lifecycle.activeMapPath]);

  // First-cartridge quest progress derived from live editor events
  useEffect(() => {
    if (workspace.tabs.some(t => /(^|\/)maps\/.*map\.json$/i.test(t.id))) {
      bumpQuest('openedMap');
    }
  }, [workspace.tabs, bumpQuest]);
  useEffect(() => {
    if (lifecycle.dirtyPaths.length) bumpQuest('changed');
  }, [lifecycle.dirtyPaths, bumpQuest]);

  // Surface save failures as toasts
  const lastSaveToastAt = useRef(0);
  useEffect(() => {
    if (saveStatus.kind === 'error' && saveStatus.at !== lastSaveToastAt.current) {
      lastSaveToastAt.current = saveStatus.at;
      toast.error(saveStatus.message || 'Save failed', { title: 'Save failed' });
    } else if (saveStatus.kind === 'saved' && saveStatus.at !== lastSaveToastAt.current) {
      lastSaveToastAt.current = saveStatus.at;
    }
  }, [saveStatus, toast]);

  // Stable AX/DX inspection & automation bridge for dev and test runs only
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const allowDebugBridge = Boolean(import.meta.env?.DEV || import.meta.env?.MODE === 'test');
    if (!allowDebugBridge) return undefined;
    window.__PIXO_EDITOR__ = {
      getState: () => ({
        loaded: Boolean(lifecycle.zip),
        packageTitle: lifecycle.manifestData?.title || null,
        initialZones: lifecycle.manifestData?.initialZones || [],
        activeTool: workspace.activeTool,
        activeTabId: workspace.activeTabId,
        openTabs: workspace.tabsRef.current.map(t => ({
          id: t.id,
          label: t.label,
          dirty: lifecycle.dirtyPaths.includes(t.id),
        })),
        dirtyPaths: lifecycle.dirtyPaths,
        validationReport,
        assetCount: lifecycle.catalogWithSync.total,
      }),
      selectTool: toolId => openers.handleRailToolSelect(toolId),
      openAsset: path => {
        const entry = lifecycle.findEntryByPath(path);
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
    lifecycle,
    workspace.activeTool,
    workspace.activeTabId,
    workspace.tabsRef,
    validationReport,
    openers,
    validatePackage,
  ]);

  const handlePackageFileInputChange = useCallback(
    e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) lifecycle.handleLoadPackageFile(file);
    },
    [lifecycle]
  );

  const handleAssetFileInputChange = useCallback(
    event => {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      if (files.length) lifecycle.handleAssetsDropFiles(files);
    },
    [lifecycle]
  );

  const handleAssetAdd = useCallback(() => {
    if (!lifecycle.zip) {
      toast('Load or create a package first, then add files.');
      return;
    }
    modals.setNewFileDialogOpen(true);
  }, [lifecycle.zip, modals, toast]);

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
    for (const a of lifecycle.assets) {
      if (a?.path && a?.uri) map.set(a.path, a.uri);
    }
    return map;
  }, [lifecycle.assets]);

  const hasContent = workspace.tabs.length > 0;
  const activeTab = workspace.tabs.find(t => t.id === workspace.activeTabId) || null;
  const activeTabLabel = activeTab?.label || 'Choose an asset from the sidebar';
  const lastSelectedAssetPathRef = useRef(null);
  const directSelectedAsset = lifecycle.catalogWithSync.byPath.get(workspace.activeTabId);
  if (directSelectedAsset) {
    lastSelectedAssetPathRef.current = directSelectedAsset.path;
  }
  const selectedAsset =
    directSelectedAsset ||
    (lastSelectedAssetPathRef.current
      ? lifecycle.catalogWithSync.byPath.get(lastSelectedAssetPathRef.current)
      : null);

  const handleConsoleExecute = useCallback(
    cmd => {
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
            package: lifecycle.manifestData?.title || null,
            activeTabId: workspace.activeTabId,
            dirtyCount: lifecycle.dirtyPaths.length,
            errors: errorCount,
            warnings: warningCount,
          })
        );
      } else if (input === 'tabs()') {
        consoleState.info(workspace.tabs.map(tab => tab.id).join('\n') || 'No open documents');
      } else if (input === 'assets()') {
        const paths = Array.from(lifecycle.assetCatalog.byPath.keys()).sort();
        consoleState.info(
          paths.length ? `${paths.length} asset(s):\n${paths.join('\n')}` : 'No package loaded.'
        );
      } else if (input === 'manifest()') {
        consoleState.info(
          lifecycle.manifestData
            ? JSON.stringify(lifecycle.manifestData, null, 2)
            : 'No manifest loaded.'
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
    },
    [
      consoleState,
      errorCount,
      lifecycle.assetCatalog.byPath,
      lifecycle.dirtyPaths.length,
      lifecycle.manifestData,
      validatePackage,
      validationIssues,
      warningCount,
      workspace.activeTabId,
      workspace.tabs,
    ]
  );

  return (
    <>
      <EditorShell
        project={{
          zip: lifecycle.zip,
          manifest: lifecycle.manifestData,
          dirtyPaths: lifecycle.dirtyPaths,
          errorCount,
          warningCount,
          validationIssues,
          issuesByPath,
          thumbnails,
          validationState: validationReport ? 'complete' : 'pending',
          selectedAssetId: selectedAsset?.path || null,
          selectedAsset,
          assetCategories: lifecycle.catalogWithSync.categories,
          recentPaths: workspace.recentAssets,
          cartridgeBytes: exportPipeline.cartridgeBytes,
          pocketProfile: validationReport?.hardwareCompatibility?.pocketProfile || null,
        }}
        onSave={async () => {
          const active = workspace.tabs.find(t => t.id === workspace.activeTabId);
          const dirty = lifecycle.dirtyPathsRef.current;
          const target =
            active && dirty.includes(active.id)
              ? active
              : workspace.tabs.find(t => dirty.includes(t.id));
          if (!target) {
            toast.info('No unsaved changes to save');
            return;
          }
          const detail = { tabId: target.id, promises: [] };
          document.dispatchEvent(new CustomEvent('px:shell-save', { detail }));
          if (detail.promises.length > 0) {
            await Promise.allSettled(detail.promises);
          }
        }}
        onSaveAll={lifecycle.handleSaveAll}
        autosaveEnabled={lifecycle.autosaveEnabled}
        onToggleAutosave={lifecycle.handleToggleAutosave}
        onUndo={() => void unifiedHistory.undo()}
        onRedo={() => void unifiedHistory.redo()}
        canUndo={unifiedHistory.canUndo}
        canRedo={unifiedHistory.canRedo}
        undoLabel={unifiedHistory.undoLabel}
        redoLabel={unifiedHistory.redoLabel}
        historyStacks={unifiedHistory.historyStacks}
        onUndoScope={source => void unifiedHistory.undoScope(source)}
        onRedoScope={source => void unifiedHistory.redoScope(source)}
        onOpenAsText={path => {
          const entry = lifecycle.findEntryByPath(path);
          if (entry) openers.renderScriptEditor(entry, resolveMonacoLanguage(path));
        }}
        onReadAssetText={lifecycle.readPackageText}
        onExport={() => void exportPipeline.openCartridgeExport()}
        onPublishPixoverse={() => void exportPipeline.openCartridgeExport()}
        onExportVerticalClip={() => {
          void playtest.playActiveScene();
          toast.info(
            'Playtest launched — use Clip & Share in the player bar to capture a 9:16 vertical clip.'
          );
        }}
        onOpenPackage={() => zipFileInputRef.current?.click()}
        onOpenAssetImport={() => modals.setAssetImportOpen(true)}
        onOpenTriggerDrawer={() => modals.setTriggerDrawerOpen(true)}
        onOpenCommandPalette={() => modals.setPaletteOpen(true)}
        onOpenGlobalSearch={() => modals.setGlobalSearchOpen(true)}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onConsoleExecute={handleConsoleExecute}
        onOpenSkyboxEditor={() => openers.handleRailToolSelect('skybox-editor')}
        onOpenShortcutHelp={() => modals.setShortcutsOpen(true)}
        onOpenGettingStarted={() => modals.setHelpHubOpen(true)}
        onOpenWorld={openers.openOverviewTab}
        onOpenSettings={() => modals.setProjectSettingsOpen(true)}
        onPlay={() => void playtest.playActiveScene()}
        onPlayGame={() => void playtest.playFullGame()}
        onToolChange={openers.handleRailToolSelect}
        onSelectWorkspace={openers.handleSelectWorkspace}
        activeTool={workspace.activeTool}
        toolOwnsInspector={TOOLS_WITH_OWN_INSPECTOR.has(workspace.activeTool)}
        assetsOpen={workspace.assetsOpen}
        onToggleAssets={nextOpen =>
          workspace.setAssetsOpen(current => (typeof nextOpen === 'boolean' ? nextOpen : !current))
        }
        onAssetSelect={openers.handleAssetSelect}
        onAssetLink={openers.handleAssetLink}
        onAssetAdd={handleAssetAdd}
        onAssetImport={() => assetFileInputRef.current?.click()}
        onAssetDelete={openers.handleAssetDelete}
        onAssetsDropFiles={lifecycle.handleAssetsDropFiles}
        consoleState={consoleState}
        activeTabLabel={activeTabLabel}
        tabs={workspace.tabs.map(t => ({ id: t.id, label: t.label, kind: t.kind }))}
        activeTabId={workspace.activeTabId}
        onSelectTab={workspace.setActiveTabId}
        onCloseTab={workspace.closeTab}
        onValidate={validatePackage}
        showConsole={modals.showConsole}
        onToggleConsole={nextOpen =>
          modals.setShowConsole(current => (typeof nextOpen === 'boolean' ? nextOpen : !current))
        }
      >
        {lifecycle.zip && lifecycle.recoveryInfo?.hasRecovery && (
          <div role="status" className="ps-recovery-banner">
            <span>
              <strong>Unsaved session detected:</strong>{' '}
              {lifecycle.recoveryInfo.batches?.length || 1} uncommitted edit batch(es) recorded in
              the recovery journal.
            </span>
            <div className="ps-row-sm">
              <button
                type="button"
                onClick={async () => {
                  const batches = lifecycle.recoveryInfo.batches || [];
                  let restoredFiles = 0;
                  const touchedDocs = new Set();
                  for (const batch of batches) {
                    if (Array.isArray(batch?.documents)) {
                      for (const doc of batch.documents) touchedDocs.add(doc);
                    }
                    if (batch?.payload?.files && typeof batch.payload.files === 'object') {
                      for (const [filePath, content] of Object.entries(batch.payload.files)) {
                        await lifecycle.writeFile(filePath, content);
                        restoredFiles += 1;
                      }
                    }
                  }
                  if (restoredFiles > 0) {
                    lifecycle.refreshPackageView();
                    await lifecycle.buildAssetList(lifecycle.zip);
                    toast.success(`Restored ${restoredFiles} file(s) from recovery journal.`);
                  } else if (touchedDocs.size > 0) {
                    for (const docPath of touchedDocs) openers.handleAssetSelect(docPath);
                    toast.info(
                      `Re-opened ${touchedDocs.size} previously edited document(s) from the recovery journal.`
                    );
                  } else {
                    toast.info('Recovery journal inspected — no file snapshots to replay.');
                  }
                  await lifecycle.dismissRecovery();
                }}
                className="ps-recovery-btn"
              >
                Restore
              </button>
              <button
                type="button"
                onClick={lifecycle.dismissRecovery}
                className="ps-recovery-btn ps-recovery-btn--ghost"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {lifecycle.zip && remixSource && (
          <div role="status" className="ps-remix-banner">
            <span>
              <strong>Remixing {lifecycle.manifestData?.title || remixSource}:</strong> Changes are
              yours — export anytime to create your own <code>.pxz</code> cartridge.
            </span>
            <button
              type="button"
              onClick={() => setRemixSource(null)}
              aria-label="Dismiss remix banner"
              className="ps-remix-dismiss"
            >
              ×
            </button>
          </div>
        )}
        {hasContent ? (
          workspace.tabs.map(tab => (
            <div
              key={tab.id}
              className="editor-tabpanel"
              hidden={tab.id !== workspace.activeTabId}
              role="tabpanel"
              id={`editor-panel-${encodeURIComponent(tab.id)}`}
              aria-labelledby={`editor-tab-${encodeURIComponent(tab.id)}`}
            >
              <ShellInspectorScope active={tab.id === workspace.activeTabId}>
                <ErrorBoundary toolName={tab.label} onReset={() => workspace.closeTab(tab.id)}>
                  <Suspense fallback={<div className="editor-tool-loading">Loading tool…</div>}>
                    {tab.element}
                  </Suspense>
                </ErrorBoundary>
              </ShellInspectorScope>
            </div>
          ))
        ) : (
          <WelcomeEmptyState
            creatorSession={creatorSession}
            demoModeBadge={demoModeBadge}
            modals={modals}
            loadDemo={loadDemo}
            zipFileInputRef={zipFileInputRef}
            handleCreateBlankProject={lifecycle.handleCreateBlankProject}
            handleLoadTemplate={lifecycle.handleLoadTemplate}
            handleOpenFolderProject={lifecycle.handleOpenFolderProject}
            folderProjectSupported={lifecycle.folderProjectSupported}
          />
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
      <EditorModals
        lifecycle={lifecycle}
        workspace={workspace}
        modals={modals}
        playtest={playtest}
        exportPipeline={exportPipeline}
        intents={intents}
        openers={openers}
        quest={quest}
        bumpQuest={bumpQuest}
        dismissQuest={dismissQuest}
        resetQuest={resetQuest}
        loadDemo={loadDemo}
        setCreatorSession={setCreatorSession}
        zipFileInputRef={zipFileInputRef}
        validationReport={validationReport}
        onRevalidate={validatePackage}
        errorCount={errorCount}
        warningCount={warningCount}
        saveStatus={saveStatus}
        toast={toast}
      />
    </>
  );
};

export default App;
