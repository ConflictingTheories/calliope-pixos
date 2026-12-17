import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button as UIButton } from '@pixospritz/ui';
import { loadTemplatesData } from '../data/loadTemplates.js';

/**
 * Empty workbench start screen shown when no document tabs are open (ED-01).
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
    loadTemplatesData()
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
      <div
        className="editor-empty-state__eyebrow"
        style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
      >
        <span>PACKAGE WORKBENCH</span>
        <button
          type="button"
          onClick={() => {
            modals.setCreatorGateReason('');
            modals.setCreatorGateOpen(true);
          }}
          style={{
            background: creatorSession?.user
              ? 'rgba(78, 205, 196, 0.16)'
              : 'rgba(255, 107, 157, 0.14)',
            border: creatorSession?.user
              ? '1px solid rgba(78, 205, 196, 0.45)'
              : '1px solid rgba(255, 107, 157, 0.45)',
            color: 'inherit',
            borderRadius: 999,
            padding: '2px 10px',
            fontSize: 11,
            fontWeight: 600,
            cursor: 'pointer',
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
        Play a finished Spritz, or make your own from a genre template. Everything is local-first:
        your worlds stay on your machine until you choose to share them.
      </p>
      <div className="editor-start-hero">
        <button
          type="button"
          className="editor-start-card editor-start-card--primary"
          onClick={() => void loadDemo('emberfall-haven')}
        >
          <span className="editor-start-card__kicker">Play a world</span>
          <strong>Emberfall Haven</strong>
          <span>
            The flagship 2.5HD vertical slice. Explore a finished world before you build one.
          </span>
        </button>
        <button
          type="button"
          className="editor-start-card"
          onClick={() => modals.setStartIntent('make')}
        >
          <span className="editor-start-card__kicker">Make a world</span>
          <strong>Start from a template</strong>
          <span>Pick a goal-shaped starter and make it yours. No setup, no install.</span>
        </button>
      </div>
      <div className="editor-empty-state__secondary">
        <button
          type="button"
          className="editor-empty-state__textbtn"
          onClick={() => zipFileInputRef.current?.click()}
        >
          Open a .pxz package
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          className="editor-empty-state__textbtn"
          onClick={() => modals.setShowMoreStart(v => !v)}
          aria-expanded={modals.showMoreStart}
        >
          {modals.showMoreStart ? 'Fewer ways to start' : 'More ways to start'}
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
            onClick={() => void loadDemo('balamb-garden')}
          >
            Balamb Garden (campus RPG)
          </UIButton>
          <UIButton variant="ghost" size="medium" onClick={handleCreateBlankProject}>
            New empty project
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
          <span>Build 2.5D zones and connect doorways in the World Graph.</span>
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
          <span>Test live with Ctrl+T and export a single .pxz package.</span>
        </div>
      </div>
      {modals.startIntent === 'make' && (
        <div className="editor-empty-state__quickstart">
          <h3 className="editor-empty-state__quickstart-title">Choose a starting point</h3>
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
                {t.genre && (
                  <div style={{ fontSize: 11, opacity: 0.78, marginBottom: 4 }}>{t.genre}</div>
                )}
                <p className="editor-quickstart-card__desc">{t.description}</p>
                {Array.isArray(t.teaches) && t.teaches.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 4,
                      marginTop: 8,
                      fontSize: 10,
                      opacity: 0.85,
                    }}
                  >
                    {t.teaches.map(skill => (
                      <span
                        key={skill}
                        style={{
                          padding: '2px 6px',
                          borderRadius: 4,
                          background: 'rgba(255,255,255,0.08)',
                        }}
                      >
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

WelcomeEmptyState.propTypes = {
  creatorSession: PropTypes.object,
  demoModeBadge: PropTypes.bool,
  modals: PropTypes.object.isRequired,
  loadDemo: PropTypes.func.isRequired,
  zipFileInputRef: PropTypes.object.isRequired,
  handleCreateBlankProject: PropTypes.func.isRequired,
  handleLoadTemplate: PropTypes.func.isRequired,
};

export default WelcomeEmptyState;
