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

import { useState, useCallback, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Command,
  Download,
  Gamepad2,
  Lightbulb,
  PanelLeft,
  PanelRight,
  Play,
  Save,
  Undo,
  Redo,
  Wrench,
} from 'lucide-react';
import { Button, ShellInspectorProvider, Tooltip, useShellInspector } from '@pixospritz/ui';
import { useToast } from '../shared/components/Toast.jsx';
import { playSaveChime, playUndoTick } from '../shared/utils/uiSfx.js';
import IconRail from './IconRail.jsx';
import AssetCatalog from './AssetCatalog.jsx';
import ResizablePanel from './ResizablePanel.jsx';
import ToolCoach from './ToolCoach.jsx';
import HistoryPopover from './HistoryPopover.jsx';
import EditorOverflowMenu from './EditorOverflowMenu.jsx';
import EditorShellInspector from './EditorShellInspector.jsx';
import EditorDiagnosticsDock from './EditorDiagnosticsDock.jsx';
import {
  FORMAT_MODES,
  STUDIO_WORKSPACES,
  getDefaultToolForFormatMode,
  getWorkspaceForTool,
  isWorkspaceToolId,
  normalizeToolId,
} from './perspectives.js';
import { getTool, resolveToolForFile } from './toolRegistry.js';
import { ARM_MAX_PACKAGE_BYTES } from '../core/validation/preflightValidator.js';

