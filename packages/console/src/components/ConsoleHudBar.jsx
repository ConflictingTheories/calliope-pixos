import { Button } from '@pixospritz/ui';

/**
 * Top Console HUD Bar + Overflow Menu extracted from PlayingView for clean modularity.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function ConsoleHudBar({
  version,
  gameTitle,
  muted,
  onToggleMute,
  touchPadMode,
  onToggleTouchPad,
  effectiveTouchDirectionMode,
  onCycleTouchDirectionMode,
  qualityTier,
  onCycleQuality,
  canFullscreen,
  isFullscreen,
  onToggleFullscreen,
  showMoreMenu,
  setShowMoreMenu,
  moreWrapRef,
  pauseMenu,
  pauseMenuItems,
  onMenuAction,
  activeAvatarName,
  onOpenSaves,
  trophies,
  unlockedCount,
  onToggleTrophies,
  onToggleControls,
  showMediaBar,
  onToggleMediaBar,
  onOpenClipShare,
  remixUrl,
  activePxzUrl,
  manifestUrl,
  standaloneMode,
  onReturnToLauncher,
  onRefocusGameCanvas,
}) {
  return (
    <div
      className="console-header console-hud-bar"
      title={`PixoSpritz Console v${version}${gameTitle ? ` · ${gameTitle}` : ''}`}
      onClick={e => {
        const btn = e.target?.closest?.('button');
        if (btn && !btn.getAttribute('aria-haspopup')) {
          requestAnimationFrame(onRefocusGameCanvas);
        }
      }}
    >
      <div className="console-hud-bar__actions">
        <Button
          variant="secondary"
          size="small"
          className="launcher-button secondary compact"
          onClick={onToggleMute}
          aria-pressed={muted}
          title={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? 'Unmute' : 'Mute'}
        </Button>
        <Button
          variant="secondary"
          size="small"
          className="launcher-button secondary compact console-pad-btn"
          onClick={onToggleTouchPad}
          aria-pressed={touchPadMode === true}
          title="Cycle touch controls (Auto / On / Off)"
        >
          {touchPadMode === 'auto' ? 'Pad: Auto' : touchPadMode === true ? 'Pad: On' : 'Pad: Off'}
        </Button>
        <Button
          variant="secondary"
          size="small"
          className="launcher-button secondary compact console-clip-btn"
          onClick={() => {
            setShowMoreMenu(false);
            onOpenClipShare();
          }}
          title="Capture 2.5HD Clip, Embed, or Remix in Studio"
        >
          Clip &amp; Share
        </Button>
        {canFullscreen && (
          <Button
            variant="secondary"
            size="small"
            className="launcher-button secondary compact console-fullscreen-btn"
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? 'Exit Full' : 'Fullscreen'}
          </Button>
        )}
        <div className="console-more-wrap" ref={moreWrapRef}>
          <Button
            variant="secondary"
            size="small"
            className="launcher-button secondary compact"
            onClick={() => setShowMoreMenu(v => !v)}
            aria-expanded={showMoreMenu}
            aria-haspopup="menu"
          >
            Menu ▾
          </Button>
          {showMoreMenu && (
            <div className="console-more-menu" role="menu">
              {pauseMenuItems.length > 0 && (
                <>
                  <div className="console-more-section" role="presentation">
                    {pauseMenu?.title || 'Game Menu'}
                  </div>
                  {pauseMenuItems.map((item, idx) => {
                    const label =
                      typeof item === 'string'
                        ? item
                        : item?.label || item?.title || item?.id || `Option ${idx + 1}`;
                    return (
                      <button
                        key={`pause-${label}-${idx}`}
                        type="button"
                        role="menuitem"
                        className="console-more-item"
                        onClick={() => {
                          setShowMoreMenu(false);
                          onMenuAction(item);
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </>
              )}
              <button
                type="button"
                role="menuitem"
                className="console-more-item"
                onClick={() => {
                  setShowMoreMenu(false);
                  onOpenSaves();
                }}
              >
                {activeAvatarName ? `Saves & Avatar (${activeAvatarName})` : 'Saves & Avatar'}
              </button>
              {trophies.length > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  className="console-more-item"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onToggleTrophies();
                  }}
                >
                  🏆 Trophies ({unlockedCount}/{trophies.length})
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="console-more-item"
                onClick={() => {
                  onToggleTouchPad();
                  setShowMoreMenu(false);
                }}
              >
                {touchPadMode === 'auto'
                  ? 'Touch Pad: Auto (Switch On)'
                  : touchPadMode === true
                    ? 'Touch Pad: On (Switch Off)'
                    : 'Touch Pad: Off (Switch Auto)'}
              </button>
              <button
                type="button"
                role="menuitem"
                className="console-more-item"
                onClick={onCycleTouchDirectionMode}
              >
                Pad Style:{' '}
                {effectiveTouchDirectionMode === 'stick'
                  ? '8-Way Stick'
                  : effectiveTouchDirectionMode === 'dpad8'
                    ? '8-Way D-Pad'
                    : '4-Way D-Pad'}
              </button>
              <button
                type="button"
                role="menuitem"
                className="console-more-item"
                onClick={onCycleQuality}
              >
                Quality: {qualityTier.charAt(0).toUpperCase() + qualityTier.slice(1)}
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
                Controls &amp; Gamepad
              </button>
              <button
                type="button"
                role="menuitem"
                className="console-more-item"
                onClick={() => {
                  onToggleMediaBar();
                  setShowMoreMenu(false);
                }}
              >
                {showMediaBar ? 'Hide Media Controls' : 'Media Controls (VN / Movie)'}
              </button>
              {onOpenClipShare && (
                <button
                  type="button"
                  role="menuitem"
                  className="console-more-item"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onOpenClipShare();
                  }}
                >
                  Clip &amp; Share
                </button>
              )}
              {remixUrl &&
                (typeof window !== 'undefined' && window.pixosDesktop?.openStudioWindow ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="console-more-item"
                    onClick={() => {
                      setShowMoreMenu(false);
                      window.pixosDesktop.openStudioWindow({
                        pxz: activePxzUrl || undefined,
                        manifestUrl: manifestUrl || undefined,
                      });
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
              {!standaloneMode && (
                <button
                  type="button"
                  role="menuitem"
                  className="console-more-item"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onReturnToLauncher();
                  }}
                >
                  ← Back to Library
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
