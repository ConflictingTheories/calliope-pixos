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

import React, { useState, useCallback, useEffect } from 'react';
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
  const activeDocumentDirty = dirtyPaths.includes(project?.selectedAssetId);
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
    if (isNarrow && assetsOpen && inspectorOpen) setInspectorOpen(false);
  }, [assetsOpen, inspectorOpen, isNarrow]);

  useEffect(() => {
    if (project?.selectedAssetId) setInspectorOpen(true);
  }, [project?.selectedAssetId]);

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

  return (
    <div className="editor-shell">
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
              disabled={!zip || !activeDocumentDirty}
              aria-label="Save"
            >
              {activeDocumentDirty ? '● Save' : zip ? '✓ Saved' : 'Save'}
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

          {validationState === 'pending' ? (
            <span
              className="editor-shell__pill editor-shell__pill--status editor-shell__validation"
              role="status"
            >
              Validation not run
            </span>
          ) : errorCount > 0 || warningCount > 0 ? (
            <span
              className="editor-shell__pill editor-shell__pill--alert editor-shell__validation"
              role="status"
              aria-live="polite"
            >
              {errorCount} errors · {warningCount} warnings
            </span>
          ) : (
            <span
              className="editor-shell__pill editor-shell__pill--ok editor-shell__validation"
              role="status"
              aria-live="polite"
            >
              Project valid
            </span>
          )}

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
          {!assetsOpen && (
            <div className="editor-shell__panel-reopen">
              {onToggleAssets && (
                <Button
                  appearance="subtle"
                  size="sm"
                  onClick={() => handleAssetsVisibility(true)}
                  aria-expanded={false}
                  aria-controls="editor-assets-panel"
                >
                  Show assets
                </Button>
              )}
              {!inspectorOpen && (
                <Button
                  appearance="subtle"
                  size="sm"
                  onClick={() => handleInspectorVisibility(true)}
                  aria-expanded={false}
                >
                  Show inspector
                </Button>
              )}
            </div>
          )}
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
        {inspectorOpen && !assetsOpen && (
          <div className="editor-shell__panel-reopen editor-shell__panel-reopen--inspector">
            <Button
              appearance="subtle"
              size="sm"
              onClick={() => handleInspectorVisibility(false)}
              aria-expanded
            >
              Hide inspector
            </Button>
          </div>
        )}
        {!inspectorOpen && assetsOpen && (
          <div className="editor-shell__inspector-reopen">
            <Button
              appearance="subtle"
              size="sm"
              onClick={() => handleInspectorVisibility(true)}
              aria-expanded={false}
            >
              Show inspector
            </Button>
          </div>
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
