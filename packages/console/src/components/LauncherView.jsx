import { useState } from 'react';
import { Badge, Button, Input } from '@pixospritz/ui';
import EmbedModal from './EmbedModal.jsx';
import AccountModal from './AccountModal.jsx';
import { resolvePackageAssetUrl, buildStudioRemixUrl } from '../manifestUrl.js';
import {
  isPlayableCartridgeUrl,
  isPixoPackFile,
  SPRITZ_MIME,
} from '../hooks/useCartridgeLoader.js';

const CARTRIDGE_ELEMENTS = ['sky', 'foliage', 'gold', 'prism', 'cobalt', 'coral'];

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
 * Renders the Sky-Prism PixoSpritz Console Deck:
 * - Full-viewport sunlit Sky-Prism Diorama spatial dashboard
 * - PS2 Memory-Card-style floating 3D Cartridge Shelf (Recently Played / Featured Official Showcases)
 * - Dedicated .pxa Crystal Memory Card Bay (Avatars + Saved Games list) & .pxz Cartridge Slot
 * - Scalable Pixoverse Discovery Panel with strict separation between:
 *   1. Community Marketplace / Game Gallery (live FTS5 search, medium/sort/Pocket filters, cursor pagination)
 *   2. Official Reference Showcases (first-party engine showcases)
 *   3. My Library (owned entitlements)
 */
