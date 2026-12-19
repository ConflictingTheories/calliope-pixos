/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Map Atmosphere, Lighting & Lens Panel
 * ---------------------------------------------------------------
 * Modular inspector for zone sun/hemisphere lighting, atmospheric
 * fog, look presets, bloom, 2.5HD tilt-shift depth-of-field, color
 * grading, and retro post-processing effects.
 */

import PropTypes from 'prop-types';
import { InputNumber } from '@pixospritz/ui';
import { resolveAtmosphereConfig } from 'pixospritz-core/engine/core/scene/atmospherePresets.js';
import {
  ENGINE_ATMOSPHERE_PRESETS,
  ATMOSPHERE_LOOK_PRESETS,
  normRgbToHex,
  hexToNormRgb,
} from './atmospherePresets.js';
import { SliderField, ColorSwatchField } from './AtmosphereFieldControls.jsx';
import { AtmospherePostFxSection } from './AtmospherePostFxSection.jsx';

export { ENGINE_ATMOSPHERE_PRESETS, ATMOSPHERE_LOOK_PRESETS, normRgbToHex, hexToNormRgb };

/**
 * @param {{ map: Record<string, any>, setMap: Function, setDirty: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export function AtmosphereAndLensPanel({ map, setMap, setDirty, selectedCell = null }) {
  const atmo = resolveAtmosphereConfig(map?.atmosphere);
  const pp = map?.postProcessing || {};

  const normalizeAtmoObject = prevAtmo => resolveAtmosphereConfig(prevAtmo);

  const patchAtmosphere = partial => {
    setMap(prev => ({
      ...(prev || {}),
      atmosphere: { ...normalizeAtmoObject(prev?.atmosphere), ...partial },
    }));
    setDirty(true);
  };

  const patchShadows = partial => {
    setMap(prev => {
      const baseAtmo = normalizeAtmoObject(prev?.atmosphere);
      const prevShadows =
        baseAtmo.shadows && typeof baseAtmo.shadows === 'object'
          ? baseAtmo.shadows
          : { enabled: baseAtmo.shadows !== false };
      return {
        ...(prev || {}),
        atmosphere: {
          ...baseAtmo,
          shadows: { ...prevShadows, ...partial },
        },
      };
    });
    setDirty(true);
  };

  const patchPixelVfx = partial => {
    setMap(prev => {
      const baseAtmo = normalizeAtmoObject(prev?.atmosphere);
      const prevShadows =
        baseAtmo.shadows && typeof baseAtmo.shadows === 'object'
          ? baseAtmo.shadows
          : { enabled: baseAtmo.shadows !== false };
      return {
        ...(prev || {}),
        atmosphere: {
          ...baseAtmo,
          shadows: {
            ...prevShadows,
            pixelVfx: { ...(prevShadows.pixelVfx || {}), ...partial },
          },
        },
      };
    });
    setDirty(true);
  };

  const patchPostEffect = (key, partial, defaults = {}) => {
    setMap(prev => ({
      ...(prev || {}),
      postProcessing: {
        ...(prev?.postProcessing || {}),
        [key]: {
          ...defaults,
          ...(prev?.postProcessing?.[key] || {}),
          ...partial,
        },
      },
    }));
    setDirty(true);
  };

  const applyPreset = preset => {
    setMap(prev => ({
      ...(prev || {}),
      atmosphere: { ...normalizeAtmoObject(prev?.atmosphere), ...preset.atmosphere },
      postProcessing: { ...(prev?.postProcessing || {}), ...preset.postProcessing },
    }));
    setDirty(true);
  };

  const applyEnginePreset = enginePreset => {
    const cfg = enginePreset.config || {};
    const nextAtmo = {
      fogColor: cfg.fogColor,
      fogDensity: cfg.fogEnabled === false ? 0 : (cfg.fogDensity ?? 0.35),
    };
    const nextPp = {};
    if (typeof cfg.bloom === 'number') {
      nextPp.bloom = { enabled: cfg.bloom > 0, threshold: 0.78, intensity: cfg.bloom, radius: 1.8 };
    }
    if (typeof cfg.vignette === 'number') {
      nextPp.vignette = { enabled: cfg.vignette > 0, intensity: cfg.vignette, softness: 0.65 };
    }
    if (typeof cfg.focalBlur === 'number') {
      nextPp.focalShift = {
        enabled: cfg.focalBlur > 0,
        focusY: cfg.focalY ?? 0.5,
        focusRange: 0.22,
        blurAmount: cfg.focalBlur,
        bokehBoost: 0.45,
        tiltAngle: 0,
      };
    }
    setMap(prev => ({
      ...(prev || {}),
      atmosphere: {
        ...normalizeAtmoObject(prev?.atmosphere),
        preset: enginePreset.id,
        ...(nextAtmo.fogColor ? { fogColor: nextAtmo.fogColor } : {}),
        fogDensity: nextAtmo.fogDensity,
      },
      postProcessing: {
        ...(prev?.postProcessing || {}),
        ...nextPp,
      },
    }));
    setDirty(true);
  };

  const sunDir = Array.isArray(atmo.sunDirection) ? atmo.sunDirection : [0.45, -0.55, 0.7];
  const shadows =
    typeof atmo.shadows === 'boolean'
      ? { enabled: atmo.shadows }
      : atmo.shadows && typeof atmo.shadows === 'object'
        ? atmo.shadows
        : {};
  const shadowsEnabled = shadows.enabled !== false;
  const spriteShadowMode = shadows.spriteShadowMode === 'pixel-vfx' ? 'pixel-vfx' : 'directional';
  const pixelVfx = shadows.pixelVfx || {};

  return (
    <div className="map-atmo-stack">
      {/* Quick Look Presets */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <span>Look Presets</span>
        </div>
        <div className="map-atmo-preset-grid">
          {ATMOSPHERE_LOOK_PRESETS.map(preset => (
            <button
              key={preset.id}
              type="button"
              className="map-atmo-preset-btn"
              onClick={() => applyPreset(preset)}
            >
              <span
                className="map-atmo-preset-btn__swatch"
                style={{ background: preset.swatch }}
                aria-hidden="true"
              />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
        <div className="map-editor__field ps-mt-md">
          <span className="map-editor__label">Engine Atmosphere Presets</span>
          <div className="map-atmo-preset-grid">
            {ENGINE_ATMOSPHERE_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                className="map-atmo-preset-btn"
                onClick={() => applyEnginePreset(preset)}
              >
                <span
                  className="map-atmo-preset-btn__swatch"
                  style={{
                    background: normRgbToHex(preset.config.fogColor, '#334155'),
                  }}
                  aria-hidden="true"
                />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Sun & Hemisphere Lighting */}
      <details className="map-atmo-card" open>
        <summary className="map-atmo-card__head">
          <span>Sun &amp; Hemisphere Lighting</span>
        </summary>
        <div className="map-atmo-card__body">
          <div className="map-atmo-color-row">
            <ColorSwatchField
              label="Sun"
              value={atmo.sunColor}
              fallback="#fff4db"
              onChange={sunColor => patchAtmosphere({ sunColor })}
            />
            <ColorSwatchField
              label="Sky"
              value={atmo.skyAmbient}
              fallback="#b0c2e0"
              onChange={skyAmbient => patchAtmosphere({ skyAmbient })}
            />
            <ColorSwatchField
              label="Ground"
              value={atmo.groundAmbient}
              fallback="#5c5868"
              onChange={groundAmbient => patchAtmosphere({ groundAmbient })}
            />
            <ColorSwatchField
              label="Rim"
              value={atmo.rimLightColor}
              fallback="#fff2d0"
              onChange={rimLightColor => patchAtmosphere({ rimLightColor })}
            />
          </div>

          <SliderField
            label="Sun Intensity"
            value={atmo.sunIntensity ?? 1.15}
            min={0}
            max={3}
            step={0.05}
            onChange={sunIntensity => patchAtmosphere({ sunIntensity })}
          />
          <SliderField
            label="Rim Light Strength"
            value={atmo.rimLightStrength ?? 0.25}
            min={0}
            max={1.5}
            step={0.05}
            onChange={rimLightStrength => patchAtmosphere({ rimLightStrength })}
          />
          <SliderField
            label="Indirect Bounce"
            value={atmo.bounceStrength ?? 0.18}
            min={0}
            max={1.0}
            step={0.02}
            onChange={bounceStrength => patchAtmosphere({ bounceStrength })}
          />
          <SliderField
            label="Surface Wetness"
            value={atmo.wetness ?? 0}
            min={0}
            max={1.0}
            step={0.02}
            onChange={wetness => patchAtmosphere({ wetness })}
          />
          <SliderField
            label="Wind Strength"
            value={atmo.windStrength ?? 0}
            min={0}
            max={1.5}
            step={0.05}
            onChange={windStrength => patchAtmosphere({ windStrength })}
          />

          <div className="map-editor__field">
            <span className="map-editor__label">Sun Direction (X / Y / Z)</span>
            <div className="map-atmo-xyz">
              {['X', 'Y', 'Z'].map((axisLabel, axisIdx) => (
                <label key={axisLabel} className="map-atmo-xyz__item">
                  <span>{axisLabel}</span>
                  <InputNumber
                    step={0.1}
                    value={sunDir[axisIdx] ?? 0}
                    onChange={v => {
                      const next = [...sunDir];
                      next[axisIdx] = Number(v) || 0;
                      patchAtmosphere({ sunDirection: next });
                    }}
                    aria-label={`Sun direction ${axisLabel}`}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </details>

      {/* Shadows & Sprite Shadow Pipeline */}
      <details className="map-atmo-card" open>
        <summary className="map-atmo-card__head">
          <span>Shadows</span>
        </summary>
        <div className="map-atmo-card__body">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={shadowsEnabled}
              onChange={e => patchShadows({ enabled: e.target.checked })}
            />
            <span>Enable Dynamic Shadows</span>
          </label>

          {shadowsEnabled && (
            <>
              <div className="map-editor__field">
                <span className="map-editor__label">Sprite Shadow Style</span>
                <div
                  className="map-atmo-segmented"
                  role="radiogroup"
                  aria-label="Sprite Shadow Style"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={spriteShadowMode === 'directional'}
                    className={`map-atmo-segmented__btn${spriteShadowMode === 'directional' ? ' is-active' : ''}`}
                    onClick={() => patchShadows({ spriteShadowMode: 'directional' })}
                  >
                    Directional Map
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={spriteShadowMode === 'pixel-vfx'}
                    className={`map-atmo-segmented__btn${spriteShadowMode === 'pixel-vfx' ? ' is-active' : ''}`}
                    onClick={() => patchShadows({ spriteShadowMode: 'pixel-vfx' })}
                  >
                    Pixel VFX
                  </button>
                </div>
                <span className="map-atmo-hint">
                  {spriteShadowMode === 'pixel-vfx'
                    ? 'Crisp pixelated ground shadows projected through the PixelVfxBuffer pipeline.'
                    : 'PCF directional shadow maps cast from sprite alpha silhouettes.'}
                </span>
              </div>

              <SliderField
                label="Shadow Strength"
                value={shadows.strength ?? 0.65}
                min={0}
                max={1}
                step={0.02}
                onChange={strength => patchShadows({ strength })}
              />
              <SliderField
                label="Ambient Occlusion"
                value={shadows.ambientOcclusion ?? 0.28}
                min={0}
                max={1}
                step={0.02}
                onChange={ambientOcclusion => patchShadows({ ambientOcclusion })}
              />
              <SliderField
                label="PCF Softness"
                value={shadows.softness ?? 1.0}
                min={0}
                max={4}
                step={0.1}
                onChange={softness => patchShadows({ softness })}
              />

              <div className="map-atmo-cast-row">
                <label className="map-editor__toggle">
                  <input
                    type="checkbox"
                    checked={shadows.castFromTerrain !== false}
                    onChange={e => patchShadows({ castFromTerrain: e.target.checked })}
                  />
                  <span>Terrain</span>
                </label>
                <label className="map-editor__toggle">
                  <input
                    type="checkbox"
                    checked={shadows.castFromObjects !== false}
                    onChange={e => patchShadows({ castFromObjects: e.target.checked })}
                  />
                  <span>3D Objects</span>
                </label>
                <label className="map-editor__toggle">
                  <input
                    type="checkbox"
                    checked={shadows.castFromSprites !== false}
                    onChange={e => patchShadows({ castFromSprites: e.target.checked })}
                  />
                  <span>Sprites</span>
                </label>
              </div>

              {spriteShadowMode === 'pixel-vfx' ? (
                <div className="map-atmo-subgroup">
                  <span className="map-editor__label">Pixel VFX Shadow</span>
                  <SliderField
                    label="Pixel Resolution"
                    value={pixelVfx.resolution ?? 32}
                    min={16}
                    max={64}
                    step={4}
                    suffix=" px"
                    onChange={resolution => patchPixelVfx({ resolution })}
                  />
                  <SliderField
                    label="Sun-Angle Max Stretch"
                    value={pixelVfx.maxStretch ?? 1.65}
                    min={1}
                    max={3}
                    step={0.05}
                    suffix="x"
                    onChange={maxStretch => patchPixelVfx({ maxStretch })}
                  />
                  <label className="map-editor__toggle">
                    <input
                      type="checkbox"
                      checked={pixelVfx.dither !== false}
                      onChange={e => patchPixelVfx({ dither: e.target.checked })}
                    />
                    <span>4×4 Bayer Ordered Dither</span>
                  </label>
                  <label className="map-editor__toggle">
                    <input
                      type="checkbox"
                      checked={pixelVfx.pulse !== false}
                      onChange={e => patchPixelVfx({ pulse: e.target.checked })}
                    />
                    <span>Animated Idle/Walk Pulse</span>
                  </label>
                </div>
              ) : (
                <div className="map-atmo-subgroup">
                  <span className="map-editor__label">Directional Shadow Map</span>
                  <div
                    className="map-atmo-segmented"
                    role="radiogroup"
                    aria-label="Shadow Map Resolution"
                  >
                    {[512, 1024, 2048].map(res => (
                      <button
                        key={res}
                        type="button"
                        role="radio"
                        aria-checked={(shadows.resolution ?? 2048) === res}
                        className={`map-atmo-segmented__btn${(shadows.resolution ?? 2048) === res ? ' is-active' : ''}`}
                        onClick={() => patchShadows({ resolution: res })}
                      >
                        {res}
                      </button>
                    ))}
                  </div>
                  <SliderField
                    label="Depth Bias"
                    value={shadows.bias ?? 0.0015}
                    min={0}
                    max={0.01}
                    step={0.0005}
                    onChange={bias => patchShadows({ bias })}
                  />
                  <SliderField
                    label="Normal Bias"
                    value={shadows.normalBias ?? 0.035}
                    min={0}
                    max={0.1}
                    step={0.005}
                    onChange={normalBias => patchShadows({ normalBias })}
                  />
                  <SliderField
                    label="Billboard Depth Offset"
                    value={shadows.billboardOffset ?? 0.45}
                    min={0}
                    max={1.0}
                    step={0.05}
                    onChange={billboardOffset => patchShadows({ billboardOffset })}
                  />
                  <SliderField
                    label="Shadow Frustum Half-Size"
                    value={shadows.frustumHalfSize ?? 24}
                    min={8}
                    max={64}
                    step={2}
                    onChange={frustumHalfSize => patchShadows({ frustumHalfSize })}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </details>

      {/* Atmospheric Fog */}
      <details className="map-atmo-card" open>
        <summary className="map-atmo-card__head">
          <span>Atmospheric Fog</span>
        </summary>
        <div className="map-atmo-card__body">
          <div className="map-atmo-color-row">
            <ColorSwatchField
              label="Fog Color"
              value={atmo.fogColor}
              fallback="#1e2838"
              onChange={fogColor => patchAtmosphere({ fogColor })}
            />
          </div>
          <SliderField
            label="Fog Density"
            value={atmo.fogDensity ?? 0.35}
            min={0}
            max={1}
            step={0.02}
            onChange={fogDensity => patchAtmosphere({ fogDensity })}
          />
          <SliderField
            label="Height Falloff"
            value={atmo.fogHeightFalloff ?? 0.25}
            min={0}
            max={2}
            step={0.05}
            onChange={fogHeightFalloff => patchAtmosphere({ fogHeightFalloff })}
          />
          <SliderField
            label="Fog Near Distance"
            value={atmo.fogNear ?? 18}
            min={0}
            max={100}
            step={1}
            onChange={fogNear => patchAtmosphere({ fogNear })}
          />
          <SliderField
            label="Fog Far Distance"
            value={atmo.fogFar ?? 75}
            min={5}
            max={200}
            step={1}
            onChange={fogFar => patchAtmosphere({ fogFar })}
          />
        </div>
      </details>

      <AtmospherePostFxSection pp={pp} patchPostEffect={patchPostEffect} />

      {/* Chunk Streaming & Biome Layers (core-js ZoneRenderer) */}
      <details className="map-atmo-card">
        <summary className="map-atmo-card__head">
          <span>Chunk Streaming &amp; Biome Layers</span>
        </summary>
        <div className="map-atmo-card__body">
          <SliderField
            label="Chunk Stream Radius"
            value={map?.chunkStreamRadius ?? 0}
            min={0}
            max={64}
            step={2}
            suffix=" tiles"
            onChange={chunkStreamRadius => {
              setMap(prev => ({
                ...(prev || {}),
                chunkStreamRadius: chunkStreamRadius > 0 ? chunkStreamRadius : undefined,
              }));
              setDirty(true);
            }}
          />
          <span className="map-atmo-hint">
            0 = render full zone. Set &gt; 0 to enable radial chunk culling for large zones &amp;
            ARM handheld budgets.
          </span>
          <div className="map-editor__section-title">
            <span>Biome / State Layers ({(map?.biomeLayers || []).length})</span>
            <button
              type="button"
              className="map-atmo-preset-btn"
              onClick={() => {
                const list = Array.isArray(map?.biomeLayers) ? [...map.biomeLayers] : [];
                list.push({ id: `layer_${list.length + 1}`, visible: true });
                setMap(prev => ({ ...(prev || {}), biomeLayers: list }));
                setDirty(true);
              }}
            >
              + Add Layer
            </button>
          </div>
          {(map?.biomeLayers || []).map((layer, idx) => (
            <div key={layer.id || idx} className="map-editor__row map-editor__row--between">
              <label className="map-editor__toggle">
                <input
                  type="checkbox"
                  checked={layer.visible !== false}
                  onChange={e => {
                    const list = [...(map?.biomeLayers || [])];
                    list[idx] = { ...layer, visible: e.target.checked };
                    setMap(prev => ({ ...(prev || {}), biomeLayers: list }));
                    setDirty(true);
                  }}
                />
                <span>{layer.id}</span>
              </label>
              <button
                type="button"
                className="map-editor__icon-btn map-editor__icon-btn--danger"
                aria-label={`Remove biome layer ${layer.id}`}
                onClick={() => {
                  const list = (map?.biomeLayers || []).filter((_, i) => i !== idx);
                  setMap(prev => ({ ...(prev || {}), biomeLayers: list }));
                  setDirty(true);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </details>

      {/* Spatial Audio & Reverb Zones (core-js AudioSystem) */}
      <details className="map-atmo-card">
        <summary className="map-atmo-card__head">
          <span>Spatial Audio &amp; Reverb Zones</span>
        </summary>
        <div className="map-atmo-card__body">
          <label className="map-editor__field">
            <span className="map-editor__label">Default Zone Reverb Preset</span>
            <select
              className="ps-input"
              value={map?.reverbPreset || 'none'}
              onChange={e => {
                const preset = e.target.value;
                setMap(prev => ({
                  ...(prev || {}),
                  reverbPreset: preset === 'none' ? undefined : preset,
                }));
                setDirty(true);
              }}
            >
              {['none', 'outdoor', 'room', 'hall', 'cavern', 'cathedral'].map(p => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <div className="map-editor__section-title">
            <span>Reverb Zones ({(map?.reverbZones || []).length})</span>
            <button
              type="button"
              className="map-atmo-preset-btn"
              onClick={() => {
                const list = Array.isArray(map?.reverbZones) ? [...map.reverbZones] : [];
                list.push({
                  id: `reverb_${list.length + 1}`,
                  preset: 'hall',
                  x: selectedCell?.x ?? 8,
                  y: selectedCell?.y ?? 8,
                  radius: 6,
                });
                setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                setDirty(true);
              }}
            >
              {selectedCell
                ? `+ Place at (${selectedCell.x},${selectedCell.y})`
                : '+ Add Reverb Zone'}
            </button>
          </div>
          {(map?.reverbZones || []).map((rz, idx) => (
            <div key={rz.id || idx} className="map-tiles-panel__card">
              <div className="map-editor__row map-editor__row--between">
                <strong style={{ fontSize: 11 }}>{rz.id || `Zone ${idx + 1}`}</strong>
                <button
                  type="button"
                  className="map-editor__icon-btn map-editor__icon-btn--danger"
                  aria-label={`Remove reverb zone ${rz.id || idx + 1}`}
                  onClick={() => {
                    const list = (map?.reverbZones || []).filter((_, i) => i !== idx);
                    setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                    setDirty(true);
                  }}
                >
                  ×
                </button>
              </div>
              <select
                className="ps-input"
                aria-label="Reverb zone preset"
                value={rz.preset || 'hall'}
                onChange={e => {
                  const list = [...(map?.reverbZones || [])];
                  list[idx] = { ...rz, preset: e.target.value };
                  setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                  setDirty(true);
                }}
              >
                {['outdoor', 'room', 'hall', 'cavern', 'cathedral'].map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <div className="map-atmo-xyz">
                {[
                  ['X', 'x'],
                  ['Y', 'y'],
                  ['Radius', 'radius'],
                ].map(([lbl, key]) => (
                  <label key={key} className="map-atmo-xyz__item">
                    <span>{lbl}</span>
                    <InputNumber
                      step={1}
                      min={key === 'radius' ? 1 : 0}
                      value={rz[key] ?? (key === 'radius' ? 6 : 0)}
                      onChange={v => {
                        const list = [...(map?.reverbZones || [])];
                        list[idx] = { ...rz, [key]: Number(v) || 0 };
                        setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                        setDirty(true);
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

AtmosphereAndLensPanel.propTypes = {
  map: PropTypes.object,
  setMap: PropTypes.func.isRequired,
  setDirty: PropTypes.func.isRequired,
  selectedCell: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
};

export default AtmosphereAndLensPanel;
