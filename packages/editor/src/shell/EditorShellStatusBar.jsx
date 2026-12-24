/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { FORMAT_MODES } from './perspectives.js';
import { getTool } from './toolRegistry.js';
import { ARM_MAX_PACKAGE_BYTES } from '../core/validation/preflightValidator.js';

/**
 * Formats a byte count into a human-readable KB/MB string.
 * @param {number} bytes - Byte count.
 * @returns {string|null}
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Bottom Status Bar for EditorShell.
 * Displays active package/tool, ARM cartridge byte budget, autosave toggle,
 * Save All shortcut, Studio format mode cycler, Pocket Ready badge, and Problems trigger.
 */
export default function EditorShellStatusBar({
  zip,
  manifest,
  activeTool,
  cartridgeBytes,
  autosaveEnabled,
  onToggleAutosave,
  isDirty,
  dirtyPathsCount,
  onSaveAll,
  onToolChange,
  formatMode,
  activeFormatMeta,
  onSelectFormatMode,
  runtimeCaps = null,
  onToggleLocalStealth = null,
  onOpenNetworkEditor = null,
  pocketProfile,
  hasIssues,
  errorCount,
  warningCount,
  openProblemsDock,
}) {
  return (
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
            Save All ({dirtyPathsCount})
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
              if (next) onSelectFormatMode(next.id);
            }}
            title={`Studio focus: ${activeFormatMeta.label} — ${activeFormatMeta.description} (UI-only filter; all projects are standard .pxz Spritz cartridges. Click or press Ctrl+Shift+M to cycle)`}
            aria-label={`Studio format: ${activeFormatMeta.label}. Click to cycle format mode.`}
          >
            Format: {activeFormatMeta.label}
          </button>
        )}
        {runtimeCaps && onToggleLocalStealth && (
          <button
            type="button"
            className={`editor-shell__statusbar__btn${runtimeCaps.isOffline ? ' is-on' : ''}`}
            onClick={onToggleLocalStealth}
            disabled={runtimeCaps.isDesktop && !runtimeCaps.isStealthMode && runtimeCaps.isOffline}
            title={
              runtimeCaps.disabledReason ||
              'Switch between Cloud Studio and 100% Local / Self-Hosted mode'
            }
            aria-pressed={Boolean(runtimeCaps.isStealthMode)}
            aria-label={`Runtime mode: ${runtimeCaps.modeLabel}`}
          >
            {runtimeCaps.modeLabel}
          </button>
        )}
        {zip && onOpenNetworkEditor && (
          <button
            type="button"
            className="editor-shell__statusbar__btn"
            onClick={onOpenNetworkEditor}
            title="Open Self-Hosted Server, LAN QR Join & Multiplayer settings"
            aria-label="Self-Hosted & LAN settings"
          >
            Self-Hosted / LAN
          </button>
        )}
        {zip && pocketProfile?.ready && (
          <span
            className="editor-shell__statusbar__item editor-shell__pocket-badge"
            title="Validated against Pixospritz Pocket Profile (RG353V 640×480, 128 MB RAM, GLES 3.0, Lua 5.4)"
          >
            {pocketProfile.badge || 'Pocket Ready ✓'}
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
  );
}