export default function LauncherView({
  theme = 'light',
  onToggleTheme,
  hubAvailable = false,
  accountSession,
  activeAvatarName,
  cardName,
  cardAvatars = [],
  cardSaves = [],
  recentCartridges = [],
  launcherNotice,
  onDismissNotice,
  onTriggerAvatarPicker,
  onEjectAvatar,
  onOpenAccount,
  demoCatalog = [],
  officialDemos = null,
  communityCatalog = [],
  communityTotal = 0,
  communityHasMore = false,
  communityLoading = false,
  catalogTab = 'community',
  onSelectCatalogTab = null,
  searchQuery = '',
  onSearchQueryChange = null,
  selectedMedium = 'all',
  onSelectMedium = null,
  selectedSort = 'featured',
  onSelectSort = null,
  pocketOnly = false,
  onTogglePocketOnly = null,
  onLoadMoreCommunity = null,
  catalogStatus = 'ready',
  onRetryCatalog,
  genres = ['All'],
  selectedGenre = 'All',
  onSelectGenre,
  filteredCatalog = [],
  ownedSpritzIds = new Set(),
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
  const [catalogExpanded, setCatalogExpanded] = useState(false);

  const resolvedOfficial = Array.isArray(officialDemos) ? officialDemos : demoCatalog;
  const hasRecent = recentCartridges.length > 0;
  const shelfPool = resolvedOfficial.length > 0 ? resolvedOfficial : demoCatalog;
  const shelfItems = hasRecent
    ? recentCartridges.slice(0, 6)
    : shelfPool.filter(d => d.featured).slice(0, 4).length > 0
      ? shelfPool.filter(d => d.featured).slice(0, 4)
      : shelfPool.slice(0, 4);

  const totalCatalogCount =
    hubAvailable && communityTotal > 0
      ? communityTotal + resolvedOfficial.length
      : demoCatalog.length;

  const launchItem = item => {
    if (!item) return;
    if (item.pxzUrl) onPlayRemote(item.pxzUrl, item);
    else if (item.manifest) onPlayManifest(item.manifest, item);
  };

  const launchSaveGame = save => {
    const targetId = String(save?.gameId || '').toLowerCase();
    const match =
      recentCartridges.find(c => String(c.id || '').toLowerCase() === targetId) ||
      demoCatalog.find(
        d =>
          String(d.id || '').toLowerCase() === targetId ||
          String(d.slug || '').toLowerCase() === targetId
      );
    if (match) {
      launchItem(match);
    }
  };

  const activeHeading =
    catalogTab === 'official'
      ? 'Official Reference Showcases'
      : catalogTab === 'library'
        ? 'My Owned Library'
        : 'Pixoverse Community Gallery';

  return (
    <main className="launcher-shell launcher-shell--hub">
      {/* Top Sky-Prism Brand & System Bar */}
      <header className="console-deck-header">
        <div className="console-deck-brand">
          <div className="console-deck-brand__emblem">
            <img
              src="./brand-cube.png"
              alt=""
              className="console-deck-brand__icon"
              width="48"
              height="48"
              onError={e => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div className="console-deck-brand__copy">
            <div className="console-deck-brand__eyebrow">2.5HD CARTRIDGE DECK · PIXOVERSE</div>
            <h1 id="launcher-heading" className="console-deck-brand__title">
              PixoSpritz <span>Console</span>
            </h1>
          </div>
        </div>

        <div className="hub-header-actions">
          <div className="avatar-slot-pill" role="region" aria-label="Memory Card Slot">
            <span
              className={`memcard-led${activeAvatarName ? ' is-inserted' : ''}`}
              aria-hidden="true"
            />
            {activeAvatarName ? (
              <>
                <span className="avatar-slot-label" title="Inserted .pxa Memory Card">
                  .pxa: <strong>{cardName || activeAvatarName}</strong>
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
                  aria-label="Eject .pxa Memory Card"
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
                Insert .pxa Card…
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
                ? `@${accountSession.user.username || accountSession.user.displayName}`
                : 'Sign In'}
            </Button>
          )}
          {onToggleTheme && (
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onToggleTheme}
              title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
              aria-label={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
            >
              {theme === 'light' ? '☾ Dark' : '☀ Sky Light'}
            </Button>
          )}
        </div>
      </header>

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

      {/* Two-Column Spatial Console Deck */}
      <div className="console-deck-grid" aria-labelledby="launcher-heading">
        {/* LEFT PRIMARY STAGE: Floating 3D Cartridge Shelf + Scalable Pixoverse Discovery */}
        <section className="console-stage-panel">
          <div className="console-stage-banner">
            <div className="console-stage-banner__text">
              <span className="console-stage-kicker">
                {hasRecent ? 'YOUR CARTRIDGE SHELF' : 'READY TO PLAY · 2.5HD WORLDS'}
              </span>
              <h2 className="shelf-title">
                {hasRecent ? 'Recently Played' : 'Insert a Cartridge & Play'}
              </h2>
              <p className="shelf-sub">
                {hasRecent
                  ? 'Your recently played cartridges float ready to resume—or explore the Pixoverse.'
                  : 'Drop any .pxz cartridge onto the deck, browse the Pixoverse Community Gallery, or try an Official Showcase.'}
              </p>
            </div>
            {(totalCatalogCount > 0 || hubAvailable) && (
              <Button
                variant={catalogExpanded ? 'secondary' : 'primary'}
                size="small"
                className={`launcher-button${catalogExpanded ? ' secondary' : ''} compact console-browse-btn`}
                onClick={() => setCatalogExpanded(v => !v)}
                aria-expanded={catalogExpanded}
              >
                {catalogExpanded
                  ? 'Hide Pixoverse Browser'
                  : `Browse Pixoverse${totalCatalogCount > 0 ? ` (${totalCatalogCount})` : ''}`}
              </Button>
            )}
          </div>

          {/* PS2 Memory-Card-Style Floating 3D Cartridge Shelf */}
          {shelfItems.length > 0 && (
            <div
              className="ps2-shelf"
              role="list"
              aria-label={hasRecent ? 'Recently Played' : 'Ready to Play'}
            >
              {shelfItems.map((item, index) => {
                const element = CARTRIDGE_ELEMENTS[index % CARTRIDGE_ELEMENTS.length];
                return (
                  <article
                    key={item.id || item.pxzUrl || index}
                    className={`ps2-cartridge ps2-cartridge--${element}`}
                    style={{ '--cart-delay': `${index * 0.4}s` }}
                    role="listitem"
                  >
                    <button
                      type="button"
                      className="ps2-cartridge__body"
                      onClick={() => launchItem(item)}
                    >
                      <span className="ps2-cartridge__prism" aria-hidden="true" />
                      <span className="ps2-cartridge__grip" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="ps2-cartridge__badge">
                        {item.genre || '2.5HD Cartridge'}
                      </span>
                      <strong className="ps2-cartridge__title">
                        {item.title || item.label || item.id}
                      </strong>
                      {item.description && (
                        <span className="ps2-cartridge__desc">{item.description}</span>
                      )}
                      <div className="ps2-cartridge__footer">
                        <span className="ps2-cartridge__meta">
                          {item.lastPlayedAt
                            ? `Played ${formatRelativeDate(item.lastPlayedAt)}`
                            : '2.5HD · .pxz'}
                        </span>
                        <span className="ps2-cartridge__play">
                          ▶ {hasRecent ? 'Resume' : 'Play'}
                        </span>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          )}

          {/* Scalable Pixoverse Discovery Browser (Community Gallery vs Official Showcases vs Library) */}
          {catalogExpanded && (totalCatalogCount > 0 || hubAvailable) && (
            <section className="hub-arcade hub-arcade--drawer" aria-label="Pixoverse Browser">
              <div className="hub-arcade__head">
                <div>
                  <span className="console-stage-kicker">
                    {catalogTab === 'official'
                      ? 'FIRST-PARTY ENGINE REFERENCE'
                      : catalogTab === 'library'
                        ? 'ACCOUNT ENTITLEMENTS'
                        : 'PIXOVERSE MARKETPLACE'}
                  </span>
                  <h3>{activeHeading}</h3>
                </div>

                {onSelectCatalogTab && (
                  <div className="hub-source-tabs" role="tablist" aria-label="Catalog source">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={catalogTab === 'community'}
                      className={`hub-pill${catalogTab === 'community' ? ' is-active' : ''}`}
                      onClick={() => onSelectCatalogTab('community')}
                    >
                      Community{communityTotal > 0 ? ` (${communityTotal})` : ''}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={catalogTab === 'official'}
                      className={`hub-pill${catalogTab === 'official' ? ' is-active' : ''}`}
                      onClick={() => onSelectCatalogTab('official')}
                    >
                      Official Showcases
                      {resolvedOfficial.length > 0 ? ` (${resolvedOfficial.length})` : ''}
                    </button>
                    {accountSession?.user && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={catalogTab === 'library'}
                        className={`hub-pill${catalogTab === 'library' ? ' is-active' : ''}`}
                        onClick={() => onSelectCatalogTab('library')}
                      >
                        My Library
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Search, Medium, Sort & Pocket-Ready Discovery Toolbar */}
              {(onSearchQueryChange || onSelectMedium || onSelectSort) && (
                <div className="hub-discovery-toolbar" role="search" aria-label="Search cartridges">
                  {onSearchQueryChange && (
                    <Input
                      type="search"
                      aria-label="Search cartridges"
                      placeholder="Search cartridges, creators, tags…"
                      value={searchQuery}
                      onChange={e => onSearchQueryChange(e.target.value)}
                      className="hub-search-input"
                    />
                  )}
                  {onSelectMedium && (
                    <select
                      aria-label="Filter by medium"
                      value={selectedMedium}
                      onChange={e => onSelectMedium(e.target.value)}
                      className="hub-filter-select"
                    >
                      <option value="all">All Mediums</option>
                      <option value="game">2.5HD Games</option>
                      <option value="visual-novel">Visual Novels</option>
                      <option value="cinema">Interactive Movies</option>
                      <option value="podcast">Animated Podcasts</option>
                    </select>
                  )}
                  {onSelectSort && catalogTab === 'community' && (
                    <select
                      aria-label="Sort cartridges"
                      value={selectedSort}
                      onChange={e => onSelectSort(e.target.value)}
                      className="hub-filter-select"
                    >
                      <option value="featured">Featured</option>
                      <option value="popular">Most Played</option>
                      <option value="top_rated">Top Rated</option>
                      <option value="newest">Newest</option>
                      <option value="downloads">Most Downloaded</option>
                    </select>
                  )}
                  {onTogglePocketOnly && (
                    <button
                      type="button"
                      aria-pressed={pocketOnly}
                      className={`hub-pill${pocketOnly ? ' is-active' : ''}`}
                      onClick={onTogglePocketOnly}
                      title="Show cartridges validated for Anbernic RG353V / Pocket Profile"
                    >
                      Pocket (RG353V)
                    </button>
                  )}
                </div>
              )}

              {/* Genre Filter Pills (preserved for keyboard nav) */}
              <div
                className="hub-genre-pills"
                role="tablist"
                aria-label="Filter by genre"
                onKeyDown={e => {
                  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
                  const idx = genres.indexOf(selectedGenre);
                  let nextIdx = idx;
                  if (e.key === 'ArrowRight') nextIdx = (idx + 1) % genres.length;
                  else if (e.key === 'ArrowLeft')
                    nextIdx = (idx - 1 + genres.length) % genres.length;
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
                  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
                  const cards = Array.from(e.currentTarget.querySelectorAll('.hub-cartridge'));
                  if (!cards.length) return;
                  const activeCard = e.target.closest?.('.hub-cartridge');
                  const idx = activeCard ? cards.indexOf(activeCard) : -1;
                  if (idx === -1) return;
                  let nextIdx = idx;
                  if (e.key === 'Home') nextIdx = 0;
                  else if (e.key === 'End') nextIdx = cards.length - 1;
                  else if (e.key === 'ArrowRight') nextIdx = (idx + 1) % cards.length;
                  else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + cards.length) % cards.length;
                  const focusTarget = cards[nextIdx]?.querySelector('button, a');
                  if (focusTarget) {
                    e.preventDefault();
                    focusTarget.focus();
                  }
                }}
              >
                {filteredCatalog.length === 0 ? (
                  <div className="hub-empty-state">
                    {communityLoading
                      ? 'Searching the Pixoverse…'
                      : catalogTab === 'community' && !hubAvailable
                        ? 'Connect to PixoSpritz Edge to browse community cartridges, or switch to Official Showcases.'
                        : 'No cartridges match these filters.'}
                  </div>
                ) : (
                  filteredCatalog.map(demo => (
                    <article
                      key={demo.id}
                      className={`hub-cartridge${demo.featured ? ' is-featured' : ''}`}
                    >
                      <div className="hub-cartridge-top">
                        <Badge variant="default" className="hub-genre-tag">
                          {demo.genre || 'Game'}
                        </Badge>
                        <div className="hub-badge-group">
                          {demo.origin === 'official_demo' && (
                            <Badge variant="info" className="hub-arm-badge">
                              Official
                            </Badge>
                          )}
                          {accountSession?.user && ownedSpritzIds.has(demo.id) && (
                            <Badge variant="info" className="hub-arm-badge">
                              Owned
                            </Badge>
                          )}
                          {(showArmBadge || demo.pocketReady) &&
                            (demo.armReady || demo.pocketReady) && (
                              <Badge variant="success" className="hub-arm-badge">
                                Pocket
                                {demo.uncompressedMB
                                  ? ` · ${demo.uncompressedMB.toFixed(1)}MB`
                                  : ''}
                              </Badge>
                            )}
                        </div>
                      </div>
                      <h4 className="hub-cartridge-title">{demo.title || demo.label}</h4>
                      {demo.author && (
                        <div className="hub-cartridge-byline">
                          by {demo.author}
                          {demo.playCount > 0 ? ` · ${demo.playCount} plays` : ''}
                          {demo.ratingAvg ? ` · ★ ${demo.ratingAvg}` : ''}
                        </div>
                      )}
                      {demo.description && <p className="hub-cartridge-desc">{demo.description}</p>}
                      <div className="hub-cartridge-actions">
                        <Button
                          variant="primary"
                          size="small"
                          className="launcher-button compact"
                          onClick={() => launchItem(demo)}
                        >
                          Play
                        </Button>
                        {buildStudioRemixUrl({ pxz: demo.pxzUrl, demo: demo.id }) && (
                          <a
                            className="launcher-button secondary compact"
                            href={buildStudioRemixUrl({ pxz: demo.pxzUrl, demo: demo.id })}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Remix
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
                        {demo.pxzUrl && (
                          <a
                            className="launcher-button secondary compact"
                            href={resolvePackageAssetUrl(demo.pxzUrl)}
                            download={`${demo.id}.pxz`}
                          >
                            .pxz
                          </a>
                        )}
                      </div>
                    </article>
                  ))
                )}
              </div>

              {catalogTab === 'community' && communityTotal > 0 && (
                <div className="hub-pagination-bar">
                  <span className="hub-pagination-meta">
                    Showing {communityCatalog.length} of {communityTotal} community cartridges
                  </span>
                  {communityHasMore && onLoadMoreCommunity && (
                    <Button
                      variant="secondary"
                      size="small"
                      className="launcher-button secondary compact"
                      onClick={onLoadMoreCommunity}
                      disabled={communityLoading}
                    >
                      {communityLoading ? 'Loading…' : 'Load More'}
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}

          {demoCatalog.length === 0 && catalogStatus === 'error' && onRetryCatalog && (
            <div className="launcher-notice launcher-notice--warning" role="status">
              <span>Catalog unavailable offline—open any local .pxz cartridge in the bay.</span>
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
        </section>

        {/* RIGHT HARDWARE DOCK: .pxa Crystal Memory Card Bay + Local .pxz Cartridge Slot */}
        <aside className="console-hardware-dock" aria-label="Memory Card & Cartridge Bay">
          {/* 1. Crystal .pxa Memory Card Bay */}
          <section
            className={`memcard-bay${activeAvatarName ? ' is-active' : ''}`}
            aria-label="Memory Card Bay"
          >
            <div className="memcard-bay__head">
              <div className="memcard-tray__title">
                <span className="memcard-crystal" aria-hidden="true" />
                <div>
                  <span className="console-stage-kicker">MEMORY CARD SLOT A</span>
                  <h2>
                    {activeAvatarName ? cardName || activeAvatarName : 'No .pxa Card Inserted'}
                  </h2>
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
                  <div
                    className="memcard-saves-list"
                    role="list"
                    aria-label="Saved games on Memory Card"
                  >
                    {cardSaves.map(save => {
                      const matchedGame =
                        recentCartridges.find(
                          c =>
                            String(c.id || '').toLowerCase() ===
                            String(save.gameId || '').toLowerCase()
                        ) ||
                        demoCatalog.find(
                          d =>
                            String(d.id || '').toLowerCase() ===
                              String(save.gameId || '').toLowerCase() ||
                            String(d.slug || '').toLowerCase() ===
                              String(save.gameId || '').toLowerCase()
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
                              onClick={() => launchSaveGame(save)}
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
                    No saves on this <code>.pxa</code> card yet. Launch any cartridge and save
                    in-game to write directly to your Memory Card.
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
                  Insert a <code>.pxa</code> Memory Card to view saved worlds, carry your hero
                  across cartridges, and resume progress offline.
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

          {/* 2. Cartridge Drop Slot & URL Loader */}
          <section className="cartridge-slot-bay" aria-label="Insert Cartridge">
            <span className="console-stage-kicker">CARTRIDGE SLOT</span>
            <label className="package-picker">
              <span className="package-icon" aria-hidden="true">
                ＋
              </span>
              <span>
                <strong>Open .pxz Cartridge or .pxa Card</strong>
                <small>Click or drop anywhere on the deck</small>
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
              <label htmlFor="manifest-url">Load Cartridge URL</label>
              <div className="manifest-input-row">
                <Input
                  id="manifest-url"
                  type="text"
                  inputMode="url"
                  placeholder="Paste a .pxz or manifest URL"
                  value={manifestInput}
                  onChange={event => onManifestInputChange(event.target.value)}
                  required
                />
                <Button variant="primary" className="launcher-button compact" type="submit">
                  Load
                </Button>
              </div>
            </form>
          </section>
        </aside>
      </div>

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

      <footer className="launcher-footnote">
        <span>PixoSpritz 2.5HD Console</span>
        <span aria-hidden="true">·</span>
        <span>Create, Play, Share &amp; Remix across the Pixoverse</span>
        <span aria-hidden="true">·</span>
        <span>Verified Cartridges · Offline-Ready</span>
      </footer>
    </main>
  );
}
