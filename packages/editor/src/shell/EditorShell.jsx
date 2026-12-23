/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – EditorShell Layout
 * Canonical PixoSpritz editing workspace:
 * • Left Icon Rail (vector tools) + Collapsible Asset Catalog (with thumbnails)
 * • Center Header + Document Tabs + Full-Bleed Tool Stage
 * • Right Context-Aware Inspector (preview, wiring, quick actions, issues)
 * • Bottom Tabbed Diagnostics Dock (Console + clickable Problems)
 * • Bottom Status Bar (save/autosave state, validation summary, quick toggles)
 */

import { useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Lightbulb, PanelLeft, PanelRight, Wrench } from 'lucide-react';
import { Button, ShellInspectorProvider, useShellInspector } from '@pixospritz/ui';
import { useToast } from '../shared/components/Toast.jsx';
import { useContextMenu } from '../shared/components/ContextMenu.jsx';
import { playSaveChime } from '../shared/utils/uiSfx.js';
import IconRail from './IconRail.jsx';
import AssetCatalog from './AssetCatalog.jsx';
import ResizablePanel from './ResizablePanel.jsx';
import ToolCoach from './ToolCoach.jsx';
import EditorShellHeader from './EditorShellHeader.jsx';
import EditorShellInspector from './EditorShellInspector.jsx';
import EditorDiagnosticsDock from './EditorDiagnosticsDock.jsx';
import EditorShellStatusBar from './EditorShellStatusBar.jsx';
import EditorTabContextMenu from './EditorTabContextMenu.jsx';
import {
  FORMAT_MODES,
  STUDIO_WORKSPACES,
  getDefaultToolForFormatMode,
  getFormatModeById,
  getWorkspaceForTool,
  getWorkspacesForFormatMode,
  isWorkspaceToolId,
  normalizeToolId,
} from './perspectives.js';
import { resolveToolForFile } from './toolRegistry.js';

