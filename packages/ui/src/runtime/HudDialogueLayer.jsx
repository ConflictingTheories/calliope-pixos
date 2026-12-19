import PropTypes from 'prop-types';
import PanelOrnaments from './PanelOrnaments.jsx';

/**
 * Renders portrait dialogue boxes, branching choice dialogs, and battle/mission summary cards.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function HudDialogueLayer({
  resolvedLayout,
  cornerOrnament,
  renderDialogue,
  activeMessage,
  portraitSrc,
  dismissMessage,
  activeChoice,
  choiceIndex,
  setChoiceIndex,
  selectChoice,
  battleResults,
  dismissBattleResults,
  renderCursor,
}) {
  return (
    <>
      {resolvedLayout.dialogue.enabled !== false && renderDialogue && activeMessage && (
        <div
          className="pixos-hud-dialogue pixos-themed-panel"
          role="dialog"
          aria-modal="true"
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
          onClick={dismissMessage}
        >
          <PanelOrnaments ornament={cornerOrnament} />
          <div className="pixos-hud-dialogue-inner">
            {resolvedLayout.dialogue.showPortrait !== false && portraitSrc && (
              <div className="pixos-hud-dialogue-portrait-frame">
                <img
                  src={portraitSrc}
                  alt={activeMessage.speaker || 'Portrait'}
                  className="pixos-hud-dialogue-portrait"
                />
              </div>
            )}
            <div className="pixos-hud-dialogue-copy">
              {activeMessage.speaker && (
                <div className="pixos-hud-dialogue-speaker">{activeMessage.speaker}</div>
              )}
              <div className="pixos-hud-dialogue-text">{activeMessage.text}</div>
              {resolvedLayout.dialogue.showContinueHint !== false && (
                <div className="pixos-hud-dialogue-footer">
                  {resolvedLayout.dialogue.continueText ||
                    'Press Enter / Space or click to continue'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {resolvedLayout.dialogue.enabled !== false && renderDialogue && activeChoice && (
        <div
          className="pixos-hud-dialogue pixos-themed-panel"
          role="dialog"
          aria-modal="true"
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
        >
          <PanelOrnaments ornament={cornerOrnament} />
          <div className="pixos-hud-dialogue-speaker">Choose an Action</div>
          <div className="pixos-hud-dialogue-text">{activeChoice.prompt}</div>
          <div className="pixos-hud-dialogue-choices">
            {(activeChoice.options || []).map((opt, idx) => (
              <button
                key={`${opt}-${idx}`}
                type="button"
                className={`pixos-hud-dialogue-choice ${idx === choiceIndex ? 'selected' : ''}`}
                onMouseEnter={() => setChoiceIndex(idx)}
                onClick={() => selectChoice(idx)}
              >
                {idx === choiceIndex && (
                  <span className="pixos-hud-action-cursor">{renderCursor()} </span>
                )}
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {resolvedLayout.resultsCard.enabled !== false && battleResults && (
        <div
          className="pixos-hud-battle-results"
          role="dialog"
          aria-label="Summary"
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
        >
          <div
            className={`pixos-hud-battle-card pixos-themed-panel ${
              battleResults.victory === false ? 'is-defeat' : 'is-victory'
            }`}
          >
            <PanelOrnaments ornament={cornerOrnament} />
            <div className="pixos-hud-battle-badge">
              {battleResults.badge || (battleResults.victory === false ? 'FAILED' : 'COMPLETE')}
            </div>
            <h3 className="pixos-hud-battle-title">
              {battleResults.title || (battleResults.victory === false ? 'Failed' : 'Complete')}
            </h3>
            {battleResults.summary && (
              <p className="pixos-hud-battle-summary">{battleResults.summary}</p>
            )}
            {Array.isArray(battleResults.rewards) && battleResults.rewards.length > 0 && (
              <ul className="pixos-hud-battle-rewards">
                {battleResults.rewards.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
            <button type="button" className="pixos-hud-battle-btn" onClick={dismissBattleResults}>
              Continue
            </button>
          </div>
        </div>
      )}
    </>
  );
}

HudDialogueLayer.propTypes = {
  resolvedLayout: PropTypes.object.isRequired,
  cornerOrnament: PropTypes.string,
  renderDialogue: PropTypes.bool,
  activeMessage: PropTypes.object,
  portraitSrc: PropTypes.string,
  dismissMessage: PropTypes.func.isRequired,
  activeChoice: PropTypes.object,
  choiceIndex: PropTypes.number.isRequired,
  setChoiceIndex: PropTypes.func.isRequired,
  selectChoice: PropTypes.func.isRequired,
  battleResults: PropTypes.object,
  dismissBattleResults: PropTypes.func.isRequired,
  renderCursor: PropTypes.func.isRequired,
};
