/*
 * ---------------------------------------------------------------
 *             PixoSpritz – Editor – EditorShell Layout
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * The EditorShell is the top-level layout container for the editor.
 * It defines the canonical PixoSpritz editing workspace:
 *
 *   ┌─────────────┬─────────────────────────┬──────────────┐
 *   │   Rail      │     Main Workspace      │  Inspector   │
 *   │ (Tools)     │  Header + Tabs + Canvas │  (Properties)│
 *   │             │                         │              │
 *   └─────────────┴─────────────────────────┴──────────────┘
 *   │  Assets Panel (collapsible left sidebar)                │
 *   └─────────────┴───────────────────────────────────────────┘
 *   │ Console Panel (collapsible bottom strip)                │
 *   └───────────────────────────────────────────────────────────┘
 *
 * Design principles (aligned with PixoSpritz domain):
 *  • One clear path: Rail tool → Asset → Edit in workspace → Inspector tweaks → Play
 *  • Domain-aligned categories: World, Map, Sprite, Tile, Script, Cutscene, Mode, Model
 *  • Smart wiring: cross-asset links are clickable, validation is proactive, defaults are sane
 *  • AX/DX friendly: consistent props, self-documenting components, stable event names
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Button } from '../ui';
import { useToast } from '../shared/components/Toast.jsx';
import IconRail from './IconRail.jsx';
import AssetCatalog from './AssetCatalog.jsx';
import ConsolePanel from '../script-editor/ConsolePanel.jsx';

/**
 * EditorShell - Consistent layout container for all editor tools.
 *
 * Provides the shared chrome (rail, header, tabs, inspector, console, assets)
 * and coordinates cross-tool communication via a shared project context.
 *
 * @param {Object} props
 * @param {React.ReactNode} props.children - The active tool's content
 * @param {Object} props.project - Current project context { zip, manifest, dirtyPaths }
 * @param {Function} props.onSave - Save handler
 * @param {Function} props.onExport - Export handler
 * @param {Function} props.onPlay - Play/test handler
 * @param {Function} props.onToolChange - Called when the active rail tool changes
 * @param {Function} props.onAssetSelect - Opens the selected package asset
 * @param {Function} props.onAssetLink - Opens a linked package asset
 * @param {Function} props.onAssetAdd - Opens the new-file dialog
 * @param {Function} props.onAssetImport - Opens the asset file picker
 * @param {Function} props.onAssetDelete - Deletes the active package asset
 * @param {Function} props.onAssetsDropFiles - Imports dropped files
 * @param {string} props.activeTabLabel - Label for the active tab
 * @param {boolean} props.showConsole - Whether the console panel is visible
 * @param {Function} props.onToggleConsole - Toggle console visibility
 */
