import { memo } from 'react';
import PropTypes from 'prop-types';
import { Clapperboard, Image as ImageIcon } from 'lucide-react';
import { Button } from '@pixospritz/ui';

const EXPRESSION_EMOJI = Object.freeze({
  smile: '😊',
  sad: '😢',
  annoyed: '😠',
  shocked: '😨',
  neutral: '😐',
  smirk: '😏',
  worried: '😰',
  tired: '😴',
});

/**
 * Static HUD, portrait, cut-in, dialogue, choice, and transport overlay
 * for `CutscenePlayer` (kept outside the camera-transformed scene viewport).
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
function CutsceneHudOverlay({
  portraitVisible,
  portraitSrc,
  currentExpression,
  cutinVisible,
  cutinSrc,
  sceneMode,
  backdropSrc,
  zoneBanner,
  pendingChoice,
  speaker,
  dialogueText,
  eventsLength,
  scrubIndex,
  playing,
  onScrub,
  onPlay,
  onStop,
  onSkip,
}) {
  const isLive = sceneMode === 'live' && !backdropSrc;
  const expressionEmoji = currentExpression ? EXPRESSION_EMOJI[currentExpression] : null;

  return (
    <>
      <div className={`portrait cutscene-player__portrait${portraitVisible ? ' is-visible' : ''}`}>
        {portraitSrc && (
          <img src={portraitSrc} alt="portrait" className="cutscene-player__portrait-img" />
        )}
        {expressionEmoji && portraitVisible && (
          <div className="cutscene-player__expression">{expressionEmoji}</div>
        )}
      </div>

      <div
        className={`cutin cutscene-player__cutin${cutinVisible && cutinSrc ? ' is-visible' : ''}`}
      >
        {cutinSrc && (
          <div
            className="card cutscene-player__cutin-card"
            style={{ backgroundImage: `url(${cutinSrc})` }}
          />
        )}
      </div>

      <div className="cutscene-player__hud-bar">
        <span
          className={`cutscene-player__mode-pill${isLive ? ' cutscene-player__mode-pill--live' : ''}`}
        >
          {isLive ? (
            <>
              <Clapperboard size={11} aria-hidden="true" /> Live In-Scene
            </>
          ) : (
            <>
              <ImageIcon size={11} aria-hidden="true" /> Background Cutscene
            </>
          )}
        </span>
        <span
          title="Editor stage runs on the canonical PxcPlayer in 2D preview mode. Run Playtest (Ctrl+T) for full 3D WebGL shaders, fog, bloom, focal shift, and particle lighting."
          className="cutscene-player__hint-pill"
        >
          2D Stage Preview · Run Playtest for 3D WebGL
        </span>
        {zoneBanner && <span className="cutscene-player__zone-banner">{zoneBanner}</span>}
      </div>

      {pendingChoice && (
        <div data-player-control="true" className="cutscene-player__choices">
          {pendingChoice.options.map((opt, oIdx) => (
            <button
              key={oIdx}
              type="button"
              data-player-control="true"
              onClick={() => pendingChoice.onSelect(oIdx)}
              className="cutscene-player__choice-btn"
            >
              ▸ {typeof opt === 'string' ? opt : opt.text}
            </button>
          ))}
        </div>
      )}

      <div
        className={`dialogueBox cutscene-player__dialogue${portraitVisible && portraitSrc ? ' has-portrait' : ''}`}
      >
        <div className="cutscene-player__speaker">{speaker}</div>
        <div className="cutscene-player__text">{dialogueText}</div>
      </div>

      <div className="stageControls cutscene-player__controls" data-player-control="true">
        {eventsLength > 0 ? (
          <label data-player-control="true" className="cutscene-player__scrub-label">
            <span>Scrub</span>
            <input
              type="range"
              data-player-control="true"
              aria-label="Scrub cutscene timeline"
              min={0}
              max={Math.max(0, eventsLength - 1)}
              value={Math.max(0, scrubIndex)}
              onChange={e => onScrub(Number(e.target.value))}
              className="cutscene-player__scrub-range"
            />
            <span className="cutscene-player__scrub-count">
              {scrubIndex >= 0 ? scrubIndex + 1 : 0}/{eventsLength}
            </span>
          </label>
        ) : (
          <span />
        )}
        <div data-player-control="true" className="ps-row-gap-sm">
          <Button
            variant="ghost"
            size="small"
            data-player-control="true"
            className={`cutscene-player__btn-play${playing ? ' is-playing' : ''}`}
            onClick={onPlay}
            disabled={playing}
          >
            Play
          </Button>
          <Button
            variant="ghost"
            size="small"
            data-player-control="true"
            className="cutscene-player__btn-secondary"
            onClick={onStop}
            disabled={!playing}
          >
            Stop
          </Button>
          <Button
            variant="ghost"
            size="small"
            data-player-control="true"
            className="cutscene-player__btn-secondary"
            onClick={onSkip}
          >
            Skip
          </Button>
        </div>
      </div>
    </>
  );
}

CutsceneHudOverlay.propTypes = {
  portraitVisible: PropTypes.bool.isRequired,
  portraitSrc: PropTypes.string,
  currentExpression: PropTypes.string,
  cutinVisible: PropTypes.bool.isRequired,
  cutinSrc: PropTypes.string,
  sceneMode: PropTypes.string.isRequired,
  backdropSrc: PropTypes.string,
  zoneBanner: PropTypes.string,
  pendingChoice: PropTypes.shape({
    options: PropTypes.array.isRequired,
    onSelect: PropTypes.func.isRequired,
  }),
  speaker: PropTypes.string.isRequired,
  dialogueText: PropTypes.string.isRequired,
  eventsLength: PropTypes.number.isRequired,
  scrubIndex: PropTypes.number.isRequired,
  playing: PropTypes.bool.isRequired,
  onScrub: PropTypes.func.isRequired,
  onPlay: PropTypes.func.isRequired,
  onStop: PropTypes.func.isRequired,
  onSkip: PropTypes.func.isRequired,
};

const MemoCutsceneHudOverlay = memo(CutsceneHudOverlay);
MemoCutsceneHudOverlay.displayName = 'CutsceneHudOverlay';

export default MemoCutsceneHudOverlay;
