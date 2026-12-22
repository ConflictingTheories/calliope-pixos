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
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Command,
  Clapperboard,
  Copy,
  Download,
  FileText,
  Gamepad2,
  Lightbulb,
  PanelLeft,
  PanelRight,
  Play,
  Save,
  Undo,
  Redo,
  UploadCloud,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { Button, ShellInspectorProvider, Tooltip, useShellInspector } from '@pixospritz/ui';
import { useToast } from '../shared/components/Toast.jsx';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../shared/components/ContextMenu.jsx';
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
  getFormatModeById,
  getWorkspaceForTool,
  getWorkspacesForFormatMode,
  isWorkspaceToolId,
  normalizeToolId,
} from './perspectives.js';
import { getTool, resolveToolForFile } from './toolRegistry.js';
import { formatShortcut } from './commands/keymap.js';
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
      <header className="editor-shell__header">
        <div className="editor-shell__brand">
          <div className="editor-shell__brand__logo" title="PixoSpritz Studio">
            <img
              src="./brand-cube.png"
              alt=""
              className="editor-shell__brand__icon"
              width="22"
              height="22"
              onError={e => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <span className="editor-shell__brand__name">PixoSpritz</span>
          </div>
          {manifest?.title && <span className="editor-shell__header__divider" aria-hidden="true" />}
          {manifest?.title && (
            <span className="editor-shell__brand__project" title={manifest.title}>
              {manifest.title}
            </span>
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
                onKeyDown={e => {
                  if (
                    e.key !== 'ArrowLeft' &&
                    e.key !== 'ArrowRight' &&
                    e.key !== 'Home' &&
                    e.key !== 'End'
                  ) {
                    return;
                  }
                  const tools = activeWorkspace.tools || [];
                  if (tools.length === 0) return;
                  const idx = tools.findIndex(t => t.id === canonicalActiveTool);
                  let nextIdx = idx;
                  if (e.key === 'Home') nextIdx = 0;
                  else if (e.key === 'End') nextIdx = tools.length - 1;
                  else if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tools.length;
                  else nextIdx = (idx - 1 + tools.length) % tools.length;
                  e.preventDefault();
                  const nextTool = tools[nextIdx];
                  onToolChange(nextTool.id);
                  if (typeof document !== 'undefined') {
                    requestAnimationFrame(() => {
                      document.getElementById(`editor-ws-tab-${nextTool.id}`)?.focus();
                    });
                  }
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
                      id={`editor-ws-tab-${mode.id}`}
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
                <Tooltip
                  text="Test the active zone"
                  shortcut={formatShortcut('Ctrl+T')}
                  placement="bottom"
                >
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handlePlay}
                    disabled={!zip}
                    title={`Test the active zone (${formatShortcut('Ctrl+T')})`}
                    aria-label="Test Zone"
                  >
                    <Play size={13} aria-hidden="true" />
                    Test Zone
                  </Button>
                </Tooltip>
              )}
              {onPlayGame && (
                <Button
                  variant="ghost"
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
              shortcut={formatShortcut('Ctrl+Z')}
              placement="bottom"
            >
              <Button
                className="editor-shell__undo-btn"
                variant="ghost"
                size="sm"
                onClick={() => {
                  playUndoTick();
                  onUndo();
                }}
                disabled={!zip || !canUndo}
                title={
                  undoLabel
                    ? `Undo: ${undoLabel} (${formatShortcut('Ctrl+Z')})`
                    : `Undo (${formatShortcut('Ctrl+Z')})`
                }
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
              shortcut={formatShortcut('Ctrl+Shift+Z')}
              placement="bottom"
            >
              <Button
                className="editor-shell__undo-btn"
                variant="ghost"
                size="sm"
                onClick={() => {
                  playUndoTick();
                  onRedo();
                }}
                disabled={!zip || !canRedo}
                title={
                  redoLabel
                    ? `Redo: ${redoLabel} (${formatShortcut('Ctrl+Shift+Z')})`
                    : `Redo (${formatShortcut('Ctrl+Shift+Z')})`
                }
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
            <Tooltip
              text="Save active document"
              shortcut={formatShortcut('Ctrl+S')}
              placement="bottom"
            >
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSave}
                title={`Save (${formatShortcut('Ctrl+S')})`}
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
            <Tooltip text="Command palette" shortcut={formatShortcut('Ctrl+K')} placement="bottom">
              <Button
                className="editor-shell__icon-btn editor-shell__action--secondary"
                variant="ghost"
                size="sm"
                onClick={onOpenCommandPalette}
                title={`Command palette (${formatShortcut('Ctrl+K')})`}
                aria-label="Open command palette"
              >
                <Command size={14} aria-hidden="true" />
              </Button>
            </Tooltip>
          )}
          {onExport && (
            <Button
              className="editor-shell__action--compact-secondary"
              variant="ghost"
              size="sm"
              onClick={handleExport}
              disabled={!zip}
              title="Export Package"
            >
              <Download size={14} aria-hidden="true" />
              Export
            </Button>
          )}
          {zip && (
            <Button
              className="editor-shell__action--compact-secondary"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (onExportVerticalClip) onExportVerticalClip();
                else if (typeof document !== 'undefined') {
                  document.dispatchEvent(new CustomEvent('px:export-clip-9x16'));
                  toast.info('Opening 9:16 vertical clip capture…');
                }
              }}
              title="Export a 9:16 vertical social clip directly from Studio"
              aria-label="Export 9:16 Clip"
            >
              <Clapperboard size={14} aria-hidden="true" />
              9:16 Clip
            </Button>
          )}
          {zip && (
            <Button
              className="editor-shell__action--compact-secondary"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (onPublishPixoverse) onPublishPixoverse();
                else if (typeof document !== 'undefined') {
                  document.dispatchEvent(new CustomEvent('px:publish-pixoverse'));
                  toast.info('Opening Pixoverse quick publish…');
                }
              }}
              title="Publish cartridge directly to Pixoverse"
              aria-label="Publish to Pixoverse"
            >
              <UploadCloud size={14} aria-hidden="true" />
              Publish
            </Button>
          )}
          {hasOverflowActions && (
            <EditorOverflowMenu
              zip={zip}
              theme={theme}
              showConsole={showConsole}
              savedLayout={savedLayout}
              formatMode={formatMode}
              onSelectFormatMode={handleSelectFormatMode}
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
          {onToolChange && (
            <button
              type="button"
              className={`editor-shell__statusbar__btn${formatMode !== 'game' ? ' is-on' : ''}`}
              onClick={() => {
                const idx = FORMAT_MODES.findIndex(m => m.id === formatMode);
                const next = FORMAT_MODES[(idx + 1) % FORMAT_MODES.length];
                if (next) handleSelectFormatMode(next.id);
              }}
              title={`Studio focus: ${activeFormatMeta.label} — ${activeFormatMeta.description} (UI-only filter; all projects are standard .pxz Spritz cartridges. Click or press Ctrl+Shift+M to cycle)`}
              aria-label={`Studio format: ${activeFormatMeta.label}. Click to cycle format mode.`}
            >
              Format: {activeFormatMeta.label}
            </button>
          )}
          {zip && project?.pocketProfile?.ready && (
            <span
              className="editor-shell__statusbar__item editor-shell__pocket-badge"
              title="Validated against Pixospritz Pocket Profile (RG353V 640×480, 128 MB RAM, GLES 3.0, Lua 5.4)"
            >
              {project.pocketProfile.badge || 'Pocket Ready ✓'}
            </span>
          )}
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

      {tabMenu?.data?.tab &&
        (() => {
          const { tab, dirty, isToolTab } = tabMenu.data;
          const resolvedTool = isToolTab ? getTool(tab.id) : resolveToolForFile(tab.id);
          const otherTabs = tabs.filter(t => t.id !== tab.id);
          const savedTabs = tabs.filter(t => !dirtyPaths.includes(t.id));
          return (
            <ContextMenu
              x={tabMenu.x}
              y={tabMenu.y}
              ariaLabel={`Tab actions for ${tab.label}`}
              header={{
                title: tab.label,
                subtitle: tab.id,
                badge: dirty ? 'Unsaved' : isToolTab ? 'Tool' : 'Document',
                icon: isToolTab ? <Wrench size={13} /> : <FileText size={13} />,
              }}
              info={[
                {
                  label: 'Editor',
                  value: resolvedTool?.title || (isToolTab ? 'Workspace Tool' : 'Document'),
                },
                { label: 'Status', value: dirty ? 'Modified (unsaved)' : 'Saved' },
                { label: 'Open Tabs', value: `${tabs.length}` },
              ]}
              items={[
                {
                  id: 'save-tab',
                  label: 'Save Document',
                  icon: <Save size={13} />,
                  shortcut: formatShortcut('Ctrl+S'),
                  disabled: !onSave || !dirty,
                  onClick: () => {
                    if (tab.id !== activeTabId) onSelectTab?.(tab.id);
                    handleSave();
                  },
                },
                {
                  id: 'save-all',
                  label: `Save All (${dirtyPaths.length})`,
                  icon: <Save size={13} />,
                  shortcut: formatShortcut('Ctrl+Shift+S'),
                  hidden: !onSaveAll || !isDirty,
                  onClick: () => onSaveAll?.(),
                },
                {
                  id: 'open-raw',
                  label: 'Open as Raw Text',
                  icon: <Code2 size={13} />,
                  hidden: isToolTab || !onOpenAsText,
                  onClick: () => {
                    if (tab.id !== activeTabId) onSelectTab?.(tab.id);
                    onOpenAsText?.(tab.id);
                  },
                },
                {
                  id: 'copy-path',
                  label: 'Copy Path',
                  icon: <Copy size={13} />,
                  onClick: () => copyTextToClipboard(tab.id, toast, `Copied ${tab.id}`),
                },
                { type: 'separator' },
                {
                  id: 'close-tab',
                  label: 'Close Tab',
                  icon: <X size={13} />,
                  shortcut: formatShortcut('Ctrl+W'),
                  hidden: !onCloseTab,
                  onClick: () => onCloseTab?.(tab.id),
                },
                {
                  id: 'close-others',
                  label: `Close Other Tabs (${otherTabs.length})`,
                  icon: <XCircle size={13} />,
                  hidden: !onCloseTab || otherTabs.length === 0,
                  onClick: () => otherTabs.forEach(t => onCloseTab?.(t.id)),
                },
                {
                  id: 'close-saved',
                  label: `Close Saved Tabs (${savedTabs.length})`,
                  icon: <Check size={13} />,
                  hidden: !onCloseTab || savedTabs.length === 0,
                  onClick: () => savedTabs.forEach(t => onCloseTab?.(t.id)),
                },
                {
                  id: 'close-all',
                  label: 'Close All Tabs',
                  icon: <XCircle size={13} />,
                  danger: true,
                  hidden: !onCloseTab || tabs.length <= 1,
                  onClick: () => tabs.forEach(t => onCloseTab?.(t.id)),
                },
              ]}
              onClose={closeTabMenu}
            />
          );
        })()}
    </div>
  );
}