/**
 * Formats a byte count into a human-readable KB/MB string.
 * @param {number} bytes - Byte count.
 * @returns {string|null}
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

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
  const hasToolInspector = Boolean(shellInspector?.hasToolInspector);
  const toolInspectorTitle = shellInspector?.toolInspectorTitle || null;
  const setInspectorSlotEl = shellInspector?.setSlotEl || null;
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [formatMode, setFormatMode] = useState(() => {
    try {
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const requested = params?.get('format');
      if (requested && FORMAT_MODES.some(m => m.id === requested)) {
        localStorage.setItem('pixospritz_format_mode', requested);
        return requested;
      }
      return localStorage.getItem('pixospritz_format_mode') || 'game';
    } catch {
      return 'game';
    }
  });
  const appliedUrlFormatRef = useRef(false);
  useEffect(() => {
    if (appliedUrlFormatRef.current || !onToolChange || typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('format');
    if (requested && FORMAT_MODES.some(m => m.id === requested)) {
      appliedUrlFormatRef.current = true;
      onToolChange(getDefaultToolForFormatMode(requested));
    }
  }, [onToolChange]);
  const handleFormatModeChange = useCallback(
    nextMode => {
      setFormatMode(nextMode);
      try {
        localStorage.setItem('pixospritz_format_mode', nextMode);
      } catch {
        /* ignore storage errors */
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pixospritz:format-mode', { detail: nextMode }));
      }
      onToolChange?.(getDefaultToolForFormatMode(nextMode));
    },
    [onToolChange]
  );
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

  useEffect(() => {
    // A tool that owns its inspector must never be shadowed by the shell inspector.
    if (!toolOwnsInspector) return;
    setInspectorOpen(false);
  }, [toolOwnsInspector]);

  const prevHasToolInspectorRef = useRef(false);
  useEffect(() => {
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
      const shouldOpen = typeof nextOpen === 'boolean' ? nextOpen : !inspectorOpen;
      if (isNarrow && shouldOpen) handleAssetsVisibility(false);
      setInspectorOpen(shouldOpen);
    },
    [handleAssetsVisibility, inspectorOpen, isNarrow]
  );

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
      if (layout === 'authoring') {
        onToggleAssets?.(true);
        setInspectorOpen(true);
        onToggleConsole?.(false);
      } else if (layout === 'canvas') {
        onToggleAssets?.(false);
        setInspectorOpen(false);
        onToggleConsole?.(false);
      } else if (layout === 'debug') {
        onToggleAssets?.(false);
        setInspectorOpen(false);
        onToggleConsole?.(true);
      } else if (layout === 'saved' && savedLayout) {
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
      requestAnimationFrame(() => {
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
  const activeWorkspace = matchedWorkspace || lastWorkspaceRef.current;
  const canonicalActiveTool = normalizeToolId(activeTool);
  const openToolIds = new Set(
    tabs.flatMap(t => {
      const resolved = resolveToolForFile(t.id);
      return resolved ? [t.id, resolved.id] : [t.id];
    })
  );

  return (
    <div className={`editor-shell ${className}`.trim()}>
      <a href="#editor-main-stage" className="editor-shell__skip-link">
        Skip to workspace
      </a>
      {/* ================================================================
         TOP HEADER BAR
         ================================================================ */}
      <header className="editor-shell__header">
        <div className="editor-shell__brand">
          <span className="editor-shell__brand__mark">Pixo</span>
          <span className="editor-shell__brand__name">Spritz Studio</span>
          {manifest?.title && (
            <span className="editor-shell__brand__project" title={manifest.title}>
              · {manifest.title}
            </span>
          )}
          {onToolChange && (
            <select
              aria-label="Studio format mode"
              value={formatMode}
              onChange={e => handleFormatModeChange(e.target.value)}
              className="ps-input editor-shell__format-mode"
              title="Switch Studio workspaces by 2.5HD format (Game, Visual Novel, Movie, Podcast)"
            >
              {FORMAT_MODES.map(m => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="editor-shell__header__center">
          {onToolChange && activeWorkspace ? (
            <div className="editor-shell__workspace-bar">
              <span className="editor-shell__workspace-badge">{activeWorkspace.label}</span>
              <div
                className="editor-shell__workspace-tabs"
                role="tablist"
                aria-label={`${activeWorkspace.label} workspace tools`}
                style={{ display: 'contents' }}
                onKeyDown={e => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  const tools = activeWorkspace.tools || [];
                  if (tools.length === 0) return;
                  const idx = tools.findIndex(t => t.id === canonicalActiveTool);
                  const nextIdx =
                    e.key === 'ArrowRight'
                      ? (idx + 1) % tools.length
                      : (idx - 1 + tools.length) % tools.length;
                  e.preventDefault();
                  onToolChange(tools[nextIdx].id);
                }}
              >
                {activeWorkspace.tools.map((mode, idx) => {
                  const active = canonicalActiveTool === mode.id;
                  const isOpen = openToolIds.has(mode.id);
                  const tabIndex =
                    active ||
                    (!activeWorkspace.tools.some(t => t.id === canonicalActiveTool) && idx === 0)
                      ? 0
                      : -1;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls="editor-main-stage"
                      tabIndex={tabIndex}
                      className={`editor-shell__workspace-pill${active ? ' is-active' : ''}${isOpen ? ' is-open' : ''}`}
                      title={`${mode.title}${mode.hint ? ` — ${mode.hint}` : ''} · ${
                        isOpen ? 'Focuses the open tab' : 'Opens in a new tab'
                      }`}
                      aria-label={mode.title}
                      onClick={() => onToolChange(mode.id)}
                    >
                      {mode.label}
                      {isOpen && (
                        <span className="editor-shell__workspace-pill__dot" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <span className="editor-shell__header__label" title={activeTabId || activeTabLabel}>
              {activeTabId ? activeTabId : activeTabLabel}
            </span>
          )}
        </div>

        <div className="editor-shell__header__actions">
          {(onPlay || onPlayGame) && (
            <div className="editor-shell__transport" role="group" aria-label="Play controls">
              {onPlay && (
                <Tooltip text="Test the active zone" shortcut="Ctrl+T" placement="bottom">
                  <Button
                    appearance="primary"
                    size="sm"
                    onClick={handlePlay}
                    disabled={!zip}
                    title="Test the active zone (Ctrl+T)"
                    aria-label="Test Zone"
                  >
                    <Play size={13} aria-hidden="true" />
                    Test Zone
                  </Button>
                </Tooltip>
              )}
              {onPlayGame && (
                <Button
                  appearance="subtle"
                  size="sm"
                  onClick={onPlayGame}
                  disabled={!zip}
                  title="Play the complete game from its manifest entry point"
                  aria-label="Play Game"
                >
                  <Gamepad2 size={14} aria-hidden="true" />
                  Play Game
                </Button>
              )}
            </div>
          )}

          <span className="editor-shell__header__divider" aria-hidden="true" />
          {onUndo && (
            <Tooltip
              text={undoLabel ? `Undo: ${undoLabel}` : 'Undo'}
              shortcut="Ctrl+Z"
              placement="bottom"
            >
              <Button
                className="editor-shell__undo-btn"
                appearance="subtle"
                size="sm"
                onClick={() => {
                  playUndoTick();
                  onUndo();
                }}
                disabled={!zip || !canUndo}
                title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
                aria-label={`Undo${undoLabel ? `: ${undoLabel}` : ''}`}
              >
                <Undo size={14} aria-hidden="true" />
                Undo{undoLabel ? `: ${undoLabel}` : ''}
              </Button>
            </Tooltip>
          )}
          {onRedo && (
            <Tooltip
              text={redoLabel ? `Redo: ${redoLabel}` : 'Redo'}
              shortcut="Ctrl+Shift+Z"
              placement="bottom"
            >
              <Button
                className="editor-shell__undo-btn"
                appearance="subtle"
                size="sm"
                onClick={() => {
                  playUndoTick();
                  onRedo();
                }}
                disabled={!zip || !canRedo}
                title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Redo (Ctrl+Shift+Z)'}
                aria-label={`Redo${redoLabel ? `: ${redoLabel}` : ''}`}
              >
                <Redo size={14} aria-hidden="true" />
                Redo{redoLabel ? `: ${redoLabel}` : ''}
              </Button>
            </Tooltip>
          )}
          {historyStacks && (
            <HistoryPopover
              disabled={!zip}
              historyStacks={historyStacks}
              onUndoScope={onUndoScope}
              onRedoScope={onRedoScope}
            />
          )}
          {onSave && (
            <Tooltip text="Save active document" shortcut="Ctrl+S" placement="bottom">
              <Button
                appearance="subtle"
                size="sm"
                onClick={handleSave}
                title="Save (Ctrl+S)"
                disabled={!zip || !isDirty}
                aria-label="Save"
              >
                {isDirty ? (
                  <>
                    <Save size={14} aria-hidden="true" />
                    Save ({dirtyPaths.length})
                  </>
                ) : zip ? (
                  <>
                    <Check size={14} aria-hidden="true" />
                    Saved
                  </>
                ) : (
                  <>
                    <Save size={14} aria-hidden="true" />
                    Save
                  </>
                )}
              </Button>
            </Tooltip>
          )}

          <span className="editor-shell__header__divider" aria-hidden="true" />
          {onOpenCommandPalette && (
            <Tooltip text="Command palette" shortcut="Ctrl+K" placement="bottom">
              <Button
                className="editor-shell__icon-btn editor-shell__action--secondary"
                appearance="subtle"
                size="sm"
                onClick={onOpenCommandPalette}
                title="Command palette (Ctrl+K)"
                aria-label="Open command palette"
              >
                <Command size={14} aria-hidden="true" />
              </Button>
            </Tooltip>
          )}
          {onExport && (
            <Button
              className="editor-shell__action--compact-secondary"
              appearance="subtle"
              size="sm"
              onClick={handleExport}
              disabled={!zip}
              title="Export Package"
            >
              <Download size={14} aria-hidden="true" />
              Export
            </Button>
          )}
          {hasOverflowActions && (
            <EditorOverflowMenu
              zip={zip}
              theme={theme}
              showConsole={showConsole}
              savedLayout={savedLayout}
              onOpenPackage={onOpenPackage}
              onOpenGlobalSearch={onOpenGlobalSearch}
              onToggleConsole={onToggleConsole}
              onOpenShortcutHelp={onOpenShortcutHelp}
              onOpenGettingStarted={onOpenGettingStarted}
              onValidate={onValidate}
              onOpenAssetImport={onOpenAssetImport}
              onOpenTriggerDrawer={onOpenTriggerDrawer}
              onExport={onExport}
              handleExport={handleExport}
              onOpenWorld={onOpenWorld}
              onOpenSkyboxEditor={onOpenSkyboxEditor}
              onOpenSettings={onOpenSettings}
              onToggleTheme={onToggleTheme}
              applyLayout={applyLayout}
              saveCurrentLayout={saveCurrentLayout}
              clearSavedLayout={clearSavedLayout}
            />
          )}
          <button
            type="button"
            className={`editor-shell__pill editor-shell__validation ${
              validationState === 'pending'
                ? 'editor-shell__pill--status'
                : hasIssues
                  ? 'editor-shell__pill--alert'
                  : 'editor-shell__pill--ok'
            }`}
            data-validation-state={validationState}
            role="status"
            aria-live="polite"
            onClick={openProblemsDock}
            title={
              validationState === 'pending'
                ? 'Click to run package validation and inspect Problems panel.'
                : `${validationText}. Click to inspect in Problems panel.`
            }
          >
            {hasIssues ? (
              <AlertTriangle size={12} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={12} aria-hidden="true" />
            )}
            <span className="editor-shell__pill-long">{validationText}</span>
            <span className="editor-shell__pill-short">{validationShort}</span>
          </button>
        </div>
      </header>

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
                appearance="subtle"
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
                  appearance="subtle"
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
                  appearance="subtle"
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
                  appearance="subtle"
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
            onOpenAsText={onOpenAsText}
            onAssetDelete={onAssetDelete}
            onAssetLink={onAssetLink}
            toast={toast}
          />
        )}
        {inspectorOpen && !isNarrow && (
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
              onOpenAsText={onOpenAsText}
              onAssetDelete={onAssetDelete}
              onAssetLink={onAssetLink}
              toast={toast}
            />
          </ResizablePanel>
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
      <footer className="editor-shell__statusbar">
        <div className="editor-shell__statusbar__group">
          <span className="editor-shell__statusbar__item">
            {zip
              ? `${manifest?.title || 'Package'} · ${getTool(activeTool)?.title || activeTool}`
              : 'Ready'}
          </span>
          {zip && cartridgeBytes ? (
            <span
              className={`editor-shell__statusbar__item${cartridgeBytes > ARM_MAX_PACKAGE_BYTES * 0.875 ? ' is-warn' : ''}`}
              title={`Last exported cartridge size (${Math.min(100, Math.round((cartridgeBytes / ARM_MAX_PACKAGE_BYTES) * 100))}% of ${Math.round(ARM_MAX_PACKAGE_BYTES / (1024 * 1024))} MB ARM handheld budget)`}
            >
              Cartridge: {formatBytes(cartridgeBytes)} /{' '}
              {Math.round(ARM_MAX_PACKAGE_BYTES / (1024 * 1024))} MB
            </span>
          ) : null}
          {zip && onToggleAutosave && (
            <button
              type="button"
              className={`editor-shell__statusbar__btn${autosaveEnabled ? ' is-on' : ''}`}
              onClick={() => onToggleAutosave(!autosaveEnabled)}
              title="Toggle automatic saving of open documents every 30s"
            >
              Autosave: {autosaveEnabled ? 'On' : 'Off'}
            </button>
          )}
          {zip && isDirty && onSaveAll && (
            <button
              type="button"
              className="editor-shell__statusbar__btn is-warn"
              onClick={onSaveAll}
              title="Save all modified documents (Ctrl+Shift+S)"
            >
              Save All ({dirtyPaths.length})
            </button>
          )}
        </div>
        <div className="editor-shell__statusbar__group">
          {zip && (
            <button
              type="button"
              className={`editor-shell__statusbar__btn${hasIssues ? ' is-error' : ''}`}
              onClick={openProblemsDock}
              title="Open Problems panel"
            >
              {errorCount} errors · {warningCount} warnings
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

EditorShell.propTypes = {
  children: PropTypes.node,
  className: PropTypes.string,
  project: PropTypes.shape({
    zip: PropTypes.object,
    manifest: PropTypes.object,
    dirtyPaths: PropTypes.arrayOf(PropTypes.string),
    validationIssues: PropTypes.arrayOf(PropTypes.object),
    thumbnails: PropTypes.object,
    issuesByPath: PropTypes.object,
    recentPaths: PropTypes.arrayOf(PropTypes.string),
    cartridgeBytes: PropTypes.number,
    errorCount: PropTypes.number,
    warningCount: PropTypes.number,
    validationState: PropTypes.string,
    selectedAssetId: PropTypes.string,
    selectedAsset: PropTypes.object,
    assetCategories: PropTypes.arrayOf(PropTypes.object),
  }),
  onSave: PropTypes.func,
  onSaveAll: PropTypes.func,
  autosaveEnabled: PropTypes.bool,
  onToggleAutosave: PropTypes.func,
  onUndo: PropTypes.func,
  onRedo: PropTypes.func,
  canUndo: PropTypes.bool,
  canRedo: PropTypes.bool,
  undoLabel: PropTypes.string,
  redoLabel: PropTypes.string,
  historyStacks: PropTypes.object,
  onUndoScope: PropTypes.func,
  onRedoScope: PropTypes.func,
  onExport: PropTypes.func,
  onPlay: PropTypes.func,
  onPlayGame: PropTypes.func,
  onToolChange: PropTypes.func,
  onSelectWorkspace: PropTypes.func,
  activeTool: PropTypes.string,
  toolOwnsInspector: PropTypes.bool,
  assetsOpen: PropTypes.bool,
  onToggleAssets: PropTypes.func,
  onAssetSelect: PropTypes.func,
  onAssetLink: PropTypes.func,
  onAssetAdd: PropTypes.func,
  onAssetImport: PropTypes.func,
  onAssetDelete: PropTypes.func,
  onAssetsDropFiles: PropTypes.func,
  onOpenPackage: PropTypes.func,
  onOpenAssetImport: PropTypes.func,
  onOpenTriggerDrawer: PropTypes.func,
  onOpenCommandPalette: PropTypes.func,
  onOpenGlobalSearch: PropTypes.func,
  onOpenSkyboxEditor: PropTypes.func,
  onOpenShortcutHelp: PropTypes.func,
  onOpenGettingStarted: PropTypes.func,
  onOpenWorld: PropTypes.func,
  onOpenSettings: PropTypes.func,
  onOpenAsText: PropTypes.func,
  theme: PropTypes.string,
  onToggleTheme: PropTypes.func,
  onConsoleExecute: PropTypes.func,
  consoleState: PropTypes.shape({
    messages: PropTypes.arrayOf(PropTypes.object),
    clear: PropTypes.func,
    isRunning: PropTypes.bool,
  }),
  activeTabLabel: PropTypes.string,
  tabs: PropTypes.arrayOf(PropTypes.object),
  activeTabId: PropTypes.string,
  onSelectTab: PropTypes.func,
  onCloseTab: PropTypes.func,
  onValidate: PropTypes.func,
  showConsole: PropTypes.bool,
  onToggleConsole: PropTypes.func,
};

EditorShellInner.propTypes = EditorShell.propTypes;