/**
 * @param {{ children: React.ReactNode, className?: string, project: Record<string, any>, onSave: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function EditorShell(props) {
  return (
    <ShellInspectorProvider>
      <EditorShellInner {...props} />
    </ShellInspectorProvider>
  );
}

function EditorShellInner({
  children,
  className = '',
  project,
  onSave,
  onSaveAll,
  autosaveEnabled = false,
  onToggleAutosave,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  undoLabel = null,
  redoLabel = null,
  historyStacks = null,
  onUndoScope = null,
  onRedoScope = null,
  onExport,
  onPublishPixoverse = null,
  onExportVerticalClip = null,
  onPlay,
  onPlayGame,
  onToolChange,
  onSelectWorkspace = null,
  activeTool = 'map-editor',
  toolOwnsInspector = false,
  assetsOpen = true,
  onToggleAssets,
  onAssetSelect,
  onAssetLink,
  onAssetAdd,
  onAssetImport,
  onAssetDelete,
  onAssetsDropFiles,
  onOpenPackage,
  onOpenAssetImport = null,
  onOpenTriggerDrawer = null,
  onOpenCommandPalette,
  onOpenGlobalSearch,
  onOpenSkyboxEditor,
  onOpenShortcutHelp,
  onOpenGettingStarted,
  onOpenWorld,
  onOpenSettings,
  onOpenAsText,
  onReadAssetText = null,
  theme = 'dark',
  onToggleTheme,
  onConsoleExecute,
  consoleState,
  activeTabLabel = 'No file open',
  tabs = [],
  activeTabId = null,
  onSelectTab,
  onCloseTab,
  onValidate,
  showConsole = false,
  onToggleConsole,
}) {
  const {
    zip,
    manifest,
    dirtyPaths = [],
    validationIssues = [],
    thumbnails = null,
    issuesByPath = null,
    recentPaths = [],
    cartridgeBytes = null,
  } = project || {};
  const toast = useToast();
  const shellInspector = useShellInspector();
  const {
    menu: tabMenu,
    openContextMenu: openTabMenu,
    closeContextMenu: closeTabMenu,
  } = useContextMenu();
  const hasToolInspector = Boolean(shellInspector?.hasToolInspector);
  const toolInspectorTitle = shellInspector?.toolInspectorTitle || null;
  const setInspectorSlotEl = shellInspector?.setSlotEl || null;
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [formatMode, setFormatMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const requested = new URLSearchParams(window.location.search).get('format');
      if (requested && FORMAT_MODES.some(m => m.id === requested)) return requested;
    }
    return 'game';
  });
  const handleSelectFormatMode = useCallback(
    nextModeId => {
      const mode = FORMAT_MODES.find(m => m.id === nextModeId);
      if (!mode) return;
      setFormatMode(mode.id);
      const hidden = new Set(mode.hiddenTools || []);
      const activeWs = getWorkspaceForTool(activeTool);
      const isAllowed =
        activeWs &&
        mode.workspaces.includes(activeWs.id) &&
        !hidden.has(normalizeToolId(activeTool));
      if (!isAllowed && onToolChange) {
        onToolChange(getDefaultToolForFormatMode(mode.id));
      }
      toast.info(`Studio format: ${mode.label}`);
    },
    [activeTool, onToolChange, toast]
  );
  const appliedUrlFormatRef = useRef(false);
  useEffect(() => {
    if (appliedUrlFormatRef.current || !onToolChange || typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('format');
    if (requested && FORMAT_MODES.some(m => m.id === requested)) {
      appliedUrlFormatRef.current = true;
      setFormatMode(requested);
      onToolChange(getDefaultToolForFormatMode(requested));
    }
  }, [onToolChange]);
  useEffect(() => {
    const manifestFormat = manifest?.format;
    if (manifestFormat && FORMAT_MODES.some(m => m.id === manifestFormat)) {
      setFormatMode(manifestFormat);
    }
  }, [manifest?.format]);
  useEffect(() => {
    const onSetFormat = event => {
      const nextId = event?.detail?.modeId;
      if (nextId) handleSelectFormatMode(nextId);
    };
    const onCycleFormat = () => {
      const idx = FORMAT_MODES.findIndex(m => m.id === formatMode);
      const next = FORMAT_MODES[(idx + 1) % FORMAT_MODES.length];
      if (next) handleSelectFormatMode(next.id);
    };
    document.addEventListener('px:set-format-mode', onSetFormat);
    document.addEventListener('px:cycle-format-mode', onCycleFormat);
    return () => {
      document.removeEventListener('px:set-format-mode', onSetFormat);
      document.removeEventListener('px:cycle-format-mode', onCycleFormat);
    };
  }, [formatMode, handleSelectFormatMode]);
  const [coachReplay, setCoachReplay] = useState(0);
  const [dockTab, setDockTab] = useState('console'); // 'console' | 'problems'
  const [isNarrow, setIsNarrow] = useState(
    () =>
      typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 900px)').matches)
  );

  const isDirty = dirtyPaths.length > 0;
  const errorCount = project?.errorCount ?? 0;
  const warningCount = project?.warningCount ?? 0;
  const validationState = project?.validationState || 'pending';
  const hasOverflowActions = Boolean(
    onOpenGlobalSearch ||
    onExport ||
    onValidate ||
    onOpenAssetImport ||
    onOpenTriggerDrawer ||
    onOpenWorld ||
    onOpenSkyboxEditor ||
    onOpenSettings ||
    onToggleTheme ||
    onToggleAssets ||
    onToggleConsole
  );

  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 900px)');
    if (!media) return undefined;
    const update = event => setIsNarrow(event.matches);
    update(media);
    if (media.addEventListener) media.addEventListener('change', update);
    else media.addListener?.(update);
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', update);
      else media.removeListener?.(update);
    };
  }, []);

  const useIsoLayout = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

  const prevToolOwnsInspectorRef = useRef(toolOwnsInspector);
  const savedInspectorOpenBeforeOwnRef = useRef(null);
  useIsoLayout(() => {
    const wasOwned = prevToolOwnsInspectorRef.current;
    prevToolOwnsInspectorRef.current = toolOwnsInspector;
    if (!wasOwned && toolOwnsInspector) {
      savedInspectorOpenBeforeOwnRef.current = inspectorOpen;
      setInspectorOpen(false);
    } else if (wasOwned && !toolOwnsInspector) {
      if (savedInspectorOpenBeforeOwnRef.current !== null && !isNarrow) {
        setInspectorOpen(savedInspectorOpenBeforeOwnRef.current);
      }
      savedInspectorOpenBeforeOwnRef.current = null;
    } else if (toolOwnsInspector && inspectorOpen) {
      setInspectorOpen(false);
    }
  }, [toolOwnsInspector, isNarrow, inspectorOpen]);

  const prevHasToolInspectorRef = useRef(false);
  useIsoLayout(() => {
    const prev = prevHasToolInspectorRef.current;
    prevHasToolInspectorRef.current = hasToolInspector;
    if (!prev && hasToolInspector && !toolOwnsInspector && !isNarrow) {
      setInspectorOpen(true);
    }
  }, [hasToolInspector, toolOwnsInspector, isNarrow]);

  const lastSelectedRef = useRef(undefined);
  useEffect(() => {
    const selected = project?.selectedAssetId;
    if (!selected || toolOwnsInspector) return;
    if (lastSelectedRef.current === undefined) {
      lastSelectedRef.current = selected;
      if (!isNarrow) {
        setInspectorOpen(true);
      }
      return;
    }
    if (selected === lastSelectedRef.current) return;
    lastSelectedRef.current = selected;
    if (isNarrow) onToggleAssets?.(false);
    setInspectorOpen(true);
  }, [project?.selectedAssetId, isNarrow, onToggleAssets, toolOwnsInspector]);

  const handleAssetsVisibility = useCallback(
    nextOpen => {
      const shouldOpen = typeof nextOpen === 'boolean' ? nextOpen : !assetsOpen;
      if (isNarrow && shouldOpen) setInspectorOpen(false);
      onToggleAssets?.(shouldOpen);
    },
    [assetsOpen, isNarrow, onToggleAssets]
  );

  const handleInspectorVisibility = useCallback(
    nextOpen => {
      const shouldOpen =
        typeof nextOpen === 'function'
          ? Boolean(nextOpen(inspectorOpen))
          : typeof nextOpen === 'boolean'
            ? nextOpen
            : !inspectorOpen;
      if (isNarrow && shouldOpen) handleAssetsVisibility(false);
      setInspectorOpen(shouldOpen);
    },
    [handleAssetsVisibility, inspectorOpen, isNarrow]
  );

  const handleInspectorVisibilityRef = useRef(handleInspectorVisibility);
  handleInspectorVisibilityRef.current = handleInspectorVisibility;
  const stableSetInspectorOpen = useCallback(
    nextOpen => handleInspectorVisibilityRef.current?.(nextOpen),
    []
  );
  const syncInspectorState = shellInspector?.syncInspectorState;
  useEffect(() => {
    syncInspectorState?.(inspectorOpen, stableSetInspectorOpen);
  }, [inspectorOpen, stableSetInspectorOpen, syncInspectorState]);
  useEffect(() => {
    return () => syncInspectorState?.(false, null);
  }, [syncInspectorState]);

  const closeMobileDrawer = useCallback(() => {
    handleAssetsVisibility(false);
    handleInspectorVisibility(false);
  }, [handleAssetsVisibility, handleInspectorVisibility]);

  useEffect(() => {
    if (!isNarrow || (!assetsOpen && !inspectorOpen)) return undefined;
    const handleKeyDown = event => {
      if (event.key === 'Escape') closeMobileDrawer();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [assetsOpen, closeMobileDrawer, inspectorOpen, isNarrow]);

  const [savedLayout, setSavedLayout] = useState(() => {
    try {
      const raw = localStorage.getItem('pixospritz_workspace_layout');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const restoredSavedLayoutRef = useRef(false);
  useEffect(() => {
    if (restoredSavedLayoutRef.current || !savedLayout || isNarrow) return;
    restoredSavedLayoutRef.current = true;
    onToggleAssets?.(Boolean(savedLayout.assetsOpen));
    setInspectorOpen(Boolean(savedLayout.inspectorOpen));
    onToggleConsole?.(Boolean(savedLayout.consoleOpen));
  }, [savedLayout, isNarrow, onToggleAssets, onToggleConsole]);

  const applyLayout = useCallback(
    layout => {
      if (layout === 'saved' && savedLayout) {
        onToggleAssets?.(Boolean(savedLayout.assetsOpen));
        setInspectorOpen(Boolean(savedLayout.inspectorOpen));
        onToggleConsole?.(Boolean(savedLayout.consoleOpen));
      }
    },
    [onToggleAssets, onToggleConsole, savedLayout]
  );

  const saveCurrentLayout = useCallback(() => {
    const layout = {
      assetsOpen: Boolean(assetsOpen),
      inspectorOpen,
      consoleOpen: Boolean(showConsole),
    };
    try {
      localStorage.setItem('pixospritz_workspace_layout', JSON.stringify(layout));
    } catch {
      /* storage may be unavailable */
    }
    setSavedLayout(layout);
  }, [assetsOpen, inspectorOpen, showConsole]);

  const clearSavedLayout = useCallback(() => {
    try {
      localStorage.removeItem('pixospritz_workspace_layout');
    } catch {
      /* storage may be unavailable */
    }
    setSavedLayout(null);
  }, []);

  const handleSave = useCallback(async () => {
    if (onSave) {
      try {
        await onSave();
        playSaveChime();
      } catch (err) {
        toast.error(`Save failed: ${err.message}`);
      }
    }
  }, [onSave, toast]);

  const handleExport = useCallback(() => onExport?.(), [onExport]);
  const handlePlay = useCallback(() => onPlay?.(), [onPlay]);

  const openProblemsDock = useCallback(() => {
    if (validationState === 'pending') {
      onValidate?.();
    }
    setDockTab('problems');
    onToggleConsole?.(true);
  }, [onToggleConsole, onValidate, validationState]);

  const handleProblemClick = useCallback(
    issue => {
      const p = issue?.path || '';
      if (p.startsWith('manifest') || !p.includes('/')) {
        if (p && p !== 'manifest' && p !== 'manifest.json') {
          onAssetLink?.(p, p);
        } else {
          onOpenSettings?.();
        }
        return;
      }
      onAssetLink?.(p, p);
    },
    [onAssetLink, onOpenSettings]
  );

  const tabDomId = useCallback(id => `editor-tab-${encodeURIComponent(id)}`, []);
  const tabFocusRafRef = useRef(null);

  useEffect(
    () => () => {
      if (tabFocusRafRef.current != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(tabFocusRafRef.current);
      }
    },
    []
  );

  const handleTabKeyDown = useCallback(
    (event, id) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key) || tabs.length === 0) return;
      event.preventDefault();
      const current = tabs.findIndex(t => t.id === id);
      let next = current;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else next = (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      const target = tabs[next];
      if (!target) return;
      onSelectTab?.(target.id);
      if (tabFocusRafRef.current != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(tabFocusRafRef.current);
      }
      tabFocusRafRef.current = requestAnimationFrame(() => {
        tabFocusRafRef.current = null;
        if (typeof document !== 'undefined') {
          document.getElementById(tabDomId(target.id))?.focus();
        }
      });
    },
    [tabs, onSelectTab, tabDomId]
  );

  const hasIssues = validationState !== 'pending' && (errorCount > 0 || warningCount > 0);
  const validationText =
    validationState === 'pending'
      ? 'Not checked yet — Check now'
      : hasIssues
        ? `${errorCount} errors · ${warningCount} warnings`
        : 'Project valid';
  const validationShort =
    validationState === 'pending'
      ? 'Not run'
      : hasIssues
        ? `${errorCount + warningCount} issues`
        : 'Valid';

  const selectedAsset = project?.selectedAsset || null;
  const selectedThumb =
    selectedAsset &&
    (thumbnails?.get(selectedAsset.path) ||
      (selectedAsset.links || []).map(l => thumbnails?.get(l.target)).find(Boolean) ||
      null);
  const selectedAssetIssues = selectedAsset ? issuesByPath?.get(selectedAsset.path) || [] : [];
  const lastWorkspaceRef = useRef(STUDIO_WORKSPACES[0]);
  const matchedWorkspace = getWorkspaceForTool(activeTool);
  if (matchedWorkspace) {
    lastWorkspaceRef.current = matchedWorkspace;
  }
  const baseActiveWorkspace = matchedWorkspace || lastWorkspaceRef.current;
  const formatWorkspaces = getWorkspacesForFormatMode(formatMode);
  const activeWorkspace =
    formatWorkspaces.find(ws => ws.id === baseActiveWorkspace?.id) || baseActiveWorkspace;
  const activeFormatMeta = getFormatModeById(formatMode);
  const canonicalActiveTool = normalizeToolId(activeTool);
  const openToolIds = useMemo(
    () =>
      new Set(
        tabs.flatMap(t => {
          const resolved = resolveToolForFile(t.id);
          return resolved ? [t.id, resolved.id] : [t.id];
        })
      ),
    [tabs]
  );

  return (
    <div className={`editor-shell ${className}`.trim()}>
      <a href="#editor-main-stage" className="editor-shell__skip-link">
        Skip to workspace
      </a>
      {/* ================================================================
         TOP HEADER BAR
         ================================================================ */}
      <EditorShellHeader
        zip={zip}
        manifest={manifest}
        theme={theme}
        showConsole={showConsole}
        savedLayout={savedLayout}
        formatMode={formatMode}
        handleSelectFormatMode={handleSelectFormatMode}
        activeWorkspace={activeWorkspace}
        canonicalActiveTool={canonicalActiveTool}
        openToolIds={openToolIds}
        activeTabId={activeTabId}
        activeTabLabel={activeTabLabel}
        isDirty={isDirty}
        dirtyPaths={dirtyPaths}
        hasIssues={hasIssues}
        validationState={validationState}
        validationText={validationText}
        validationShort={validationShort}
        hasOverflowActions={hasOverflowActions}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        historyStacks={historyStacks}
        onToolChange={onToolChange}
        onPlay={onPlay}
        onPlayGame={onPlayGame}
        handlePlay={handlePlay}
        onUndo={onUndo}
        onRedo={onRedo}
        onUndoScope={onUndoScope}
        onRedoScope={onRedoScope}
        onSave={onSave}
        handleSave={handleSave}
        onOpenCommandPalette={onOpenCommandPalette}
        onExport={onExport}
        handleExport={handleExport}
        onExportVerticalClip={onExportVerticalClip}
        onPublishPixoverse={onPublishPixoverse}
        onOpenPackage={onOpenPackage}
        onOpenGlobalSearch={onOpenGlobalSearch}
        onToggleConsole={onToggleConsole}
        onOpenShortcutHelp={onOpenShortcutHelp}
        onOpenGettingStarted={onOpenGettingStarted}
        onValidate={onValidate}
        onOpenAssetImport={onOpenAssetImport}
        onOpenTriggerDrawer={onOpenTriggerDrawer}
        onOpenWorld={onOpenWorld}
        onOpenSkyboxEditor={onOpenSkyboxEditor}
        onOpenSettings={onOpenSettings}
        onToggleTheme={onToggleTheme}
        applyLayout={applyLayout}
        saveCurrentLayout={saveCurrentLayout}
        clearSavedLayout={clearSavedLayout}
        openProblemsDock={openProblemsDock}
        toast={toast}
      />

      {/* ================================================================
         MAIN WORKSPACE AREA
         ================================================================ */}
      <div className="editor-shell__workspace">
        {isNarrow && (assetsOpen || inspectorOpen) && (
          <button
            type="button"
            className="editor-shell__drawer-scrim"
            onClick={closeMobileDrawer}
            aria-label="Close side panel and return to canvas"
          />
        )}
        {/* Left: Icon Rail (tools) */}
        <nav className="editor-shell__rail" aria-label="Editor tools">
          <IconRail
            activeTool={activeTool}
            onSelectTool={onToolChange}
            onSelectWorkspace={onSelectWorkspace}
            assetsOpen={assetsOpen}
            onToggleAssets={handleAssetsVisibility}
            formatMode={formatMode}
          />
        </nav>

        {/* Left Collapsible: Assets Panel */}
        {assetsOpen && isNarrow && (
          <aside
            className="editor-shell__assets"
            id="editor-assets-panel"
            aria-label="Project assets"
            role="dialog"
          >
            <div className="editor-shell__drawer-switch">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleInspectorVisibility(true)}
                aria-expanded={false}
              >
                Switch to inspector
              </Button>
            </div>
            <AssetCatalog
              categories={project?.assetCategories ?? []}
              recentPaths={recentPaths}
              selectedId={project?.selectedAssetId ?? null}
              thumbnails={thumbnails}
              issuesByPath={issuesByPath}
              onSelect={onAssetSelect}
              onAdd={onAssetAdd}
              onImport={onAssetImport}
              onDelete={onAssetDelete}
              onOpenLink={onAssetLink}
              onClose={onToggleAssets ? () => handleAssetsVisibility(false) : undefined}
              onDropFiles={onAssetsDropFiles}
            />
          </aside>
        )}
        {assetsOpen && !isNarrow && (
          <ResizablePanel
            id="shell-assets"
            initialWidth={248}
            minWidth={190}
            maxWidth={420}
            handleSide="right"
          >
            <aside
              className="editor-shell__assets editor-shell__assets--resizable"
              id="editor-assets-panel"
              aria-label="Project assets"
            >
              <AssetCatalog
                categories={project?.assetCategories ?? []}
                recentPaths={recentPaths}
                selectedId={project?.selectedAssetId ?? null}
                thumbnails={thumbnails}
                issuesByPath={issuesByPath}
                onSelect={onAssetSelect}
                onAdd={onAssetAdd}
                onImport={onAssetImport}
                onDelete={onAssetDelete}
                onOpenLink={onAssetLink}
                onClose={onToggleAssets ? () => handleAssetsVisibility(false) : undefined}
                onDropFiles={onAssetsDropFiles}
              />
            </aside>
          </ResizablePanel>
        )}

        {/* Center: Main Workspace (tool content + tabs) */}
        <main className="editor-shell__main" id="editor-main-stage" tabIndex={-1}>
          <div className="editor-shell__viewbar">
            <div className="editor-shell__panel-toggles" aria-label="Panel visibility">
              {onToggleAssets && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAssetsVisibility(!assetsOpen)}
                  aria-expanded={assetsOpen}
                  aria-controls="editor-assets-panel"
                  aria-label={assetsOpen ? 'Assets panel' : 'Show assets'}
                  title={assetsOpen ? 'Hide assets panel' : 'Show assets panel'}
                >
                  <PanelLeft size={14} aria-hidden="true" />
                </Button>
              )}
              {!toolOwnsInspector && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleInspectorVisibility(!inspectorOpen)}
                  aria-expanded={inspectorOpen}
                  aria-label={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
                  title={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
                >
                  <PanelRight size={14} aria-hidden="true" />
                </Button>
              )}
              {zip && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCoachReplay(v => v + 1)}
                  aria-label="Show a tip for this tool"
                  title="Show a tip for this tool"
                >
                  <Lightbulb size={14} aria-hidden="true" />
                </Button>
              )}
            </div>
            {tabs.length > 0 && (
              <nav className="editor-tabbar" role="tablist" aria-label="Open documents">
                {tabs.map(tab => {
                  const active = tab.id === activeTabId;
                  const dirty = dirtyPaths.includes(tab.id);
                  const isToolTab = isWorkspaceToolId(tab.id);
                  return (
                    <div
                      key={tab.id}
                      className={`editor-tab${active ? ' is-active' : ''}${isToolTab ? ' editor-tab--tool' : ''}`}
                      role="presentation"
                      data-tab-id={tab.id}
                      data-tab-kind={isToolTab ? 'tool' : 'document'}
                      onContextMenu={event => openTabMenu(event, { tab, dirty, isToolTab, active })}
                    >
                      <button
                        type="button"
                        role="tab"
                        id={tabDomId(tab.id)}
                        className="editor-tab__select"
                        aria-selected={active}
                        aria-controls={`editor-panel-${encodeURIComponent(tab.id)}`}
                        tabIndex={active ? 0 : -1}
                        onClick={() => onSelectTab?.(tab.id)}
                        onKeyDown={event => handleTabKeyDown(event, tab.id)}
                        title={isToolTab ? `${tab.id} · workspace tool` : tab.id}
                      >
                        {isToolTab && (
                          <Wrench
                            size={11}
                            className="editor-tab__kind"
                            aria-label="Workspace tool"
                          />
                        )}
                        <span className="editor-tab__label">{tab.label}</span>
                        {dirty && (
                          <span className="editor-tab__dirty" aria-label="Unsaved changes" />
                        )}
                      </button>
                      {onCloseTab && (
                        <button
                          type="button"
                          className="editor-tab__close"
                          onClick={() => onCloseTab(tab.id)}
                          aria-label={`Close ${tab.label}`}
                          title={`Close ${isToolTab ? 'tool' : 'document'} (Ctrl+W)`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </nav>
            )}
            {onToolChange && (activeTabId || activeTabLabel) && (
              <span className="editor-shell__viewbar__doc" title={activeTabId || activeTabLabel}>
                {activeTabId ? activeTabId : activeTabLabel}
              </span>
            )}
          </div>
          <ToolCoach toolId={activeTool} enabled={Boolean(zip)} replayKey={coachReplay} />
          <div className="editor-shell__tool-stage">{children}</div>
        </main>

        {inspectorOpen && isNarrow && (
          <EditorShellInspector
            isNarrow
            hasToolInspector={hasToolInspector}
            toolInspectorTitle={toolInspectorTitle}
            onSlotMount={setInspectorSlotEl}
            selectedAsset={selectedAsset}
            selectedThumb={selectedThumb}
            selectedAssetIssues={selectedAssetIssues}
            onSwitchToAssets={() => handleAssetsVisibility(true)}
            onClose={() => handleInspectorVisibility(false)}
            onPlay={onPlay ? handlePlay : undefined}
            onOpenAsset={onAssetSelect}
            onOpenAsText={onOpenAsText}
            onReadAssetText={onReadAssetText}
            onAssetDelete={onAssetDelete}
            onAssetLink={onAssetLink}
            toast={toast}
          />
        )}
        {!isNarrow && !toolOwnsInspector && (
          <div
            className="editor-shell__inspector-host"
            hidden={!inspectorOpen}
            style={inspectorOpen ? undefined : { display: 'none' }}
          >
            <ResizablePanel
              id="shell-inspector"
              initialWidth={320}
              minWidth={240}
              maxWidth={540}
              handleSide="left"
            >
              <EditorShellInspector
                isNarrow={false}
                isResizable
                hasToolInspector={hasToolInspector}
                toolInspectorTitle={toolInspectorTitle}
                onSlotMount={setInspectorSlotEl}
                selectedAsset={selectedAsset}
                selectedThumb={selectedThumb}
                selectedAssetIssues={selectedAssetIssues}
                onSwitchToAssets={() => handleAssetsVisibility(true)}
                onClose={() => handleInspectorVisibility(false)}
                onPlay={onPlay ? handlePlay : undefined}
                onOpenAsset={onAssetSelect}
                onOpenAsText={onOpenAsText}
                onReadAssetText={onReadAssetText}
                onAssetDelete={onAssetDelete}
                onAssetLink={onAssetLink}
                toast={toast}
              />
            </ResizablePanel>
          </div>
        )}
      </div>

      {/* ================================================================
         TABBED DIAGNOSTICS DOCK (Console + Problems)
         ================================================================ */}
      {showConsole && (
        <EditorDiagnosticsDock
          dockTab={dockTab}
          setDockTab={setDockTab}
          consoleState={consoleState}
          onConsoleExecute={onConsoleExecute}
          validationIssues={validationIssues}
          errorCount={errorCount}
          warningCount={warningCount}
          onValidate={onValidate}
          onToggleConsole={onToggleConsole}
          onProblemClick={handleProblemClick}
        />
      )}

      {/* ================================================================
         BOTTOM STATUS BAR
         ================================================================ */}
      <EditorShellStatusBar
        zip={zip}
        manifest={manifest}
        activeTool={activeTool}
        cartridgeBytes={cartridgeBytes}
        autosaveEnabled={autosaveEnabled}
        onToggleAutosave={onToggleAutosave}
        isDirty={isDirty}
        dirtyPathsCount={dirtyPaths.length}
        onSaveAll={onSaveAll}
        onToolChange={onToolChange}
        formatMode={formatMode}
        activeFormatMeta={activeFormatMeta}
        onSelectFormatMode={handleSelectFormatMode}
        pocketProfile={project?.pocketProfile}
        hasIssues={hasIssues}
        errorCount={errorCount}
        warningCount={warningCount}
        openProblemsDock={openProblemsDock}
      />

      <EditorTabContextMenu
        tabMenu={tabMenu}
        tabs={tabs}
        dirtyPaths={dirtyPaths}
        activeTabId={activeTabId}
        isDirty={isDirty}
        onSelectTab={onSelectTab}
        onSave={onSave}
        handleSave={handleSave}
        onSaveAll={onSaveAll}
        onOpenAsText={onOpenAsText}
        onCloseTab={onCloseTab}
        toast={toast}
        onClose={closeTabMenu}
      />
    </div>
  );
}
