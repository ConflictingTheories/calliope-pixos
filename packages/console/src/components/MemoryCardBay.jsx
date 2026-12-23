import { Button } from '@pixospritz/ui';

function formatRelativeDate(isoOrMs) {
  if (!isoOrMs) return '';
  const ts = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 2) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

/**
 * Crystal .pxa Memory Card Bay extracted from LauncherView.jsx.
 * Displays inserted .pxa hero count, saved worlds with 1-click resume, and Swap/Eject actions.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function MemoryCardBay({
  activeAvatarName,
  cardName,
  cardAvatars = [],
  cardSaves = [],
  recentCartridges = [],
  demoCatalog = [],
  onLaunchSaveGame,
  onTriggerAvatarPicker,
  onEjectAvatar,
}) {
  return (
    <section
      className={`memcard-bay${activeAvatarName ? ' is-active' : ''}`}
      aria-label="Memory Card Bay"
    >
      <div className="memcard-bay__head">
        <div className="memcard-tray__title">
          <span className="memcard-crystal" aria-hidden="true" />
          <div>
            <span className="console-stage-kicker">MEMORY CARD SLOT A</span>
            <h2>{activeAvatarName ? cardName || activeAvatarName : 'No .pxa Card Inserted'}</h2>
            <span className="memcard-bay__meta">
              {activeAvatarName
                ? `${cardAvatars.length || 1} hero${(cardAvatars.length || 1) === 1 ? '' : 'es'} · ${cardSaves.length} save${cardSaves.length === 1 ? '' : 's'}`
                : 'Portable saves & BYOC heroes'}
            </span>
          </div>
        </div>
      </div>

      {activeAvatarName ? (
        <>
          {cardSaves.length > 0 ? (
            <div className="memcard-saves-list" role="list" aria-label="Saved games on Memory Card">
              {cardSaves.map(save => {
                const matchedGame =
                  recentCartridges.find(
                    c =>
                      String(c.id || '').toLowerCase() === String(save.gameId || '').toLowerCase()
                  ) ||
                  demoCatalog.find(
                    d =>
                      String(d.id || '').toLowerCase() ===
                        String(save.gameId || '').toLowerCase() ||
                      String(d.slug || '').toLowerCase() === String(save.gameId || '').toLowerCase()
                  );
                return (
                  <div key={save.key} className="memcard-save-block" role="listitem">
                    <div className="memcard-save-block__icon" aria-hidden="true" />
                    <div className="memcard-save-block__meta">
                      <strong>{matchedGame?.title || save.gameId}</strong>
                      <span>
                        {save.label}
                        {save.zone ? ` · ${save.zone}` : ''}
                        {save.savedAt ? ` · ${formatRelativeDate(save.savedAt)}` : ''}
                      </span>
                    </div>
                    {matchedGame && (
                      <Button
                        variant="primary"
                        size="small"
                        className="launcher-button compact"
                        onClick={() => onLaunchSaveGame(save)}
                      >
                        Resume
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="memcard-tray__empty">
              No saves on this <code>.pxa</code> card yet. Launch any cartridge and save in-game to
              write directly to your Memory Card.
            </p>
          )}
          <div className="memcard-bay__actions">
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onTriggerAvatarPicker}
            >
              Swap .pxa Card
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onEjectAvatar}
            >
              Eject
            </Button>
          </div>
        </>
      ) : (
        <div className="memcard-bay__empty-cta">
          <p>
            Insert a <code>.pxa</code> Memory Card to view saved worlds, carry your hero across
            cartridges, and resume progress offline.
          </p>
          <Button
            variant="primary"
            size="small"
            className="launcher-button compact"
            onClick={onTriggerAvatarPicker}
          >
            Insert .pxa Memory Card
          </Button>
        </div>
      )}
    </section>
  );
}
