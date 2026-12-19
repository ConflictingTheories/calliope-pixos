import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

/**
 * Compact media transport bar for Visual Novels, Movies, and Podcasts played in Console.
 * Provides Play/Pause, Auto-Advance, Playback Speed, live `@subtitle` Captions toggle,
 * and Media Session API metadata registration for lock-screen / headset controls.
 */
export default function MediaTransportBar({
  engineRef,
  gameTitle,
  visible,
  onClose,
}) {
  const [paused, setPaused] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1); // 1x default
  const [captionsOn, setCaptionsOn] = useState(true);
  const [subtitle, setSubtitle] = useState(null);

  const speed = SPEED_OPTIONS[speedIdx];

  useEffect(() => {
    const onSubtitle = event => {
      const detail = event?.detail;
      if (!detail?.text) {
        setSubtitle(null);
        return;
      }
      setSubtitle({
        text: detail.text,
        speaker: detail.speaker || null,
      });
    };
    window.addEventListener('pixos:subtitle', onSubtitle);
    return () => window.removeEventListener('pixos:subtitle', onSubtitle);
  }, []);

  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaSession ||
      typeof globalThis.MediaMetadata !== 'function'
    ) {
      return;
    }
    try {
      navigator.mediaSession.metadata = new globalThis.MediaMetadata({
        title: gameTitle || 'PixoSpritz 2.5HD',
        artist: 'PixoSpritz Console',
      });
    } catch {
      // Ignore environments that restrict MediaMetadata construction
    }
  }, [gameTitle]);

  const togglePause = () => {
    const engine = engineRef?.current;
    const player = engine?.cutsceneManager?.activePlayer || engine?.cutscenePlayer;
    const next = !paused;
    setPaused(next);
    if (next) {
      player?.pause?.();
      engine?.setTimeScale?.(0, 0);
    } else {
      player?.resume?.();
      engine?.setTimeScale?.(speed, 0);
    }
  };

  const toggleAutoAdvance = () => {
    const next = !autoAdvance;
    setAutoAdvance(next);
    const engine = engineRef?.current;
    const player = engine?.cutsceneManager?.activePlayer || engine?.cutscenePlayer;
    player?.setAutoAdvance?.(next, 1400);
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
    const nextSpeed = SPEED_OPTIONS[nextIdx];
    setSpeedIdx(nextIdx);
    const engine = engineRef?.current;
    if (!paused) {
      engine?.setTimeScale?.(nextSpeed, 0);
    }
    const player = engine?.cutsceneManager?.activePlayer || engine?.cutscenePlayer;
    player?.setSpeed?.(Math.max(8, Math.round(40 / nextSpeed)));
  };

  return (
    <>
      {captionsOn && subtitle?.text && (
        <div className="media-subtitle-overlay" role="status" aria-live="polite">
          {subtitle.speaker && <span className="media-subtitle-speaker">{subtitle.speaker}: </span>}
          <span>{subtitle.text}</span>
        </div>
      )}
      {visible && (
        <div className="media-transport-bar" role="toolbar" aria-label="Media playback controls">
          <button
            type="button"
            className="media-transport-btn"
            onClick={togglePause}
            aria-pressed={paused}
          >
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            className="media-transport-btn"
            onClick={toggleAutoAdvance}
            aria-pressed={autoAdvance}
            title="Toggle dialogue auto-advance"
          >
            Auto: {autoAdvance ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            className="media-transport-btn"
            onClick={cycleSpeed}
            title="Cycle playback speed"
          >
            {speed}×
          </button>
          <button
            type="button"
            className="media-transport-btn"
            onClick={() => setCaptionsOn(v => !v)}
            aria-pressed={captionsOn}
            title="Toggle @subtitle captions"
          >
            CC: {captionsOn ? 'On' : 'Off'}
          </button>
          {onClose && (
            <button
              type="button"
              className="media-transport-btn media-transport-btn--close"
              onClick={onClose}
              aria-label="Hide media controls"
            >
              ×
            </button>
          )}
        </div>
      )}
    </>
  );
}

MediaTransportBar.propTypes = {
  engineRef: PropTypes.object,
  gameTitle: PropTypes.string,
  visible: PropTypes.bool,
  onClose: PropTypes.func,
};
