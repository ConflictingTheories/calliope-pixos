import { memo } from 'react';
import {
  AlertCircle,
  Clapperboard,
  Flame,
  Frown,
  Image as ImageIcon,
  Meh,
  Mic,
  Moon,
  Smile,
  Sparkles,
} from 'lucide-react';
import { Button } from '@pixospritz/ui';

const EXPRESSION_META = Object.freeze({
  smile: { Icon: Smile, label: 'SMILE', tone: 'positive' },
  sad: { Icon: Frown, label: 'SAD', tone: 'cool' },
  annoyed: { Icon: Flame, label: 'ANNOYED', tone: 'warm' },
  angry: { Icon: Flame, label: 'ANGRY', tone: 'warm' },
  shocked: { Icon: AlertCircle, label: 'SHOCKED', tone: 'accent' },
  neutral: { Icon: Meh, label: 'NEUTRAL', tone: 'muted' },
  smirk: { Icon: Sparkles, label: 'SMIRK', tone: 'accent' },
  worried: { Icon: AlertCircle, label: 'WORRIED', tone: 'warm' },
  tired: { Icon: Moon, label: 'TIRED', tone: 'cool' },
});

function ExpressionBadge({ expression }) {
  if (!expression) return null;
  const key = String(expression).toLowerCase();
  const meta = EXPRESSION_META[key] || { Icon: Meh, label: key.toUpperCase(), tone: 'muted' };
  const Icon = meta.Icon;
  return (
    <span
      className={`cutscene-player__expr-pill is-${meta.tone}`}
      aria-label={`Expression: ${key}`}
    >
      <Icon size={11} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

/**
 * Static HUD, multi-slot cast portraits, cut-in, dialogue, subtitle, choice,
 * safe-zone guides, and transport overlay for `CutscenePlayer` (kept outside
 * the camera-transformed scene viewport).
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
function CutsceneHudOverlay({
  portraitVisible,
  portraitSrc,
  castSlots = null,
  currentExpression,
  activeSubtitle = null,
  activeVoice = null,
  lipSyncLevel = 0,
  showSafeZones = false,
  cutinVisible,
  cutinSrc,
  sceneMode,
  effectivePerspective = 'diorama',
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
  const slotList = castSlots
    ? ['left', 'center', 'right']
        .map(k => (castSlots[k] ? { ...castSlots[k], slot: k } : null))
        .filter(s => s && (s.portraitSrc || s.portraitUrl))
    : [];
  const hasCastSlots = slotList.length > 0 && !cutinVisible;

  return (
    <>
      {showSafeZones && (
        <div className="cutscene-player__safe-zones" aria-label="Broadcast safe zone guides">
          <div className="cutscene-player__safe-action" />
          <div className="cutscene-player__safe-title" />
        </div>
      )}

      {hasCastSlots ? (
        <div className="cutscene-player__cast-stage" aria-label="Cast portrait stage">
          {slotList.map(entry => {
            const imgSrc = entry.portraitSrc || entry.portraitUrl;
            const isSpeaking = Boolean(entry.active);
            const showLip = isSpeaking && lipSyncLevel > 0;
            const expr = entry.expression || (isSpeaking ? currentExpression : null);
            return (
              <div
                key={entry.slot}
                data-cast-slot={entry.slot}
                className={`cutscene-player__cast-slot cutscene-player__cast-slot--${entry.slot}${isSpeaking ? ' is-speaking' : ' is-dim'}`}
              >
                <img
                  src={imgSrc}
                  alt={entry.actor || entry.slot}
                  className="cutscene-player__portrait-img"
                />
                <div className="cutscene-player__cast-meta">
                  <span className="cutscene-player__cast-name">{entry.actor}</span>
                  {showLip && (
                    <span
                      className="cutscene-player__lipsync"
                      aria-label="Voice activity"
                      style={{ '--lip-level': lipSyncLevel.toFixed(2) }}
                    >
                      <span />
                      <span />
                      <span />
                    </span>
                  )}
                </div>
                {expr && <ExpressionBadge expression={expr} />}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className={`portrait cutscene-player__portrait${portraitVisible ? ' is-visible' : ''}`}
        >
          {portraitSrc && (
            <img src={portraitSrc} alt="portrait" className="cutscene-player__portrait-img" />
          )}
          {currentExpression && portraitVisible && (
            <ExpressionBadge expression={currentExpression} />
          )}
        </div>
      )}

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

      <div className="cutscene-player__hud-bar cutscene-player__hud-bar--right">
        <span
          className={`cutscene-player__mode-pill${isLive ? ' cutscene-player__mode-pill--live' : ''}${playing ? ' cutscene-player__mode-pill--playing' : ''}`}
        >
          {isLive ? (
            <>
              <Clapperboard size={11} aria-hidden="true" />{' '}
              {playing
                ? 'Playing · Game Cam'
                : effectivePerspective === 'game'
                  ? 'Game Cam · 2.5HD'
                  : 'Diorama · 2.5HD · Live In-Scene'}
            </>
          ) : (
            <>
              <ImageIcon size={11} aria-hidden="true" /> Backdrop Stage
            </>
          )}
        </span>
        {activeVoice?.target && (
          <span className="cutscene-player__voice-pill" aria-label="Active voice clip">
            <Mic size={11} aria-hidden="true" />
            {activeVoice.target.split('/').pop()}
          </span>
        )}
        {zoneBanner && <span className="cutscene-player__zone-banner">{zoneBanner}</span>}
        {speaker === '(skipped)' && !dialogueText && (
          <span className="cutscene-player__zone-banner">(skipped)</span>
        )}
      </div>

      {activeSubtitle?.text && (
        <div className="cutscene-player__subtitle" role="region" aria-label="Subtitle caption">
          {activeSubtitle.speaker && (
            <span className="cutscene-player__subtitle-speaker">{activeSubtitle.speaker}: </span>
          )}
          <span>{activeSubtitle.text}</span>
        </div>
      )}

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

      {Boolean(dialogueText && dialogueText.trim() && dialogueText !== '(press Play)') && (
        <div
          className={`dialogueBox cutscene-player__dialogue${!hasCastSlots && portraitVisible && portraitSrc ? ' has-portrait' : ''}`}
        >
          {speaker && speaker !== '—' && <div className="cutscene-player__speaker">{speaker}</div>}
          <div className="cutscene-player__text">{dialogueText}</div>
        </div>
      )}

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

const MemoCutsceneHudOverlay = memo(CutsceneHudOverlay);
MemoCutsceneHudOverlay.displayName = 'CutsceneHudOverlay';

export default MemoCutsceneHudOverlay;
