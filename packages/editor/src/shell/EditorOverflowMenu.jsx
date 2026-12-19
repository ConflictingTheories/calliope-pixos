/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – EditorOverflowMenu
 * Header "More" overflow menu with keyboard arrow navigation,
 * layout presets, UI SFX toggle, and theme switcher.
 */

import { memo, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  BookOpen,
  FolderOpen,
  Globe,
  Keyboard,
  Moon,
  MoreHorizontal,
  Search,
  Settings,
  Sun,
  Terminal,
  Upload,
  Zap,
} from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { isUiSfxEnabled, setUiSfxEnabled, playSaveChime } from '../shared/utils/uiSfx.js';

function EditorOverflowMenuImpl({
  zip,
  theme,
  showConsole,
  savedLayout,
  onOpenPackage,
  onOpenGlobalSearch,
  onToggleConsole,
  onOpenShortcutHelp,
  onOpenGettingStarted,
  onValidate,
  onOpenAssetImport,
  onOpenTriggerDrawer,
  onExport,
  handleExport,
  onOpenWorld,
  onOpenSkyboxEditor,
  onOpenSettings,
  onToggleTheme,
  applyLayout,
  saveCurrentLayout,
  clearSavedLayout,
}) {
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [uiSfxOn, setUiSfxOn] = useState(() => isUiSfxEnabled());
  const moreMenuRef = useRef(null);

  useEffect(() => {
    if (!moreMenuOpen) return undefined;
    const onDocDown = e => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = e => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen]);

  const runAndClose = fn => () => {
    setMoreMenuOpen(false);
    fn();
  };

  return (
    <div className="editor-shell__overflow-menu" ref={moreMenuRef}>
      <Button
        appearance="subtle"
        size="sm"
        aria-label="More editor actions"
        aria-haspopup="menu"
        aria-expanded={moreMenuOpen}
        onClick={() => setMoreMenuOpen(v => !v)}
      >
        <MoreHorizontal size={14} aria-hidden="true" />
        More
      </Button>
      {moreMenuOpen && (
        <div
          className="editor-shell__overflow-menu__items"
          role="menu"
          aria-label="More editor actions"
          onKeyDown={e => {
            const items = Array.from(
              e.currentTarget.querySelectorAll('[role="menuitem"]:not(:disabled)')
            );
            if (items.length === 0) return;
            const idx = items.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              items[(idx + 1 + items.length) % items.length]?.focus();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              items[(idx - 1 + items.length) % items.length]?.focus();
            } else if (e.key === 'Home') {
              e.preventDefault();
              items[0]?.focus();
            } else if (e.key === 'End') {
              e.preventDefault();
              items[items.length - 1]?.focus();
            }
          }}
        >
          {onOpenPackage && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenPackage)}
            >
              <FolderOpen size={13} aria-hidden="true" />
              Open Package…
            </Button>
          )}
          {onOpenGlobalSearch && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenGlobalSearch)}
            >
              <Search size={13} aria-hidden="true" />
              Search content (Ctrl+P)
            </Button>
          )}
          {onToggleConsole && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(() => onToggleConsole(!showConsole))}
            >
              <Terminal size={13} aria-hidden="true" />
              {showConsole ? 'Hide Console & Problems' : 'Show Console & Problems'}
            </Button>
          )}
          {onOpenShortcutHelp && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenShortcutHelp)}
            >
              <Keyboard size={13} aria-hidden="true" />
              Keyboard shortcuts (Shift+?)
            </Button>
          )}
          {onOpenGettingStarted && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenGettingStarted)}
            >
              <BookOpen size={13} aria-hidden="true" />
              Help & learning hub
            </Button>
          )}
          {onValidate && (
            <Button appearance="subtle" size="sm" role="menuitem" onClick={runAndClose(onValidate)}>
              Validate package
            </Button>
          )}
          {onOpenAssetImport && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenAssetImport)}
            >
              <Upload size={13} aria-hidden="true" />
              Import Tiled / LDtk / Aseprite / glTF…
            </Button>
          )}
          {onOpenTriggerDrawer && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenTriggerDrawer)}
            >
              <Zap size={13} aria-hidden="true" />
              Triggers & Script Links…
            </Button>
          )}
          {onExport && (
            <Button
              className="editor-shell__overflow-compact-only"
              appearance="subtle"
              size="sm"
              role="menuitem"
              disabled={!zip}
              onClick={runAndClose(handleExport)}
            >
              Export package
            </Button>
          )}
          {onOpenWorld && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenWorld)}
            >
              <Globe size={13} aria-hidden="true" />
              World overview
            </Button>
          )}
          {onOpenSkyboxEditor && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenSkyboxEditor)}
            >
              Skybox editor
            </Button>
          )}
          {onOpenSettings && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onOpenSettings)}
            >
              <Settings size={13} aria-hidden="true" />
              Project settings
            </Button>
          )}
          <span className="editor-shell__overflow-menu__label" role="presentation">
            Workspace layout
          </span>
          <Button
            appearance="subtle"
            size="sm"
            role="menuitem"
            onClick={runAndClose(() => applyLayout('authoring'))}
          >
            Authoring (assets + inspector)
          </Button>
          <Button
            appearance="subtle"
            size="sm"
            role="menuitem"
            onClick={runAndClose(() => applyLayout('canvas'))}
          >
            Canvas (maximize the map)
          </Button>
          <Button
            appearance="subtle"
            size="sm"
            role="menuitem"
            onClick={runAndClose(() => applyLayout('debug'))}
          >
            Debug (console)
          </Button>
          <Button
            appearance="subtle"
            size="sm"
            role="menuitem"
            onClick={runAndClose(saveCurrentLayout)}
          >
            Save current layout
          </Button>
          {savedLayout && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(() => applyLayout('saved'))}
            >
              Restore saved layout
            </Button>
          )}
          {savedLayout && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(clearSavedLayout)}
            >
              Clear saved layout
            </Button>
          )}
          <Button
            appearance="subtle"
            size="sm"
            role="menuitem"
            onClick={() => {
              const next = !uiSfxOn;
              setUiSfxOn(next);
              setUiSfxEnabled(next);
              if (next) playSaveChime();
              setMoreMenuOpen(false);
            }}
          >
            {uiSfxOn ? 'UI Sound Effects: On' : 'UI Sound Effects: Off'}
          </Button>
          {onToggleTheme && (
            <Button
              appearance="subtle"
              size="sm"
              role="menuitem"
              onClick={runAndClose(onToggleTheme)}
            >
              {theme === 'light' ? (
                <Moon size={13} aria-hidden="true" />
              ) : (
                <Sun size={13} aria-hidden="true" />
              )}
              {theme === 'light' ? 'Switch to Dark theme' : 'Switch to Light theme'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

EditorOverflowMenuImpl.propTypes = {
  zip: PropTypes.object,
  theme: PropTypes.string,
  showConsole: PropTypes.bool,
  savedLayout: PropTypes.object,
  onOpenPackage: PropTypes.func,
  onOpenGlobalSearch: PropTypes.func,
  onToggleConsole: PropTypes.func,
  onOpenShortcutHelp: PropTypes.func,
  onOpenGettingStarted: PropTypes.func,
  onValidate: PropTypes.func,
  onOpenAssetImport: PropTypes.func,
  onOpenTriggerDrawer: PropTypes.func,
  onExport: PropTypes.func,
  handleExport: PropTypes.func.isRequired,
  onOpenWorld: PropTypes.func,
  onOpenSkyboxEditor: PropTypes.func,
  onOpenSettings: PropTypes.func,
  onToggleTheme: PropTypes.func,
  applyLayout: PropTypes.func.isRequired,
  saveCurrentLayout: PropTypes.func.isRequired,
  clearSavedLayout: PropTypes.func.isRequired,
};

export const EditorOverflowMenu = memo(EditorOverflowMenuImpl);
EditorOverflowMenu.displayName = 'EditorOverflowMenu';

export default EditorOverflowMenu;
