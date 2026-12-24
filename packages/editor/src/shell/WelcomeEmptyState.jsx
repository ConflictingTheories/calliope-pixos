import { useEffect, useState } from 'react';
import { Button as UIButton } from '@pixospritz/ui';
import { loadTemplatesIndex } from '../data/loadTemplates.js';

/**
 * Empty workbench start screen shown when no document tabs are open.
 * @param {{ creatorSession: Record<string, any>, demoModeBadge: boolean, modals: Record<string, any>, loadDemo: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function WelcomeEmptyState({
  creatorSession,
  demoModeBadge,
  modals,
  loadDemo,
  zipFileInputRef,
  handleCreateBlankProject,
  handleLoadTemplate,
  handleOpenFolderProject,
  folderProjectSupported = false,
}) {
  const [templatesList, setTemplatesList] = useState([]);
  const [templateFormat, setTemplateFormat] = useState('all');
  const [showRemixGallery, setShowRemixGallery] = useState(false);
  const [loadingTemplateId, setLoadingTemplateId] = useState(null);

  const FORMAT_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'game', label: 'Game' },
    { id: 'visual-novel', label: 'Visual Novel' },
    { id: 'cinema', label: 'Movie' },
  ];

  const hasTieredCatalog = templatesList.some(t => t.tier === 'starter');
  const tierFiltered =
    showRemixGallery || !hasTieredCatalog
      ? templatesList
      : templatesList.filter(t => t.tier === 'starter');
  const visibleTemplates =
    templateFormat === 'all'
      ? tierFiltered
      : tierFiltered.filter(t => (t.formatMode || 'game') === templateFormat);
  const starterCount = hasTieredCatalog
    ? templatesList.filter(t => t.tier === 'starter').length
    : templatesList.length;
  const remixCount = hasTieredCatalog ? templatesList.filter(t => t.tier !== 'starter').length : 0;

  useEffect(() => {
    if (modals.startIntent !== 'make' || templatesList.length > 0) return undefined;
    let alive = true;
    loadTemplatesIndex()
      .then(data => {
        if (alive && Array.isArray(data?.templates)) setTemplatesList(data.templates);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [modals.startIntent, templatesList.length]);

  return (
    <div className="editor-empty-state">
      <div className="editor-empty-state__eyebrow">
        <span>PIXOSPRITZ STUDIO · 2.5HD WORKBENCH</span>
        <button
          type="button"
          className={`editor-empty-state__account-pill${creatorSession?.user ? ' is-signed-in' : ''}`}
          onClick={() => {
            modals.setCreatorGateReason('');
            modals.setCreatorGateOpen(true);
          }}
        >
          {creatorSession?.user
            ? `Creator: @${creatorSession.user.username || creatorSession.user.displayName}`
            : demoModeBadge
              ? 'Offline Studio · Sign In to Publish'
              : 'Sign In to Creator Account'}
        </button>
      </div>
      <h2 className="editor-empty-state__title">Start with a Spritz.</h2>
      <p className="editor-empty-state__desc">
        Create a portable 2.5HD <code>.pxz</code> cartridge — games, visual novels, and diorama
        movies all share the exact same runtime.
      </p>
      <div className="editor-start-hero">
        <button
          type="button"
          className="editor-start-card editor-start-card--primary"
          onClick={() => void handleCreateBlankProject()}
        >
          <span className="editor-start-card__kicker">Blank Canvas</span>
          <strong>New Blank Project</strong>
          <span>
            Start with a clean, empty 2.5HD zone ready for your own tilesets, sprites, or{' '}
            <code>.pxpack</code> kits.
          </span>
        </button>
        <button
          type="button"
          className="editor-start-card"
          onClick={() => modals.setStartIntent('make')}
        >
          <span className="editor-start-card__kicker">Starter Templates</span>
          <strong>Start from a Template</strong>
          <span>
            Pick a ready-to-run 2.5HD starter for RPGs, tactics, platformers, visual novels, or
            shorts.
          </span>
        </button>
      </div>
      <div className="editor-empty-state__secondary">
        <button
          type="button"
          className="editor-empty-state__textbtn"
          onClick={() => zipFileInputRef.current?.click()}
        >
          Open a .pxz or .pxpack file
        </button>
        {handleOpenFolderProject && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className="editor-empty-state__textbtn"
              onClick={() => void handleOpenFolderProject()}
              title={
                folderProjectSupported
                  ? 'Open an uncompressed Git-ready local project folder'
                  : 'Requires Chromium/Edge or Desktop Studio'
              }
            >
              Open Local Folder (Git)
            </button>
          </>
        )}
        <span aria-hidden="true">·</span>
        <button
          type="button"
          className="editor-empty-state__textbtn"
          onClick={() => modals.setAssetImportOpen(true)}
        >
          Import Asset Pack (.pxpack)
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          className="editor-empty-state__textbtn"
          onClick={() => void loadDemo('emberfall-haven')}
        >
          Remix Emberfall Haven
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          className="editor-empty-state__textbtn"
          onClick={() => modals.setShowMoreStart(v => !v)}
          aria-expanded={modals.showMoreStart}
        >
          {modals.showMoreStart ? 'Hide Pixoverse demos' : 'More Pixoverse demos'}
        </button>
      </div>
      {modals.showMoreStart && (
        <div className="editor-empty-state__more">
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('astral-sanctum')}
          >
            Astral Sanctum (boss showcase)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('skyward-citadel')}
          >
            Skyward Citadel (platformer)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('verdant-sanctum')}
          >
            Verdant Sanctum (tactical)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('aether-chronicles')}
          >
            Aether Chronicles (2.5HD)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('lantern-plaza-mp')}
          >
            Lantern Plaza (multiplayer)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('elemental-trials')}
          >
            The Elemental Trials (starter)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('moonlit-conservatory-vn')}
          >
            Moonlit Conservatory (VN)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('clockwork-elegy-cinema')}
          >
            Clockwork Elegy (Film)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('clockwork-manor-pnc')}
          >
            Clockwork Manor (Point-n-Click)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('prism-sanctuary-puzzle')}
          >
            Prism Sanctuary (Puzzle)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('maple-hearth-life')}
          >
            Maple Hearth (Life Sim)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('harborcrest-builder')}
          >
            Harborcrest (City Builder)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('ashen-cathedral-souls')}
          >
            Ashen Cathedral (Souls-Lite)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('blackwood-asylum-horror')}
          >
            Blackwood Ward (Horror)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('velvet-heist-stealth')}
          >
            Velvet Heist (Stealth)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('horizon-drift-infinite')}
          >
            Horizon Drift (Infinite World)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('starwing-corridor-rail')}
          >
            Starwing Trench (Rail Shooter)
          </UIButton>
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('neon-breach-fps')}
          >
            Neon Breach (FPS)
          </UIButton>
          <UIButton
            variant="ghost"
            size="medium"
            onClick={() => {
              modals.setAvatarViewerData(null);
              modals.setAvatarViewerOpen(true);
            }}
          >
            Inspect a .pxa avatar
          </UIButton>
        </div>
      )}
      <div className="editor-empty-state__loop" aria-label="PixoSpritz workflow">
        <div className="editor-empty-state__loop-step">
          <span className="editor-empty-state__loop-num">01 · World</span>
          <strong>Paint &amp; Link Maps</strong>
          <span>Build 2.5HD zones and connect doorways in the World Graph.</span>
        </div>
        <div className="editor-empty-state__loop-step">
          <span className="editor-empty-state__loop-num">02 · Craft</span>
          <strong>Sprites &amp; Tilesets</strong>
          <span>Slice 8-direction animations and compose 3D tile blocks.</span>
        </div>
        <div className="editor-empty-state__loop-step">
          <span className="editor-empty-state__loop-num">03 · Direct</span>
          <strong>Scripts &amp; Cutscenes</strong>
          <span>Wire NPC hooks in PixoScript and stage dialogue in SpritzCut.</span>
        </div>
        <div className="editor-empty-state__loop-step">
          <span className="editor-empty-state__loop-num">04 · Ship</span>
          <strong>Playtest &amp; Export</strong>
          <span>Test live with Ctrl+T and export a single .pxz cartridge.</span>
        </div>
      </div>
      {modals.startIntent === 'make' && (
        <div className="editor-empty-state__quickstart">
          <div className="editor-empty-state__quickstart-head">
            <h3 className="editor-empty-state__quickstart-title">
              {showRemixGallery ? 'All Templates & Remix Gallery' : 'Core Starter Templates'}
            </h3>
            <div
              role="group"
              aria-label="Filter templates by format"
              className="editor-empty-state__filter-row"
            >
              {FORMAT_FILTERS.map(f => (
                <UIButton
                  key={f.id}
                  size="small"
                  variant={templateFormat === f.id ? 'primary' : 'ghost'}
                  aria-pressed={templateFormat === f.id}
                  onClick={() => setTemplateFormat(f.id)}
                >
                  {f.label}
                </UIButton>
              ))}
              {remixCount > 0 && (
                <UIButton
                  size="small"
                  variant={showRemixGallery ? 'secondary' : 'ghost'}
                  aria-pressed={showRemixGallery}
                  onClick={() => setShowRemixGallery(v => !v)}
                >
                  {showRemixGallery
                    ? `Core ${starterCount} Starters`
                    : `Remix Gallery (+${remixCount})`}
                </UIButton>
              )}
            </div>
          </div>
          <div className="editor-quickstart-grid">
            {visibleTemplates.map(t => (
              <button
                type="button"
                key={t.id}
                className="editor-quickstart-card"
                disabled={Boolean(loadingTemplateId)}
                onClick={async () => {
                  setLoadingTemplateId(t.id);
                  try {
                    await handleLoadTemplate(t);
                  } finally {
                    setLoadingTemplateId(null);
                  }
                }}
              >
                <div className="editor-quickstart-card__title">
                  <span className="editor-quickstart-card__icon" aria-hidden="true">
                    {loadingTemplateId === t.id ? '⏳' : t.icon || '📄'}
                  </span>
                  <span>{loadingTemplateId === t.id ? `Opening ${t.name}…` : t.name}</span>
                  {t.difficulty && (
                    <span className="editor-quickstart-card__level">{t.difficulty}</span>
                  )}
                </div>
                {t.genre && <div className="editor-quickstart-card__genre">{t.genre}</div>}
                <p className="editor-quickstart-card__desc">{t.description}</p>
                {Array.isArray(t.teaches) && t.teaches.length > 0 && (
                  <div className="editor-quickstart-card__skills">
                    {t.teaches.map(skill => (
                      <span key={skill} className="editor-quickstart-card__skill">
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default WelcomeEmptyState;
