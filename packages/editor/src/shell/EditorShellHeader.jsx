/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Command,
  Clapperboard,
  Download,
  Gamepad2,
  Play,
  Save,
  Undo,
  Redo,
  UploadCloud,
} from 'lucide-react';
import { Button, Tooltip } from '@pixospritz/ui';
import HistoryPopover from './HistoryPopover.jsx';
import EditorOverflowMenu from './EditorOverflowMenu.jsx';
import { formatShortcut } from './commands/keymap.js';
import { playUndoTick } from '../shared/utils/uiSfx.js';

/**
 * Top header bar for EditorShell: brand, workspace tool pills, play/save/undo transport,
 * quick export/publish controls, overflow menu, and validation status pill.
 */
export default function EditorShellHeader({
  zip,
  manifest,
  theme,
  showConsole,
  savedLayout,
  formatMode,
  handleSelectFormatMode,
  activeWorkspace,
  canonicalActiveTool,
  openToolIds,
  activeTabId,
  activeTabLabel,
  isDirty,
  dirtyPaths,
  hasIssues,
  validationState,
  validationText,
  validationShort,
  hasOverflowActions,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  historyStacks,
  onToolChange,
  onPlay,
  onPlayGame,
  handlePlay,
  onUndo,
  onRedo,
  onUndoScope,
  onRedoScope,
  onSave,
  handleSave,
  onOpenCommandPalette,
  onExport,
  handleExport,
  onExportVerticalClip,
  onPublishPixoverse,
  onOpenPackage,
  onOpenGlobalSearch,
  onToggleConsole,
  onOpenShortcutHelp,
  onOpenGettingStarted,
  onValidate,
  onOpenAssetImport,
  onOpenTriggerDrawer,
  onOpenWorld,
  onOpenSkyboxEditor,
  onOpenSettings,
  onToggleTheme,
  applyLayout,
  saveCurrentLayout,
  clearSavedLayout,
  openProblemsDock,
  toast,
}) {
  return (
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
  );
}
