import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import PixosClient from 'pixospritz-core';
import ErrorBoundary from './ErrorBoundary.jsx';
import SaveAvatarDrawer from './SaveAvatarDrawer.jsx';
import { resolvePackageAssetUrl, buildStudioRemixUrl } from '../manifest-url.js';

const DEFAULT_CONTROLS = [
  { action: 'Move', binding: 'WASD / Arrow Keys / Gamepad D-Pad' },
  { action: 'Interact / Confirm', binding: 'E / Enter / Space' },
  { action: 'Camera Rotate / Pitch', binding: 'Q / R · C' },
  { action: 'Menu / Back', binding: 'Escape' },
];

function resolveControlsList(manifest) {
  if (Array.isArray(manifest?.controls) && manifest.controls.length > 0) {
    return manifest.controls.map(item => ({
      action: item.action || item.label || 'Action',
      binding: item.binding || item.keys || '',
    }));
  }
  if (manifest?.controls && typeof manifest.controls === 'object') {
    const entries = Object.entries(manifest.controls);
    if (entries.length > 0) {
      return entries.map(([action, binding]) => ({ action, binding: String(binding) }));
    }
  }
  return DEFAULT_CONTROLS;
}

export default function PlayingView({
  frameRef,
  version,
  gameTitle,
  activeManifest,
  viewport,
  manifestUrl,
  activePxzUrl,
  gameFile,
  preValidatedArchive,
  isChromeless,
  embedMode,
  standaloneMode,
  muted,
  onToggleMute,
  touchPadMode,
  onToggleTouchPad,
  isFullscreen,
  onToggleFullscreen,
  showSaveDrawer,
  onToggleSaveDrawer,
  showControls,
  onToggleControls,
  saveSlots,
  maxSaveSlots,
  activeAvatarName,
  saveNotice,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onTriggerAvatarPicker,
  onExportPxa,
  onCloseSaveDrawer,
  onCloseControls,
  onReturnToLauncher,
  onEngineReady,
}) {
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  useEffect(() => {
    if (!showMoreMenu) return undefined;
    const onKeyDown = e => {
      if (e.key === 'Escape') setShowMoreMenu(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showMoreMenu]);

  const remixUrl =
    !standaloneMode && activePxzUrl ? buildStudioRemixUrl({ pxz: activePxzUrl }) : null;

  return (
    <div
      ref={frameRef}
      className={`console-frame${isChromeless ? ' is-standalone' : ''}${embedMode ? ' is-embed' : ''}`}
    >
      {!embedMode && (
        <div className="console-header">
          <div className="console-title">
            <span className="title-pixos">Pixo</span>
            <span className="title-spritz">Spritz</span>
            <span className="title-version">
              {' '}
              Console v{version}
              {gameTitle ? ` · ${gameTitle}` : ''}
            </span>
          </div>
          <div className="console-status">
            <div className="status-indicator active" />
            <span className="status-text">PLAYING</span>
            <button
              type="button"
              className="launcher-button secondary compact"
              onClick={onToggleMute}
              aria-pressed={muted}
              title={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? 'Unmute' : 'Mute'}
            </button>
            <button
              type="button"
              className="launcher-button secondary compact"
              onClick={() => {
                setShowMoreMenu(false);
                onToggleSaveDrawer();
              }}
              aria-expanded={showSaveDrawer}
              title="Save Slots & BYOC .pxa Universal Avatar"
            >
              {activeAvatarName ? `Avatar: ${activeAvatarName}` : 'Saves & Avatar'}
            </button>
            <button
              type="button"
              className="launcher-button secondary compact"
              onClick={onToggleFullscreen}
            >
              {isFullscreen ? 'Exit Full' : 'Fullscreen'}
            </button>
            <div className="console-more-wrap">
              <button
                type="button"
                className="launcher-button secondary compact"
                onClick={() => setShowMoreMenu(v => !v)}
                aria-expanded={showMoreMenu}
                aria-haspopup="menu"
              >
                Menu ▾
              </button>
              {showMoreMenu && (
                <div className="console-more-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="console-more-item"
                    onClick={() => {
                      onToggleTouchPad();
                      setShowMoreMenu(false);
                    }}
                  >
                    {touchPadMode === true ? 'Hide Touch Pad' : 'Show Touch Pad'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="console-more-item"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onToggleControls();
                    }}
                  >
                    Controls Help
                  </button>
                  {remixUrl &&
                    (typeof window !== 'undefined' && window.pixosDesktop?.openStudioWindow ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="console-more-item"
                        onClick={() => {
                          setShowMoreMenu(false);
                          window.pixosDesktop.openStudioWindow();
                        }}
                      >
                        Remix in Studio ↗
                      </button>
                    ) : (
                      <a
                        role="menuitem"
                        className="console-more-item"
                        href={remixUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setShowMoreMenu(false)}
                      >
                        Remix in Studio ↗
                      </a>
                    ))}
                </div>
              )}
            </div>
            {!standaloneMode && (
              <button
                type="button"
                className="launcher-button compact"
                onClick={onReturnToLauncher}
              >
                Library
              </button>
            )}
          </div>
        </div>
      )}

      {embedMode && (
        <div className="embed-floating-controls" aria-label="Player controls">
          <button
            type="button"
            className="launcher-button secondary compact"
            onClick={onToggleTouchPad}
            aria-pressed={touchPadMode === true}
          >
            Pad
          </button>
          <button
            type="button"
            className="launcher-button secondary compact"
            onClick={onToggleMute}
            aria-pressed={muted}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
          <button
            type="button"
            className="launcher-button secondary compact"
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? 'Exit' : 'Full'}
          </button>
        </div>
      )}

      {!embedMode && showSaveDrawer && (
        <SaveAvatarDrawer
          slots={saveSlots}
          maxSlots={maxSaveSlots}
          activeAvatarName={activeAvatarName}
          saveNotice={saveNotice}
          onSaveSlot={onSaveSlot}
          onLoadSlot={onLoadSlot}
          onDeleteSlot={onDeleteSlot}
          onTriggerAvatarPicker={onTriggerAvatarPicker}
          onExportPxa={onExportPxa}
          onClose={onCloseSaveDrawer}
        />
      )}

      {!embedMode && showControls && (
        <div className="console-controls-popover" role="dialog" aria-label="Game controls">
          <div className="drawer-header-row">
            <strong>Controls</strong>
            <button
              type="button"
              className="launcher-button secondary compact"
              onClick={onCloseControls}
            >
              Close
            </button>
          </div>
          <ul>
            {resolveControlsList(activeManifest).map((row, idx) => (
              <li key={`${row.action}-${idx}`}>
                <span>{row.action}</span>
                <span>{row.binding}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div
        className="screen-container"
        style={{ aspectRatio: `${viewport.width} / ${viewport.height}` }}
      >
        <ErrorBoundary onReset={onReturnToLauncher}>
          <PixosClient
            key={gameFile ? `${gameFile.name}-${gameFile.lastModified}` : manifestUrl}
            width={viewport.width}
            height={viewport.height}
            manifest={manifestUrl ? resolvePackageAssetUrl(manifestUrl) : null}
            zipData={gameFile}
            preValidatedArchive={preValidatedArchive}
            showTouchControls={touchPadMode}
            onEngineReady={onEngineReady}
          />
        </ErrorBoundary>
      </div>
    </div>
  );
}

PlayingView.propTypes = {
  frameRef: PropTypes.object,
  version: PropTypes.string.isRequired,
  gameTitle: PropTypes.string,
  activeManifest: PropTypes.object,
  viewport: PropTypes.shape({ width: PropTypes.number, height: PropTypes.number }).isRequired,
  manifestUrl: PropTypes.string,
  activePxzUrl: PropTypes.string,
  gameFile: PropTypes.object,
  preValidatedArchive: PropTypes.object,
  isChromeless: PropTypes.bool,
  embedMode: PropTypes.bool,
  standaloneMode: PropTypes.bool,
  muted: PropTypes.bool,
  onToggleMute: PropTypes.func.isRequired,
  touchPadMode: PropTypes.oneOfType([PropTypes.bool, PropTypes.string]),
  onToggleTouchPad: PropTypes.func.isRequired,
  isFullscreen: PropTypes.bool,
  onToggleFullscreen: PropTypes.func.isRequired,
  showSaveDrawer: PropTypes.bool,
  onToggleSaveDrawer: PropTypes.func.isRequired,
  showControls: PropTypes.bool,
  onToggleControls: PropTypes.func.isRequired,
  saveSlots: PropTypes.array.isRequired,
  maxSaveSlots: PropTypes.number.isRequired,
  activeAvatarName: PropTypes.string,
  saveNotice: PropTypes.string,
  onSaveSlot: PropTypes.func.isRequired,
  onLoadSlot: PropTypes.func.isRequired,
  onDeleteSlot: PropTypes.func.isRequired,
  onTriggerAvatarPicker: PropTypes.func.isRequired,
  onExportPxa: PropTypes.func.isRequired,
  onCloseSaveDrawer: PropTypes.func.isRequired,
  onCloseControls: PropTypes.func.isRequired,
  onReturnToLauncher: PropTypes.func.isRequired,
  onEngineReady: PropTypes.func.isRequired,
};
