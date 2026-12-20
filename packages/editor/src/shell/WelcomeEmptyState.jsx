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
}) {
  const [templatesList, setTemplatesList] = useState([]);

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
      <h2 className="editor-empty-state__title">Start with a world.</h2>
      <p className="editor-empty-state__desc">
        Create a clean blank 2.5HD cartridge, start from a template, import a <code>.pxpack</code>{' '}
        kit, or remix a playable Pixoverse world.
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
          <h3 className="editor-empty-state__quickstart-title">Choose a starting template</h3>
          <div className="editor-quickstart-grid">
            {templatesList.map(t => (
              <button
                type="button"
                key={t.id}
                className="editor-quickstart-card"
                onClick={() => handleLoadTemplate(t)}
              >
                <div className="editor-quickstart-card__title">
                  <span className="editor-quickstart-card__icon" aria-hidden="true">
                    {t.icon || '📄'}
                  </span>
                  <span>{t.name}</span>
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
