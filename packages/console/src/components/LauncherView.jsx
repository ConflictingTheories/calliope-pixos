import PropTypes from 'prop-types';
import { Badge, Button, Input } from '@pixospritz/ui';
import EmbedModal from './EmbedModal.jsx';
import AccountModal from './AccountModal.jsx';
import { resolvePackageAssetUrl, buildStudioRemixUrl } from '../manifestUrl.js';
import {
  isPlayableCartridgeUrl,
  isPixoPackFile,
  SPRITZ_MIME,
} from '../hooks/useCartridgeLoader.js';

/**
 * Renders the LauncherView component using @pixospritz/ui primitives.
 * @param {{ hubAvailable?: boolean, accountSession: Record<string, any>, activeAvatarName: string, launcherNotice: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function LauncherView({
  hubAvailable = false,
  accountSession,
  activeAvatarName,
  launcherNotice,
  onDismissNotice,
  onTriggerAvatarPicker,
  onEjectAvatar,
  onOpenAccount,
  demoCatalog,
  catalogStatus = 'ready',
  onRetryCatalog,
  genres,
  selectedGenre,
  onSelectGenre,
  filteredCatalog,
  ownedSpritzIds,
  onPlayRemote,
  onPlayManifest,
  onOpenEmbed,
  onPickLocalFile,
  onPixoPackDetected,
  manifestInput,
  onManifestInputChange,
  embedModalItem,
  copiedEmbed,
  onCopyEmbed,
  onCloseEmbed,
  showAccountModal,
  onSignInAccount,
  onViewLibrary,
  onSignOutAccount,
  onCloseAccount,
  showArmBadge = typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === 'arm',
}) {
  return (
    <main className="launcher-shell launcher-shell--hub">
      <div className="loading-logo">
        <span className="logo-pixos">Pixo</span>
        <span className="logo-spritz">Spritz</span>
      </div>

      <section className="launcher-card" aria-labelledby="launcher-heading">
        <div className="hub-header">
          <div>
            <p className="launcher-kicker">PixoSpritz Console · Spritz Runtime</p>
            <h1 id="launcher-heading">One spritz, every screen</h1>
            <p className="launcher-copy">
              Play public <code>.pxz</code> spritzes right in your browser, carry your portable{' '}
              <code>.pxa</code> Avatar Memory Card across worlds, or sign in with your{' '}
              <strong>PixoSpritz Account</strong>.
            </p>
          </div>
          <div className="hub-header-actions">
            <div className="avatar-slot-pill" role="region" aria-label="Memory Card Avatar Slot">
              {activeAvatarName ? (
                <>
                  <span className="avatar-slot-label" title="Active .pxa Avatar Memory Card">
                    Avatar (.pxa): <strong>{activeAvatarName}</strong>
                  </span>
                  <Button
                    variant="secondary"
                    size="small"
                    className="launcher-button secondary compact"
                    onClick={onTriggerAvatarPicker}
                  >
                    Swap
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    className="launcher-button secondary compact"
                    onClick={onEjectAvatar}
                    aria-label="Eject .pxa Avatar"
                  >
                    Eject
                  </Button>
                </>
              ) : (
                <Button
                  variant="secondary"
                  size="small"
                  className="launcher-button secondary compact"
                  onClick={onTriggerAvatarPicker}
                >
                  Insert .pxa Avatar…
                </Button>
              )}
            </div>
            {(hubAvailable || accountSession?.user) && (
              <Button
                variant="primary"
                size="small"
                className="launcher-button compact"
                onClick={onOpenAccount}
              >
                {accountSession?.user
                  ? `@${accountSession.user.username || accountSession.user.displayName} · Library`
                  : 'PixoSpritz Account'}
              </Button>
            )}
          </div>
        </div>

        {launcherNotice && (
          <div
            className={`launcher-notice launcher-notice--${launcherNotice.kind || 'info'}`}
            role="status"
          >
            <span>{launcherNotice.message}</span>
            <div className="launcher-notice-actions">
              {launcherNotice.studioUrl && (
                <a
                  className="launcher-button compact"
                  href={launcherNotice.studioUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open PixoSpritz Studio
                </a>
              )}
              <Button
                variant="secondary"
                size="small"
                className="launcher-button secondary compact"
                onClick={onDismissNotice}
                aria-label="Dismiss notice"
              >
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {demoCatalog.length === 0 && catalogStatus === 'loading' && (
          <div className="launcher-notice launcher-notice--info" role="status">
            <span>Loading demo cartridge library…</span>
          </div>
        )}

        {demoCatalog.length === 0 && catalogStatus === 'error' && (
          <div className="launcher-notice launcher-notice--warning" role="status">
            <span>
              Demo catalog could not be loaded. You can retry or open a local <code>.pxz</code>{' '}
              cartridge or manifest URL below.
            </span>
            {onRetryCatalog && (
              <div className="launcher-notice-actions">
                <Button
                  variant="secondary"
                  size="small"
                  className="launcher-button secondary compact"
                  onClick={onRetryCatalog}
                >
                  Retry
                </Button>
              </div>
            )}
          </div>
        )}

        {demoCatalog.length > 0 && (
          <div className="hub-arcade">
            <div
              className="hub-genre-pills"
              role="tablist"
              aria-label="Filter by genre"
              onKeyDown={e => {
                if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
                const idx = genres.indexOf(selectedGenre);
                let nextIdx = idx;
                if (e.key === 'ArrowRight') nextIdx = (idx + 1) % genres.length;
                else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + genres.length) % genres.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = genres.length - 1;
                e.preventDefault();
                onSelectGenre(genres[nextIdx]);
                const tabs = e.currentTarget.querySelectorAll('[role="tab"]');
                tabs[nextIdx]?.focus();
              }}
            >
              {genres.map(genre => (
                <button
                  key={genre}
                  type="button"
                  role="tab"
                  aria-selected={selectedGenre === genre}
                  aria-controls="hub-arcade-grid"
                  tabIndex={selectedGenre === genre ? 0 : -1}
                  className={`hub-pill${selectedGenre === genre ? ' is-active' : ''}`}
                  onClick={() => onSelectGenre(genre)}
                >
                  {genre}
                </button>
              ))}
            </div>

            <div
              id="hub-arcade-grid"
              role="tabpanel"
              className="hub-grid"
              onKeyDown={e => {
                if (
                  !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(
                    e.key
                  )
                ) {
                  return;
                }
                const cards = Array.from(e.currentTarget.querySelectorAll('.hub-cartridge'));
                if (!cards.length) return;
                const activeCard = e.target.closest?.('.hub-cartridge');
                const idx = activeCard ? cards.indexOf(activeCard) : -1;
                if (idx === -1) return;

                let nextIdx = idx;
                if (e.key === 'Home') {
                  nextIdx = 0;
                } else if (e.key === 'End') {
                  nextIdx = cards.length - 1;
                } else if (e.key === 'ArrowRight') {
                  nextIdx = (idx + 1) % cards.length;
                } else if (e.key === 'ArrowLeft') {
                  nextIdx = (idx - 1 + cards.length) % cards.length;
                } else {
                  const styleCols =
                    typeof window !== 'undefined' && window.getComputedStyle
                      ? window
                          .getComputedStyle(e.currentTarget)
                          .gridTemplateColumns.split(' ')
                          .filter(Boolean).length
                      : 0;
                  const cols = styleCols > 0 ? styleCols : 1;
                  const step = e.key === 'ArrowDown' ? cols : -cols;
                  nextIdx = Math.max(0, Math.min(cards.length - 1, idx + step));
                }

                const focusTarget = cards[nextIdx]?.querySelector('button, a');
                if (focusTarget) {
                  e.preventDefault();
                  focusTarget.focus();
                }
              }}
            >
              {filteredCatalog.map(demo => (
                <article
                  key={demo.id}
                  className={`hub-cartridge${demo.featured ? ' is-featured' : ''}`}
                >
                  <div className="hub-cartridge-top">
                    <Badge variant="default" className="hub-genre-tag">
                      {demo.genre || 'Game'}
                    </Badge>
                    <div className="hub-badge-group">
                      {accountSession?.user && ownedSpritzIds.has(demo.id) && (
                        <Badge
                          variant="info"
                          className="hub-arm-badge"
                          title="Linked to your PixoSpritz Account"
                        >
                          Owned
                        </Badge>
                      )}
                      {showArmBadge && demo.armReady && (
                        <Badge
                          variant="success"
                          className="hub-arm-badge"
                          title="Verified under 64MB ARM budget"
                        >
                          ARM
                          {demo.uncompressedMB ? ` · ${demo.uncompressedMB.toFixed(1)}MB` : ''}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <h2 className="hub-cartridge-title">{demo.title || demo.label}</h2>
                  {demo.description && <p className="hub-cartridge-desc">{demo.description}</p>}
                  {Array.isArray(demo.tags) && demo.tags.length > 0 && (
                    <div className="hub-tags">
                      {demo.tags.slice(0, 4).map(tag => (
                        <Badge key={tag} variant="default" className="hub-tag">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  )}
                  <div className="hub-cartridge-actions">
                    <Button
                      variant="primary"
                      size="small"
                      className="launcher-button compact"
                      onClick={() =>
                        demo.pxzUrl ? onPlayRemote(demo.pxzUrl) : onPlayManifest(demo.manifest)
                      }
                    >
                      Play
                    </Button>
                    {demo.pxzUrl && (
                      <a
                        className="launcher-button secondary compact"
                        href={resolvePackageAssetUrl(demo.pxzUrl)}
                        download={`${demo.id}.pxz`}
                      >
                        .pxz
                      </a>
                    )}
                    <Button
                      variant="secondary"
                      size="small"
                      className="launcher-button secondary compact"
                      onClick={() => onOpenEmbed(demo)}
                    >
                      Embed
                    </Button>
                    {buildStudioRemixUrl({ pxz: demo.pxzUrl, demo: demo.id }) &&
                      (typeof window !== 'undefined' && window.pixosDesktop?.openStudioWindow ? (
                        <Button
                          variant="secondary"
                          size="small"
                          className="launcher-button secondary compact"
                          onClick={() =>
                            window.pixosDesktop.openStudioWindow({
                              pxz: demo.pxzUrl || undefined,
                              demo: demo.id,
                            })
                          }
                          title="Open PixoSpritz Studio desktop window"
                        >
                          Remix in Studio
                        </Button>
                      ) : (
                        <a
                          className="launcher-button secondary compact"
                          href={buildStudioRemixUrl({ pxz: demo.pxzUrl, demo: demo.id })}
                          target="_blank"
                          rel="noreferrer"
                          title="Open this cartridge in PixoSpritz Studio to inspect or remix"
                        >
                          Remix in Studio
                        </a>
                      ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        <div className="launcher-divider">
          <span>OR OPEN LOCAL SPRITZ / URL</span>
        </div>

        <div className="hub-custom-loaders">
          <label className="package-picker">
            <span className="package-icon" aria-hidden="true">
              ＋
            </span>
            <span>
              <strong>Open a local .pxz spritz</strong>
              <small>Select or drag-and-drop any .pxz or .zip spritz (or .pxa avatar)</small>
            </span>
            <input
              type="file"
              accept={`.pxz,.zip,.pxa,${SPRITZ_MIME},application/zip`}
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                if (isPixoPackFile(file.name)) {
                  onPixoPackDetected(file.name);
                  return;
                }
                onPickLocalFile(file);
              }}
            />
          </label>

          <form
            className="manifest-form"
            onSubmit={event => {
              event.preventDefault();
              const val = manifestInput.trim();
              if (isPlayableCartridgeUrl(val)) {
                onPlayRemote(val);
              } else {
                onPlayManifest(val);
              }
            }}
          >
            <label htmlFor="manifest-url">Hosted manifest or .pxz URL</label>
            <div className="manifest-input-row">
              <Input
                id="manifest-url"
                type="text"
                inputMode="url"
                placeholder="https://example.com/game/manifest.json or game.pxz"
                value={manifestInput}
                onChange={event => onManifestInputChange(event.target.value)}
                required
              />
              <Button variant="primary" className="launcher-button" type="submit">
                Load
              </Button>
            </div>
          </form>
        </div>
      </section>

      <EmbedModal
        item={embedModalItem}
        copied={copiedEmbed}
        onCopy={onCopyEmbed}
        onClose={onCloseEmbed}
      />

      <AccountModal
        open={showAccountModal}
        accountSession={accountSession}
        onSignIn={onSignInAccount}
        onViewLibrary={onViewLibrary}
        onSignOut={onSignOutAccount}
        onClose={onCloseAccount}
      />

      <p className="launcher-footnote">
        Spritz cartridges are validated before opening. Scripts run only after the game starts.
      </p>
    </main>
  );
}

LauncherView.propTypes = {
  hubAvailable: PropTypes.bool,
  accountSession: PropTypes.object,
  activeAvatarName: PropTypes.string,
  launcherNotice: PropTypes.object,
  onDismissNotice: PropTypes.func.isRequired,
  onTriggerAvatarPicker: PropTypes.func.isRequired,
  onEjectAvatar: PropTypes.func.isRequired,
  onOpenAccount: PropTypes.func.isRequired,
  demoCatalog: PropTypes.array.isRequired,
  catalogStatus: PropTypes.oneOf(['loading', 'ready', 'error']),
  onRetryCatalog: PropTypes.func,
  genres: PropTypes.array.isRequired,
  selectedGenre: PropTypes.string.isRequired,
  onSelectGenre: PropTypes.func.isRequired,
  filteredCatalog: PropTypes.array.isRequired,
  ownedSpritzIds: PropTypes.instanceOf(Set).isRequired,
  onPlayRemote: PropTypes.func.isRequired,
  onPlayManifest: PropTypes.func.isRequired,
  onOpenEmbed: PropTypes.func.isRequired,
  onPickLocalFile: PropTypes.func.isRequired,
  onPixoPackDetected: PropTypes.func.isRequired,
  manifestInput: PropTypes.string.isRequired,
  onManifestInputChange: PropTypes.func.isRequired,
  embedModalItem: PropTypes.object,
  copiedEmbed: PropTypes.oneOf(['iframe', 'link', null]),
  onCopyEmbed: PropTypes.func.isRequired,
  onCloseEmbed: PropTypes.func.isRequired,
  showAccountModal: PropTypes.bool.isRequired,
  onSignInAccount: PropTypes.func.isRequired,
  onViewLibrary: PropTypes.func.isRequired,
  onSignOutAccount: PropTypes.func.isRequired,
  onCloseAccount: PropTypes.func.isRequired,
  showArmBadge: PropTypes.bool,
};
