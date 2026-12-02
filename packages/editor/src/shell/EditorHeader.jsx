/*
 * ---------------------------------------------------------------
 *             PixoSpritz – Editor – EditorHeader
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Top action bar of the main editing area. Shows the active document
 * title, shell-wide actions (undo/redo, AI generator, console toggle),
 * export/dirty status, and the package validation report.
 *
 * All styling resolves through the Forge design tokens in
 * src/design-system/design-system.css — no inline magic colors.
 */

import React from 'react';
import { Button } from '../ui';
import './EditorHeader.css';

export function EditorHeader({
  activeTabLabel,
  canUndo,
  canRedo,
  dirtyCount,
  errorCount,
  warningCount,
  showConsole,
  onToggleConsole,
  onRunAI,
  onUndo,
  onRedo,
  onPlay,
  onExport,
  onOpenWorld,
  onOpenSettings,
}) {
  const isDirty = dirtyCount > 0;

  return (
    <header className="editor-header">
      <div className="editor-header__title">
        <span className="editor-header__label">Active file</span>
        <strong className="editor-header__value">{activeTabLabel}</strong>
      </div>

      <div className="editor-header__actions">
        {onPlay && (
          <Button
            appearance="primary"
            size="sm"
            onClick={onPlay}
            title="Play / Test Scene (Ctrl+T)"
            aria-label="Play Scene"
            style={{ fontWeight: 600 }}
          >
            ▶ Play
          </Button>
        )}

        {onOpenWorld && (
          <Button
            appearance="subtle"
            size="sm"
            onClick={onOpenWorld}
            title="World & Linkages Overview"
            aria-label="World Overview"
          >
            🌐 World
          </Button>
        )}

        {/* Shell undo/redo — wired to the CommandBus. */}
        <Button
          appearance="subtle"
          size="sm"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          ↩ Undo
        </Button>
        <Button
          appearance="subtle"
          size="sm"
          disabled={!canRedo}
          onClick={onRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
          className="editor-header__action--gap"
        >
          ↪ Redo
        </Button>

        <Button
          appearance="subtle"
          size="sm"
          active={false}
          onClick={onRunAI}
          title="Open AI Asset Generator"
          aria-label="AI Asset Generator"
        >
          AI Generate
        </Button>

        {onExport && (
          <Button
            appearance="subtle"
            size="sm"
            onClick={onExport}
            title="Export package as .pxz or .zip"
            aria-label="Export Package"
          >
            📦 Export
          </Button>
        )}

        {onOpenSettings && (
          <Button
            appearance="subtle"
            size="sm"
            onClick={onOpenSettings}
            title="Project Manifest Settings"
            aria-label="Settings"
          >
            ⚙ Settings
          </Button>
        )}

        {/* Export status indicator. */}
        <span
          className={`editor-header__pill editor-header__pill--${isDirty ? 'dirty' : 'clean'}`}
          onClick={onExport}
          style={{ cursor: onExport ? 'pointer' : 'default' }}
          title={
            isDirty
              ? `${dirtyCount} file(s) modified since last export — Click to export`
              : 'All files in sync with export — Click to export'
          }
        >
          {isDirty ? `⚠ ${dirtyCount} modified` : '✓ Export ready'}
        </span>

        <Button
          appearance="subtle"
          size="sm"
          active={showConsole}
          onClick={onToggleConsole}
          title="Toggle Console Panel"
          aria-label="Toggle console"
        >
          Console
        </Button>

        {(errorCount > 0 || warningCount > 0) && (
          <div className="editor-header__validation">
            <span className="editor-header__validation__count">{errorCount} errors</span>
            {warningCount > 0 && (
              <span className="editor-header__validation__count">{warningCount} warnings</span>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

export default EditorHeader;
