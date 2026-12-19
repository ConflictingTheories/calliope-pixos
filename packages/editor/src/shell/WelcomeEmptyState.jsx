import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Button as UIButton } from '@pixospritz/ui';
import { loadTemplatesIndex } from '../data/loadTemplates.js';
import { FORMAT_MODES, getFormatModeById } from './perspectives.js';

function readInitialFormatMode() {
  try {
    if (typeof window !== 'undefined') {
      const requested = new URLSearchParams(window.location.search).get('format');
      if (requested && FORMAT_MODES.some(m => m.id === requested)) {
        return requested;
      }
    }
    return localStorage.getItem('pixospritz_format_mode') || 'game';
  } catch {
    return 'game';
  }
}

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
  const [formatMode, setFormatMode] = useState(readInitialFormatMode);

  // Sync with EditorShell format switcher & auto-open templates when landing on a non-game format URL
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const requested = new URLSearchParams(window.location.search).get('format');
    if (requested && requested !== 'game' && FORMAT_MODES.some(m => m.id === requested)) {
      modals.setStartIntent?.('make');
    }
    const handleFormatChange = e => {
      const next = e?.detail;
      if (next && FORMAT_MODES.some(m => m.id === next)) {
        setFormatMode(next);
        if (next !== 'game') modals.setStartIntent?.('make');
      }
    };
    window.addEventListener('pixospritz:format-mode', handleFormatChange);
    return () => window.removeEventListener('pixospritz:format-mode', handleFormatChange);
  }, [modals]);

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

  const activeFormat = useMemo(() => getFormatModeById(formatMode), [formatMode]);
  const orderedTemplates = useMemo(() => {
    if (!templatesList.length) return templatesList;
    return [...templatesList].sort((a, b) => {
      const aMatch = (a.formatMode || 'game') === formatMode ? 0 : 1;
      const bMatch = (b.formatMode || 'game') === formatMode ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [templatesList, formatMode]);

  return (
    <div className="editor-empty-state">
      <div className="editor-empty-state__eyebrow">
        <span>PACKAGE WORKBENCH</span>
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
        Play a finished Spritz, or make your own from a 2.5HD starter template. Everything is
        local-first: your worlds stay on your machine until you choose to share them.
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
          <span>
            Pick a 2.5HD starter for games, visual novels, films, or podcasts. No setup, no install.
          </span>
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
          <UIButton
            variant="secondary"
            size="medium"
            onClick={() => void loadDemo('traverse-town')}
          >
            Traverse Town (twilight JRPG)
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
          <h3 className="editor-empty-state__quickstart-title">
            {formatMode !== 'game'
              ? `Choose a ${activeFormat.label} starting point`
              : 'Choose a starting point'}
          </h3>
          <div className="editor-quickstart-grid">
            {orderedTemplates.map(t => {
              const isFormatMatch = formatMode !== 'game' && t.formatMode === formatMode;
              return (
                <button
                  type="button"
                  key={t.id}
                  className={`editor-quickstart-card${isFormatMatch ? ' is-recommended' : ''}`}
                  data-format-mode={t.formatMode || 'game'}
                  onClick={() => handleLoadTemplate(t)}
                >
                  <div className="editor-quickstart-card__title">
                    <span className="editor-quickstart-card__icon" aria-hidden="true">
                      {t.icon || '📄'}
                    </span>
                    <span>{t.name}</span>
                    {isFormatMatch ? (
                      <span className="editor-quickstart-card__level">
                        {activeFormat.label} Starter
                      </span>
                    ) : (
                      t.difficulty && (
                        <span className="editor-quickstart-card__level">{t.difficulty}</span>
                      )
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
              );
            })}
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
