import { formatBracketArgs } from './vfxTimelineUtils.js';

/**
 * Typed parameter fields for `@camera` keyframes.
 * @param {{ parsed: Record<string, any>, onChangeArgs: Function }} props
 * @returns {JSX.Element}
 */
export default function VfxCameraArgsFields({ parsed, onChangeArgs }) {
  const camMode = parsed.positional[0] || 'zoom';
  const emitCam = (mode, params) => onChangeArgs(formatBracketArgs([mode], params));

  return (
    <div className="ps-row-wrap-grow">
      <select
        aria-label="Camera mode"
        value={camMode}
        onChange={e => {
          const next = e.target.value;
          if (next === 'shake') {
            emitCam(next, { intensity: parsed.intensity ?? 6, duration: parsed.duration ?? 260 });
          } else if (next === 'pan' || next === 'focus') {
            emitCam(next, {
              x: parsed.x ?? 5,
              y: parsed.y ?? 5,
              duration: parsed.duration ?? 350,
            });
          } else if (next === 'pop' || next === 'reset') {
            emitCam(next, { duration: parsed.duration ?? 300 });
          } else {
            emitCam(next, {
              distance: parsed.distance ?? 12,
              pitch: parsed.pitch ?? 24,
              duration: parsed.duration ?? 350,
            });
          }
        }}
        className="vfx-input vfx-input--72"
      >
        {['zoom', 'shake', 'pan', 'focus', 'pop', 'reset'].map(m => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
      {camMode === 'shake' && (
        <label className="ps-text-xxs">
          Int{' '}
          <input
            type="number"
            step="0.5"
            aria-label="Shake intensity"
            value={Number(parsed.intensity ?? 6)}
            onChange={e =>
              emitCam(camMode, {
                intensity: e.target.value,
                duration: parsed.duration ?? 260,
              })
            }
            className="vfx-input"
          />
        </label>
      )}
      {(camMode === 'pan' || camMode === 'focus') && (
        <>
          <label className="ps-text-xxs">
            X{' '}
            <input
              type="number"
              aria-label="Camera X"
              value={Number(parsed.x ?? 5)}
              onChange={e =>
                emitCam(camMode, {
                  x: e.target.value,
                  y: parsed.y ?? 5,
                  duration: parsed.duration ?? 350,
                })
              }
              className="vfx-input vfx-input--44"
            />
          </label>
          <label className="ps-text-xxs">
            Y{' '}
            <input
              type="number"
              aria-label="Camera Y"
              value={Number(parsed.y ?? 5)}
              onChange={e =>
                emitCam(camMode, {
                  x: parsed.x ?? 5,
                  y: e.target.value,
                  duration: parsed.duration ?? 350,
                })
              }
              className="vfx-input vfx-input--44"
            />
          </label>
        </>
      )}
      {camMode === 'zoom' && (
        <>
          <label className="ps-text-xxs">
            Dist{' '}
            <input
              type="number"
              aria-label="Camera distance"
              value={Number(parsed.distance ?? 12)}
              onChange={e =>
                emitCam(camMode, {
                  distance: e.target.value,
                  pitch: parsed.pitch ?? 24,
                  duration: parsed.duration ?? 350,
                })
              }
              className="vfx-input"
            />
          </label>
          <label className="ps-text-xxs">
            Pitch{' '}
            <input
              type="number"
              aria-label="Camera pitch"
              value={Number(parsed.pitch ?? 24)}
              onChange={e =>
                emitCam(camMode, {
                  distance: parsed.distance ?? 12,
                  pitch: e.target.value,
                  duration: parsed.duration ?? 350,
                })
              }
              className="vfx-input"
            />
          </label>
        </>
      )}
      <label className="ps-text-xxs">
        Dur(ms){' '}
        <input
          type="number"
          aria-label="Camera duration"
          value={Number(parsed.duration ?? 350)}
          onChange={e => {
            const params = { duration: e.target.value };
            if (camMode === 'shake') params.intensity = parsed.intensity ?? 6;
            else if (camMode === 'pan' || camMode === 'focus') {
              params.x = parsed.x ?? 5;
              params.y = parsed.y ?? 5;
            } else if (camMode === 'zoom') {
              params.distance = parsed.distance ?? 12;
              params.pitch = parsed.pitch ?? 24;
            }
            emitCam(camMode, params);
          }}
          className="vfx-input"
        />
      </label>
    </div>
  );
}
