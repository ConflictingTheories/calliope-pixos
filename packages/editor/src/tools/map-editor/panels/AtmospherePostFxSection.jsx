/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Atmosphere Post-Processing & Lens FX
 * ---------------------------------------------------------------
 * SSAO, Bloom, 2.5HD Tilt-Shift DoF, Color Grading, and Retro FX.
 */

import { memo } from 'react';
import PropTypes from 'prop-types';
import { SliderField, ColorSwatchField } from './AtmosphereFieldControls.jsx';

function AtmospherePostFxSectionImpl({ pp, patchPostEffect }) {
  const bloom = pp.bloom || {};
  const ssao = pp.ssao || {};
  const focal = pp.focalShift || {};
  const grade = pp.colorGrade || {};
  const vignette = pp.vignette || {};
  const chromatic = pp.chromaticAberration || {};
  const grain = pp.filmGrain || {};
  const crt = pp.crt || {};
  const scanlines = pp.scanlines || {};
  const pixelate = pp.pixelate || {};
  const posterize = pp.posterize || {};
  const grayscale = pp.grayscale || {};
  const sepia = pp.sepia || {};
  const thermal = pp.thermal || {};
  const radialBlur = pp.radialBlur || {};

  const focusY = Math.max(0, Math.min(1, focal.focusY ?? 0.5));
  const focusRange = Math.max(0.02, Math.min(0.8, focal.focusRange ?? 0.22));
  const bandTopPct = Math.max(0, (focusY - focusRange * 0.5) * 100);
  const bandHeightPct = Math.min(100 - bandTopPct, focusRange * 100);

  return (
    <>
      {/* SSAO (Screen-Space Ambient Occlusion) */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(ssao.enabled)}
              onChange={e =>
                patchPostEffect(
                  'ssao',
                  { enabled: e.target.checked },
                  { intensity: 0.45, radius: 2.8, bias: 0.08, maxDistance: 4.5 }
                )
              }
            />
            <span>SSAO (Ambient Occlusion)</span>
          </label>
        </div>
        {ssao.enabled && (
          <div className="map-atmo-card__body">
            <SliderField
              label="AO Intensity"
              value={ssao.intensity ?? 0.45}
              min={0}
              max={1}
              step={0.05}
              onChange={intensity => patchPostEffect('ssao', { intensity })}
            />
            <SliderField
              label="Sample Radius"
              value={ssao.radius ?? 2.8}
              min={1}
              max={6}
              step={0.2}
              suffix=" px"
              onChange={radius => patchPostEffect('ssao', { radius })}
            />
          </div>
        )}
      </section>

      {/* Bloom */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(bloom.enabled)}
              onChange={e =>
                patchPostEffect(
                  'bloom',
                  { enabled: e.target.checked },
                  { threshold: 0.78, intensity: 0.45, radius: 1.8 }
                )
              }
            />
            <span>Bloom (Glow)</span>
          </label>
        </div>
        {bloom.enabled && (
          <div className="map-atmo-card__body">
            <SliderField
              label="Threshold"
              value={bloom.threshold ?? 0.78}
              min={0}
              max={1.5}
              step={0.02}
              onChange={threshold => patchPostEffect('bloom', { threshold })}
            />
            <SliderField
              label="Intensity"
              value={bloom.intensity ?? 0.45}
              min={0}
              max={2}
              step={0.05}
              onChange={intensity => patchPostEffect('bloom', { intensity })}
            />
            <SliderField
              label="Spread Radius"
              value={bloom.radius ?? 1.8}
              min={0.5}
              max={5}
              step={0.1}
              onChange={radius => patchPostEffect('bloom', { radius })}
            />
          </div>
        )}
      </section>

      {/* 2.5HD Lens Focal Shift (Tilt-Shift DoF) */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(focal.enabled)}
              onChange={e =>
                patchPostEffect(
                  'focalShift',
                  { enabled: e.target.checked },
                  { focusY: 0.5, focusRange: 0.22, blurAmount: 1.5, bokehBoost: 0.45, tiltAngle: 0 }
                )
              }
            />
            <span>Lens Focus (2.5HD DoF)</span>
          </label>
        </div>
        {focal.enabled && (
          <div className="map-atmo-card__body">
            <div className="map-dof-preview" aria-hidden="true">
              <div
                className="map-dof-preview__sharp"
                style={{ top: `${bandTopPct}%`, height: `${bandHeightPct}%` }}
              >
                <span>In Focus</span>
              </div>
            </div>
            <SliderField
              label="Focal Plane Y"
              value={focal.focusY ?? 0.5}
              min={0}
              max={1}
              step={0.02}
              onChange={v => patchPostEffect('focalShift', { focusY: v })}
            />
            <SliderField
              label="Sharp Band Width"
              value={focal.focusRange ?? 0.22}
              min={0.04}
              max={0.8}
              step={0.02}
              onChange={v => patchPostEffect('focalShift', { focusRange: v })}
            />
            <SliderField
              label="Out-of-Focus Blur"
              value={focal.blurAmount ?? 1.5}
              min={0}
              max={4}
              step={0.1}
              onChange={v => patchPostEffect('focalShift', { blurAmount: v })}
            />
            <SliderField
              label="Bokeh Highlight Boost"
              value={focal.bokehBoost ?? 0.45}
              min={0}
              max={2}
              step={0.05}
              onChange={v => patchPostEffect('focalShift', { bokehBoost: v })}
            />
            <SliderField
              label="Lens Tilt Angle"
              value={focal.tiltAngle ?? 0}
              min={-0.78}
              max={0.78}
              step={0.02}
              suffix=" rad"
              onChange={v => patchPostEffect('focalShift', { tiltAngle: v })}
            />
          </div>
        )}
      </section>

      {/* Color Grading */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(grade.enabled)}
              onChange={e =>
                patchPostEffect(
                  'colorGrade',
                  { enabled: e.target.checked },
                  { exposure: 1.0, contrast: 1.0, saturation: 1.0, tint: [1, 1, 1] }
                )
              }
            />
            <span>Color Grading</span>
          </label>
        </div>
        {grade.enabled && (
          <div className="map-atmo-card__body">
            <div className="map-atmo-color-row">
              <ColorSwatchField
                label="Tint"
                value={grade.tint}
                fallback="#ffffff"
                onChange={tint => patchPostEffect('colorGrade', { tint })}
              />
            </div>
            <SliderField
              label="Exposure"
              value={grade.exposure ?? 1.0}
              min={0.2}
              max={2.5}
              step={0.05}
              onChange={exposure => patchPostEffect('colorGrade', { exposure })}
            />
            <SliderField
              label="Contrast"
              value={grade.contrast ?? 1.0}
              min={0.5}
              max={2.0}
              step={0.05}
              onChange={contrast => patchPostEffect('colorGrade', { contrast })}
            />
            <SliderField
              label="Saturation"
              value={grade.saturation ?? 1.0}
              min={0}
              max={2.5}
              step={0.05}
              onChange={saturation => patchPostEffect('colorGrade', { saturation })}
            />
          </div>
        )}
      </section>

      {/* Secondary & Retro Lens FX */}
      <details className="map-atmo-card">
        <summary className="map-atmo-card__head">
          <span>Vignette, Grain &amp; Retro FX</span>
        </summary>
        <div className="map-atmo-card__body">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(vignette.enabled)}
              onChange={e =>
                patchPostEffect(
                  'vignette',
                  { enabled: e.target.checked },
                  { intensity: 0.28, softness: 0.65 }
                )
              }
            />
            Vignette
          </label>
          {vignette.enabled && (
            <SliderField
              label="Vignette Strength"
              value={vignette.intensity ?? 0.28}
              min={0}
              max={1}
              step={0.02}
              onChange={intensity => patchPostEffect('vignette', { intensity })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(chromatic.enabled)}
              onChange={e =>
                patchPostEffect(
                  'chromaticAberration',
                  { enabled: e.target.checked },
                  { amount: 0.004 }
                )
              }
            />
            Chromatic Aberration
          </label>
          {chromatic.enabled && (
            <SliderField
              label="Aberration Shift"
              value={chromatic.amount ?? 0.004}
              min={0}
              max={0.02}
              step={0.001}
              onChange={amount => patchPostEffect('chromaticAberration', { amount })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(grain.enabled)}
              onChange={e =>
                patchPostEffect('filmGrain', { enabled: e.target.checked }, { intensity: 0.22 })
              }
            />
            Film Grain
          </label>
          {grain.enabled && (
            <SliderField
              label="Grain Intensity"
              value={grain.intensity ?? 0.22}
              min={0}
              max={1}
              step={0.02}
              onChange={intensity => patchPostEffect('filmGrain', { intensity })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(crt.enabled)}
              onChange={e =>
                patchPostEffect(
                  'crt',
                  { enabled: e.target.checked },
                  { curvature: 0.12, scanlines: 0.42, vignette: 0.28 }
                )
              }
            />
            CRT Scanlines
          </label>
          {crt.enabled && (
            <>
              <SliderField
                label="Scanline Intensity"
                value={crt.scanlines ?? 0.42}
                min={0}
                max={1}
                step={0.02}
                onChange={v => patchPostEffect('crt', { scanlines: v })}
              />
              <SliderField
                label="Screen Curvature"
                value={crt.curvature ?? 0.12}
                min={0}
                max={0.4}
                step={0.02}
                onChange={curvature => patchPostEffect('crt', { curvature })}
              />
            </>
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(scanlines.enabled)}
              onChange={e =>
                patchPostEffect(
                  'scanlines',
                  { enabled: e.target.checked },
                  { intensity: 0.35, count: 240 }
                )
              }
            />
            Scanlines
          </label>
          {scanlines.enabled && (
            <SliderField
              label="Scanlines Opacity"
              value={scanlines.intensity ?? 0.35}
              min={0}
              max={1}
              step={0.02}
              onChange={intensity => patchPostEffect('scanlines', { intensity })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(pixelate.enabled)}
              onChange={e =>
                patchPostEffect('pixelate', { enabled: e.target.checked }, { pixelSize: 4 })
              }
            />
            Pixelate (Mosaic)
          </label>
          {pixelate.enabled && (
            <SliderField
              label="Pixel Block Size"
              value={pixelate.pixelSize ?? 4}
              min={1}
              max={16}
              step={1}
              suffix=" px"
              onChange={pixelSize => patchPostEffect('pixelate', { pixelSize })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(posterize.enabled)}
              onChange={e =>
                patchPostEffect('posterize', { enabled: e.target.checked }, { levels: 8 })
              }
            />
            Posterize
          </label>
          {posterize.enabled && (
            <SliderField
              label="Color Levels"
              value={posterize.levels ?? 8}
              min={2}
              max={32}
              step={1}
              onChange={levels => patchPostEffect('posterize', { levels })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(grayscale.enabled)}
              onChange={e =>
                patchPostEffect('grayscale', { enabled: e.target.checked }, { amount: 1 })
              }
            />
            Grayscale
          </label>
          {grayscale.enabled && (
            <SliderField
              label="Grayscale Amount"
              value={grayscale.amount ?? 1}
              min={0}
              max={1}
              step={0.05}
              onChange={amount => patchPostEffect('grayscale', { amount })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(sepia.enabled)}
              onChange={e =>
                patchPostEffect('sepia', { enabled: e.target.checked }, { amount: 0.85 })
              }
            />
            Sepia
          </label>
          {sepia.enabled && (
            <SliderField
              label="Sepia Amount"
              value={sepia.amount ?? 0.85}
              min={0}
              max={1}
              step={0.05}
              onChange={amount => patchPostEffect('sepia', { amount })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(thermal.enabled)}
              onChange={e =>
                patchPostEffect('thermal', { enabled: e.target.checked }, { intensity: 1 })
              }
            />
            Thermal Vision
          </label>

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(radialBlur.enabled)}
              onChange={e =>
                patchPostEffect('radialBlur', { enabled: e.target.checked }, { strength: 0.15 })
              }
            />
            Radial Blur
          </label>
          {radialBlur.enabled && (
            <SliderField
              label="Radial Blur Strength"
              value={radialBlur.strength ?? 0.15}
              min={0}
              max={0.6}
              step={0.02}
              onChange={strength => patchPostEffect('radialBlur', { strength })}
            />
          )}
        </div>
      </details>

    </>
  );
}

AtmospherePostFxSectionImpl.propTypes = {
  pp: PropTypes.object.isRequired,
  patchPostEffect: PropTypes.func.isRequired,
};

export const AtmospherePostFxSection = memo(AtmospherePostFxSectionImpl);
AtmospherePostFxSection.displayName = 'AtmospherePostFxSection';

export default AtmospherePostFxSection;