export default function EditorShell({
  children,
  className = '',
  project,
  onSave,
  onExport,
  onPlay,
  onPlayGame,
  onToolChange,
  activeTool = 'map-editor',
  assetsOpen = true,
  onToggleAssets,
  onAssetSelect,
  onAssetLink,
  onAssetAdd,
  onAssetImport,
  onAssetDelete,
  onAssetsDropFiles,
  onOpenPackage,
  onOpenCommandPalette,
  onOpenSkyboxEditor,
  onOpenShortcutHelp,
  onOpenGettingStarted,
  onOpenWorld,
  onOpenSettings,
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
  const { zip, manifest, dirtyPaths = [] } = project || {};
  const toast = useToast();
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [isNarrow, setIsNarrow] = useState(
    () =>
      typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 900px)').matches)
  );

  const isDirty = dirtyPaths.length > 0;
  const errorCount = project?.errorCount ?? 0;
  const warningCount = project?.warningCount ?? 0;
  const validationState = project?.validationState || 'pending';
  const hasOverflowActions = Boolean(
    onOpenCommandPalette ||
    onOpenSkyboxEditor ||
    onOpenShortcutHelp ||
    onOpenGettingStarted ||
    onOpenWorld ||
    onOpenSettings ||
    onExport ||
    onValidate ||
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

  // On a narrow viewport only one drawer can be visible. When the user
  // selects a *different* asset, swap the assets drawer for the inspector
  // instead of silently doing nothing. The first run only establishes the
  // wide-screen inspector default so the initial assets drawer is kept.
  const lastSelectedRef = useRef(undefined);
  useEffect(() => {
    const selected = project?.selectedAssetId;
    if (!selected) return;
    if (lastSelectedRef.current === undefined) {
      lastSelectedRef.current = selected;
      if (!isNarrow) setInspectorOpen(true);
      return;
    }
    if (selected === lastSelectedRef.current) return;
    lastSelectedRef.current = selected;
    if (isNarrow) onToggleAssets?.(false);
    setInspectorOpen(true);
  }, [project?.selectedAssetId, isNarrow, onToggleAssets]);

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

  const handleSave = useCallback(async () => {
    if (onSave) {
      try {
        await onSave();
      } catch (err) {
        toast.error(`Save failed: ${err.message}`);
      }
    }
  }, [onSave, toast]);

  const handleExport = useCallback(() => onExport?.(), [onExport]);

  const handlePlay = useCallback(() => onPlay?.(), [onPlay]);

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
        document.getElementById(tabDomId(target.id))?.focus();
      });
    },
    [tabs, onSelectTab, tabDomId]
  );

  const hasIssues = validationState !== 'pending' && (errorCount > 0 || warningCount > 0);
  const validationText =
    validationState === 'pending'
      ? 'Validation not run'
      : hasIssues
        ? `${errorCount} errors · ${warningCount} warnings`
        : 'Project valid';
  const validationShort =
    validationState === 'pending'
      ? 'Not run'
      : hasIssues
        ? `${errorCount + warningCount} issues`
        : 'Valid';

  return (
    <div className={`editor-shell ${className}`.trim()}>
      {/* ================================================================
         TOP HEADER BAR
         ================================================================ */}
      <header className="editor-shell__header">
        <div className="editor-shell__brand">
          <span className="editor-shell__brand__mark">Pixo</span>
          <span className="editor-shell__brand__name">{manifest?.title || 'Spritz Studio'}</span>
        </div>

        <div className="editor-shell__header__center">
          <span className="editor-shell__header__label">Active: {activeTabLabel}</span>
        </div>

        <div className="editor-shell__header__actions">
          {onOpenPackage && (
            <Button appearance="subtle" size="sm" onClick={onOpenPackage}>
              Open Package
            </Button>
          )}
          {onOpenCommandPalette && (
            <Button
              className="editor-shell__action--secondary"
              appearance="subtle"
              size="sm"
              onClick={onOpenCommandPalette}
              aria-label="Open command palette"
              title="Open command palette (Ctrl+K)"
            >
              Commands
            </Button>
          )}
          {onOpenShortcutHelp && (
            <Button
              className="editor-shell__action--secondary"
              appearance="subtle"
              size="sm"
              onClick={onOpenShortcutHelp}
              aria-label="Show keyboard shortcuts"
              title="Show keyboard shortcuts"
            >
              Shortcuts
            </Button>
          )}
          {onPlay && (
            <Button
              appearance="primary"
              size="sm"
              onClick={handlePlay}
              disabled={!zip}
              title="Play / Test Scene (Ctrl+T)"
              aria-label="Play Scene"
            >
              ▶ Play
            </Button>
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
              ▶ Play Game
            </Button>
          )}
          {onOpenGettingStarted && (
            <Button
              className="editor-shell__action--secondary"
              appearance="subtle"
              size="sm"
              onClick={onOpenGettingStarted}
              title="Open the getting started guide"
            >
              Guide
            </Button>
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
              Export
            </Button>
          )}

          {onSave && (
            <Button
              appearance="subtle"
              size="sm"
              onClick={handleSave}
              title="Save (Ctrl+S)"
              disabled={!zip || !isDirty}
              aria-label="Save"
            >
              {isDirty ? '● Save' : zip ? '✓ Saved' : 'Save'}
            </Button>
          )}

          {onToggleConsole && (
            <Button
              className="editor-shell__action--secondary"
              appearance="subtle"
              size="sm"
              active={showConsole}
              onClick={() => onToggleConsole(!showConsole)}
              title="Toggle Console"
              aria-label="Toggle console"
              aria-expanded={showConsole}
            >
              Console
            </Button>
          )}
          {hasOverflowActions && (
            <details className="editor-shell__overflow-menu">
              <summary aria-label="More editor actions">More</summary>
              <div className="editor-shell__overflow-menu__items" aria-label="More editor actions">
                {onValidate && (
                  <Button appearance="subtle" size="sm" onClick={onValidate}>
                    Validate package
                  </Button>
                )}
                {onExport && (
                  <Button appearance="subtle" size="sm" onClick={handleExport} disabled={!zip}>
                    Export package
                  </Button>
                )}
                {onToggleConsole && (
                  <Button
                    appearance="subtle"
                    size="sm"
                    onClick={() => onToggleConsole(!showConsole)}
                    aria-expanded={showConsole}
                  >
                    {showConsole ? 'Hide console' : 'Show console'}
                  </Button>
                )}
                {onOpenWorld && (
                  <Button appearance="subtle" size="sm" onClick={onOpenWorld}>
                    World overview
                  </Button>
                )}
                {onOpenSkyboxEditor && (
                  <Button appearance="subtle" size="sm" onClick={onOpenSkyboxEditor}>
                    Skybox editor
                  </Button>
                )}
                {onOpenSettings && (
                  <Button appearance="subtle" size="sm" onClick={onOpenSettings}>
                    Project settings
                  </Button>
                )}
                {onOpenCommandPalette && (
                  <Button appearance="subtle" size="sm" onClick={onOpenCommandPalette}>
                    Commands
                  </Button>
                )}
                {onOpenShortcutHelp && (
                  <Button appearance="subtle" size="sm" onClick={onOpenShortcutHelp}>
                    Shortcuts
                  </Button>
                )}
                {onOpenGettingStarted && (
                  <Button appearance="subtle" size="sm" onClick={onOpenGettingStarted}>
                    Getting started
                  </Button>
                )}
              </div>
            </details>
          )}

          <span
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
            title={`${validationText}. Use More → Validate package to re-check.`}
          >
            <span className="editor-shell__pill-long">{validationText}</span>
            <span className="editor-shell__pill-short">{validationShort}</span>
          </span>

          <span
            className="editor-shell__pill editor-shell__pill--status editor-shell__project-status"
            data-validation-state={validationState}
            role="status"
            aria-live="polite"
          >
            {!zip
              ? 'No package open'
              : isDirty
                ? `${dirtyPaths.length} unsaved`
                : 'All changes saved'}
          </span>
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
            assetsOpen={assetsOpen}
            onToggleAssets={handleAssetsVisibility}
          />
        </nav>

        {/* Left Collapsible: Assets Panel */}
        {assetsOpen && (
          <aside
            className="editor-shell__assets"
            id="editor-assets-panel"
            aria-label="Project assets"
            role={isNarrow ? 'dialog' : undefined}
          >
            {isNarrow && (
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
            )}
            <AssetCatalog
              categories={project?.assetCategories ?? []}
              selectedId={project?.selectedAssetId ?? null}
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

        {/* Center: Main Workspace (tool content + tabs) */}
        <main className="editor-shell__main">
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
                  ☰
                </Button>
              )}
              <Button
                appearance="subtle"
                size="sm"
                onClick={() => handleInspectorVisibility(!inspectorOpen)}
                aria-expanded={inspectorOpen}
                aria-label={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
                title={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
              >
                ◧
              </Button>
            </div>
            {tabs.length > 0 && (
              <nav className="editor-tabbar" role="tablist" aria-label="Open documents">
                {tabs.map(tab => {
                  const active = tab.id === activeTabId;
                  const dirty = dirtyPaths.includes(tab.id);
                  return (
                    <div
                      key={tab.id}
                      className={`editor-tab${active ? ' is-active' : ''}`}
                      role="presentation"
                      data-tab-id={tab.id}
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
                        title={tab.id}
                      >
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
                          title="Close document (Ctrl+W)"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </nav>
            )}
          </div>
          <div className="editor-shell__tool-stage">{children}</div>
        </main>

        {/* Right: Inspector Panel */}
        {inspectorOpen && (
          <aside
            className="editor-shell__inspector"
            role={isNarrow ? 'dialog' : undefined}
            aria-label={isNarrow ? 'Inspector' : undefined}
          >
            {isNarrow && (
              <div className="editor-shell__drawer-switch">
                <Button
                  appearance="subtle"
                  size="sm"
                  onClick={() => handleAssetsVisibility(true)}
                  aria-expanded={false}
                >
                  Switch to assets
                </Button>
              </div>
            )}
            <div className="editor-shell__inspector__header">
              <h3>{project?.selectedAsset ? 'Asset inspector' : 'Inspector'}</h3>
              <button
                className="editor-shell__inspector__collapse"
                onClick={() => handleInspectorVisibility(false)}
                title="Collapse inspector"
                aria-label="Collapse inspector"
                aria-expanded="true"
              >
                ×
              </button>
            </div>
            <div className="editor-shell__inspector__body">
              {project?.selectedAsset ? (
                <>
                  <dl className="editor-shell__inspector__details">
                    <dt>Package asset</dt>
                    <dd>{project.selectedAsset.name}</dd>
                    <dt>Type</dt>
                    <dd>{project.selectedAsset.category}</dd>
                    <dt>Package path</dt>
                    <dd>
                      <code>{project.selectedAsset.path}</code>
                    </dd>
                  </dl>
                  {(project.selectedAsset.links?.length > 0 ||
                    project.selectedAsset.referencedBy?.length > 0) && (
                    <section
                      className="editor-shell__inspector__related"
                      aria-label="Related package assets"
                    >
                      <h4>Related assets</h4>
                      {project.selectedAsset.links?.length > 0 && (
                        <div className="editor-shell__inspector__link-group">
                          <span>Uses</span>
                          {project.selectedAsset.links.map(link => (
                            <button
                              key={`${link.type}:${link.target}`}
                              type="button"
                              onClick={() => onAssetLink?.(link.target, link.label)}
                              title={`Open ${link.target}`}
                            >
                              {link.label}
                              <small>{link.type}</small>
                            </button>
                          ))}
                        </div>
                      )}
                      {project.selectedAsset.referencedBy?.length > 0 && (
                        <div className="editor-shell__inspector__link-group">
                          <span>Used by</span>
                          {project.selectedAsset.referencedBy.map(link => (
                            <button
                              key={link.path}
                              type="button"
                              onClick={() => onAssetLink?.(link.path, link.label)}
                              title={`Open ${link.path}`}
                            >
                              {link.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </>
              ) : (
                <div className="editor-shell__inspector__empty">
                  <p>Select a package asset to see its details and connections.</p>
                  <p>Maps are zones; scripts and cutscenes connect them into a playable world.</p>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* ================================================================
         CONSOLE PANEL (bottom)
         ================================================================ */}
      {showConsole && (
        <section className="editor-shell__console" aria-label="Developer Console">
          <div className="editor-shell__console__header">
            <span>Developer Console</span>
            {onToggleConsole && (
              <button
                className="editor-shell__console__close"
                onClick={() => onToggleConsole(false)}
                title="Close console"
                aria-label="Close console"
              >
                ✕
              </button>
            )}
          </div>
          <ConsolePanel
            messages={consoleState?.messages || []}
            onClear={consoleState?.clear}
            isRunning={consoleState?.isRunning}
            readOnly
          />
        </section>
      )}
    </div>
  );
}
