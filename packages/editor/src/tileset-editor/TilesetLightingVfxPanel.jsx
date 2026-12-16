import PropTypes from 'prop-types';

/**
 * Extracted Lighting & VFX inspector tab for TilesetEditor.
 * Manages per-texture emissive intensity, point lights (color, radius,
 * intensity, Z offset, torch flicker), and attached particle emitters.
 * @param {{ selectedTexture: string, data: Record<string, any>, emitterPresets: Array<any>, commitData: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export function TilesetLightingVfxPanel({
  selectedTexture,
  data,
  emitterPresets,
  commitData,
}) {
  const emissiveVal = data?.emissive?.[selectedTexture];
  const light = data?.tileLights?.[selectedTexture];
  const emitter = data?.tileEmitters?.[selectedTexture];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        marginTop: 8,
        fontSize: 11,
      }}
    >
      <div
        style={{
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 6,
          padding: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={Boolean(emissiveVal)}
            onChange={e => {
              const checked = e.target.checked;
              commitData(cur => {
                const emissive = { ...(cur.emissive || {}) };
                if (checked) emissive[selectedTexture] = 1.0;
                else delete emissive[selectedTexture];
                return { ...cur, emissive };
              });
            }}
          />
          <span>Self-Illuminated (Emissive Glow)</span>
        </label>
        {Boolean(emissiveVal) && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>
              Glow Intensity:{' '}
              <strong>
                {Number(emissiveVal === true ? 1 : emissiveVal).toFixed(2)}
              </strong>
            </span>
            <input
              type="range"
              aria-label="Emissive glow intensity"
              min={0.1}
              max={2.0}
              step={0.05}
              value={Number(emissiveVal === true ? 1 : emissiveVal) || 1}
              onChange={e => {
                const val = Number(e.target.value) || 1.0;
                commitData(cur => ({
                  ...cur,
                  emissive: {
                    ...(cur.emissive || {}),
                    [selectedTexture]: val,
                  },
                }));
              }}
            />
          </label>
        )}
      </div>

      <div
        style={{
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 6,
          padding: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={Boolean(light)}
            onChange={e => {
              const checked = e.target.checked;
              commitData(cur => {
                const tileLights = { ...(cur.tileLights || {}) };
                if (checked) {
                  tileLights[selectedTexture] = {
                    color: [1.0, 0.78, 0.35],
                    radius: 4.5,
                    intensity: 1.2,
                    offsetZ: 0.75,
                    flicker: { speed: 6, amount: 0.15 },
                  };
                } else {
                  delete tileLights[selectedTexture];
                }
                return { ...cur, tileLights };
              });
            }}
          />
          <span>Attached Point Light</span>
        </label>
        {light && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Color</span>
              <input
                type="color"
                aria-label="Tile light color"
                value={(() => {
                  const c = light.color || [1, 0.78, 0.35];
                  return `#${c
                    .map(v =>
                      Math.round(Math.max(0, Math.min(1, v)) * 255)
                        .toString(16)
                        .padStart(2, '0')
                    )
                    .join('')}`;
                })()}
                onChange={e => {
                  const hex = e.target.value.replace('#', '');
                  const color = [
                    parseInt(hex.slice(0, 2), 16) / 255,
                    parseInt(hex.slice(2, 4), 16) / 255,
                    parseInt(hex.slice(4, 6), 16) / 255,
                  ];
                  commitData(cur => ({
                    ...cur,
                    tileLights: {
                      ...(cur.tileLights || {}),
                      [selectedTexture]: {
                        ...(cur.tileLights?.[selectedTexture] || {}),
                        color,
                      },
                    },
                  }));
                }}
              />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
              <label>
                <span>Radius</span>
                <input
                  type="number"
                  className="ps-input"
                  min={0.5}
                  max={20}
                  step={0.5}
                  value={light.radius ?? 4.5}
                  onChange={e => {
                    const val = Number(e.target.value) || 4.5;
                    commitData(cur => ({
                      ...cur,
                      tileLights: {
                        ...(cur.tileLights || {}),
                        [selectedTexture]: {
                          ...(cur.tileLights?.[selectedTexture] || {}),
                          radius: val,
                        },
                      },
                    }));
                  }}
                />
              </label>
              <label>
                <span>Intensity</span>
                <input
                  type="number"
                  className="ps-input"
                  min={0.1}
                  max={5}
                  step={0.1}
                  value={light.intensity ?? 1.2}
                  onChange={e => {
                    const val = Number(e.target.value) || 1.2;
                    commitData(cur => ({
                      ...cur,
                      tileLights: {
                        ...(cur.tileLights || {}),
                        [selectedTexture]: {
                          ...(cur.tileLights?.[selectedTexture] || {}),
                          intensity: val,
                        },
                      },
                    }));
                  }}
                />
              </label>
              <label>
                <span>Z Offset</span>
                <input
                  type="number"
                  className="ps-input"
                  min={-2}
                  max={6}
                  step={0.25}
                  value={light.offsetZ ?? 0.75}
                  onChange={e => {
                    const val = Number(e.target.value);
                    commitData(cur => ({
                      ...cur,
                      tileLights: {
                        ...(cur.tileLights || {}),
                        [selectedTexture]: {
                          ...(cur.tileLights?.[selectedTexture] || {}),
                          offsetZ: Number.isFinite(val) ? val : 0.75,
                        },
                      },
                    }));
                  }}
                />
              </label>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={Boolean(light.flicker)}
                onChange={e => {
                  const checked = e.target.checked;
                  commitData(cur => {
                    const nextLight = { ...(cur.tileLights?.[selectedTexture] || {}) };
                    if (checked) nextLight.flicker = { speed: 6, amount: 0.15 };
                    else delete nextLight.flicker;
                    return {
                      ...cur,
                      tileLights: { ...(cur.tileLights || {}), [selectedTexture]: nextLight },
                    };
                  });
                }}
              />
              <span>Torch / Flame Flicker</span>
            </label>
            {light.flicker && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                <label>
                  <span>Flicker Speed</span>
                  <input
                    type="number"
                    className="ps-input"
                    min={0.5}
                    max={30}
                    step={0.5}
                    value={light.flicker.speed ?? 6}
                    onChange={e => {
                      const speed = Number(e.target.value) || 6;
                      commitData(cur => ({
                        ...cur,
                        tileLights: {
                          ...(cur.tileLights || {}),
                          [selectedTexture]: {
                            ...(cur.tileLights?.[selectedTexture] || {}),
                            flicker: {
                              ...(cur.tileLights?.[selectedTexture]?.flicker || {}),
                              speed,
                            },
                          },
                        },
                      }));
                    }}
                  />
                </label>
                <label>
                  <span>Flicker Amount</span>
                  <input
                    type="number"
                    className="ps-input"
                    min={0}
                    max={1}
                    step={0.05}
                    value={light.flicker.amount ?? 0.15}
                    onChange={e => {
                      const amount = Math.max(0, Math.min(1, Number(e.target.value) || 0));
                      commitData(cur => ({
                        ...cur,
                        tileLights: {
                          ...(cur.tileLights || {}),
                          [selectedTexture]: {
                            ...(cur.tileLights?.[selectedTexture] || {}),
                            flicker: {
                              ...(cur.tileLights?.[selectedTexture]?.flicker || {}),
                              amount,
                            },
                          },
                        },
                      }));
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>

      <div
        style={{
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 6,
          padding: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={Boolean(emitter)}
            onChange={e => {
              const checked = e.target.checked;
              commitData(cur => {
                const tileEmitters = { ...(cur.tileEmitters || {}) };
                if (checked) {
                  tileEmitters[selectedTexture] = { preset: 'embers', rate: 4 };
                } else {
                  delete tileEmitters[selectedTexture];
                }
                return { ...cur, tileEmitters };
              });
            }}
          />
          <span>Attached Particle Emitter</span>
        </label>
        {emitter && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 68px', gap: 4 }}>
            <label>
              <span>Preset</span>
              <select
                className="ps-input"
                value={emitter.preset || 'embers'}
                onChange={e => {
                  const preset = e.target.value;
                  commitData(cur => ({
                    ...cur,
                    tileEmitters: {
                      ...(cur.tileEmitters || {}),
                      [selectedTexture]: {
                        ...(cur.tileEmitters?.[selectedTexture] || {}),
                        preset,
                      },
                    },
                  }));
                }}
              >
                {emitterPresets.map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Rate</span>
              <input
                type="number"
                className="ps-input"
                min={1}
                max={30}
                value={emitter.rate ?? 4}
                onChange={e => {
                  const rate = Number(e.target.value) || 4;
                  commitData(cur => ({
                    ...cur,
                    tileEmitters: {
                      ...(cur.tileEmitters || {}),
                      [selectedTexture]: {
                        ...(cur.tileEmitters?.[selectedTexture] || {}),
                        rate,
                      },
                    },
                  }));
                }}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}

TilesetLightingVfxPanel.propTypes = {
  selectedTexture: PropTypes.string.isRequired,
  data: PropTypes.object.isRequired,
  emitterPresets: PropTypes.arrayOf(PropTypes.string).isRequired,
  commitData: PropTypes.func.isRequired,
};

export default TilesetLightingVfxPanel;
