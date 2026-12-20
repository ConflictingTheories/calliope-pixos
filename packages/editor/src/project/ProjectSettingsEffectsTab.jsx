/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Button, Field } from '@pixospritz/ui';

/**
 * Shadows & Post-Processing tab for ProjectSettings.
 * @param {{
 *   shadows: Record<string, any>,
 *   shadowsEnabled: boolean,
 *   spriteShadowMode: string,
 *   pixelVfx: Record<string, any>,
 *   pp: Record<string, any>,
 *   onShadowsChange: Function,
 *   onPixelVfxShadowChange: Function,
 *   onPostFxChange: Function,
 * }} props - Component props.
 * @returns {JSX.Element}
 */
export default function ProjectSettingsEffectsTab({
  shadows,
  shadowsEnabled,
  spriteShadowMode,
  pixelVfx,
  pp,
  onShadowsChange,
  onPixelVfxShadowChange,
  onPostFxChange,
}) {
  return (
    <div className="project-settings__stack">
      <div className="project-settings__surface-card">
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={shadowsEnabled}
            onChange={e => onShadowsChange({ enabled: e.target.checked })}
          />
          Default Dynamic Shadows (Project-Wide Fallback)
        </label>
        {shadowsEnabled && (
          <>
            <div className="project-settings__style-row">
              <span className="ps-muted-sm">Sprite Shadow Style:</span>
              <Button
                variant={spriteShadowMode === 'directional' ? 'primary' : 'secondary'}
                size="small"
                onClick={() => onShadowsChange({ spriteShadowMode: 'directional' })}
              >
                Directional Shadow Map
              </Button>
              <Button
                variant={spriteShadowMode === 'pixel-vfx' ? 'primary' : 'secondary'}
                size="small"
                onClick={() => onShadowsChange({ spriteShadowMode: 'pixel-vfx' })}
              >
                Pixel VFX Shadow
              </Button>
            </div>
            <div className="ps-grid-3-md">
              <label className="ps-text-sm">
                Strength ({(shadows.strength ?? 0.65).toFixed(2)})
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={shadows.strength ?? 0.65}
                  onChange={e => onShadowsChange({ strength: parseFloat(e.target.value) })}
                />
              </label>
              <label className="ps-text-sm">
                Ambient Occlusion ({(shadows.ambientOcclusion ?? 0.28).toFixed(2)})
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={shadows.ambientOcclusion ?? 0.28}
                  onChange={e => onShadowsChange({ ambientOcclusion: parseFloat(e.target.value) })}
                />
              </label>
              <label className="ps-text-sm">
                Softness ({(shadows.softness ?? 1.0).toFixed(1)})
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.1}
                  value={shadows.softness ?? 1.0}
                  onChange={e => onShadowsChange({ softness: parseFloat(e.target.value) })}
                />
              </label>
            </div>
            {spriteShadowMode === 'directional' && (
              <div className="ps-grid-3-md">
                <label className="ps-text-sm">
                  Map Resolution
                  <select
                    className="ps-input"
                    aria-label="Shadow Map Resolution"
                    value={shadows.resolution ?? 2048}
                    onChange={e => onShadowsChange({ resolution: Number(e.target.value) || 2048 })}
                  >
                    <option value={512}>512</option>
                    <option value={1024}>1024</option>
                    <option value={2048}>2048</option>
                  </select>
                </label>
                <label className="ps-text-sm">
                  Normal Bias ({(shadows.normalBias ?? 0.035).toFixed(3)})
                  <input
                    type="range"
                    min={0}
                    max={0.1}
                    step={0.005}
                    value={shadows.normalBias ?? 0.035}
                    onChange={e => onShadowsChange({ normalBias: parseFloat(e.target.value) })}
                  />
                </label>
                <label className="ps-text-sm">
                  Billboard Offset ({(shadows.billboardOffset ?? 0.45).toFixed(2)})
                  <input
                    type="range"
                    min={0}
                    max={1.0}
                    step={0.05}
                    value={shadows.billboardOffset ?? 0.45}
                    onChange={e => onShadowsChange({ billboardOffset: parseFloat(e.target.value) })}
                  />
                </label>
              </div>
            )}
            {spriteShadowMode === 'pixel-vfx' && (
              <div className="project-settings__stack--sm">
                <div className="ps-grid-2-md">
                  <label className="ps-text-sm">
                    Pixel Resolution ({pixelVfx.resolution ?? 32}px)
                    <input
                      type="range"
                      min={16}
                      max={64}
                      step={4}
                      value={pixelVfx.resolution ?? 32}
                      onChange={e => onPixelVfxShadowChange({ resolution: Number(e.target.value) })}
                    />
                  </label>
                  <label className="ps-text-sm">
                    Max Stretch ({(pixelVfx.maxStretch ?? 1.65).toFixed(2)}x)
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={pixelVfx.maxStretch ?? 1.65}
                      onChange={e =>
                        onPixelVfxShadowChange({ maxStretch: parseFloat(e.target.value) })
                      }
                    />
                  </label>
                </div>
                <div className="project-settings__check-row--compact">
                  <label className="ps-row-sm">
                    <input
                      type="checkbox"
                      checked={pixelVfx.dither !== false}
                      onChange={e => onPixelVfxShadowChange({ dither: e.target.checked })}
                    />
                    4×4 Bayer Ordered Dither
                  </label>
                  <label className="ps-row-sm">
                    <input
                      type="checkbox"
                      checked={pixelVfx.pulse !== false}
                      onChange={e => onPixelVfxShadowChange({ pulse: e.target.checked })}
                    />
                    Animated Idle/Walk Pulse
                  </label>
                </div>
              </div>
            )}
            <div className="project-settings__check-row--compact">
              <label className="ps-row-sm">
                <input
                  type="checkbox"
                  checked={shadows.castFromTerrain !== false}
                  onChange={e => onShadowsChange({ castFromTerrain: e.target.checked })}
                />
                Terrain
              </label>
              <label className="ps-row-sm">
                <input
                  type="checkbox"
                  checked={shadows.castFromObjects !== false}
                  onChange={e => onShadowsChange({ castFromObjects: e.target.checked })}
                />
                3D Objects
              </label>
              <label className="ps-row-sm">
                <input
                  type="checkbox"
                  checked={shadows.castFromSprites !== false}
                  onChange={e => onShadowsChange({ castFromSprites: e.target.checked })}
                />
                Sprites
              </label>
            </div>
          </>
        )}
      </div>

      <Field>
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={Boolean(pp.bloom?.enabled)}
            onChange={e => onPostFxChange('bloom', 'enabled', e.target.checked)}
          />
          2.5HD Bloom
        </label>
        {pp.bloom?.enabled && (
          <div className="project-settings__grid-2">
            <label className="ps-text-sm">
              Threshold ({(pp.bloom?.threshold ?? 0.78).toFixed(2)})
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.02}
                value={pp.bloom?.threshold ?? 0.78}
                onChange={e => onPostFxChange('bloom', 'threshold', parseFloat(e.target.value))}
              />
            </label>
            <label className="ps-text-sm">
              Intensity ({(pp.bloom?.intensity ?? 0.55).toFixed(2)})
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={pp.bloom?.intensity ?? 0.55}
                onChange={e => onPostFxChange('bloom', 'intensity', parseFloat(e.target.value))}
              />
            </label>
          </div>
        )}
      </Field>

      <Field>
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={Boolean(pp.vignette?.enabled)}
            onChange={e => onPostFxChange('vignette', 'enabled', e.target.checked)}
          />
          Cinematic Vignette
        </label>
        {pp.vignette?.enabled && (
          <div className="project-settings__grid-2">
            <label className="ps-text-sm">
              Intensity ({(pp.vignette?.intensity ?? 0.35).toFixed(2)})
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={pp.vignette?.intensity ?? 0.35}
                onChange={e => onPostFxChange('vignette', 'intensity', parseFloat(e.target.value))}
              />
            </label>
            <label className="ps-text-sm">
              Radius ({(pp.vignette?.radius ?? 0.65).toFixed(2)})
              <input
                type="range"
                min={0.2}
                max={1.2}
                step={0.05}
                value={pp.vignette?.radius ?? 0.65}
                onChange={e => onPostFxChange('vignette', 'radius', parseFloat(e.target.value))}
              />
            </label>
          </div>
        )}
      </Field>

      <Field>
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={Boolean(pp.chromaticAberration?.enabled)}
            onChange={e => onPostFxChange('chromaticAberration', 'enabled', e.target.checked)}
          />
          Chromatic Aberration
        </label>
        {pp.chromaticAberration?.enabled && (
          <label className="project-settings__range-block">
            Intensity ({(pp.chromaticAberration?.intensity ?? 0.004).toFixed(4)})
            <input
              type="range"
              min={0}
              max={0.02}
              step={0.001}
              value={pp.chromaticAberration?.intensity ?? 0.004}
              onChange={e =>
                onPostFxChange('chromaticAberration', 'intensity', parseFloat(e.target.value))
              }
            />
          </label>
        )}
      </Field>

      <Field>
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={Boolean(pp.focalShift?.enabled)}
            onChange={e => onPostFxChange('focalShift', 'enabled', e.target.checked)}
          />
          Tilt-Shift / Focal Depth of Field
        </label>
        {pp.focalShift?.enabled && (
          <div className="project-settings__grid-2">
            <label className="ps-text-sm">
              Focus Y ({(pp.focalShift?.focusY ?? 0.5).toFixed(2)})
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={pp.focalShift?.focusY ?? 0.5}
                onChange={e => onPostFxChange('focalShift', 'focusY', parseFloat(e.target.value))}
              />
            </label>
            <label className="ps-text-sm">
              Focus Range ({(pp.focalShift?.focusRange ?? 0.25).toFixed(2)})
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.02}
                value={pp.focalShift?.focusRange ?? 0.25}
                onChange={e =>
                  onPostFxChange('focalShift', 'focusRange', parseFloat(e.target.value))
                }
              />
            </label>
            <label className="ps-text-sm">
              Blur Amount ({(pp.focalShift?.blurAmount ?? 0.45).toFixed(2)})
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={pp.focalShift?.blurAmount ?? 0.45}
                onChange={e =>
                  onPostFxChange('focalShift', 'blurAmount', parseFloat(e.target.value))
                }
              />
            </label>
            <label className="ps-text-sm">
              Bokeh Boost ({(pp.focalShift?.bokehBoost ?? 0.35).toFixed(2)})
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={pp.focalShift?.bokehBoost ?? 0.35}
                onChange={e =>
                  onPostFxChange('focalShift', 'bokehBoost', parseFloat(e.target.value))
                }
              />
            </label>
          </div>
        )}
      </Field>

      <Field>
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={Boolean(pp.colorGrade?.enabled)}
            onChange={e => onPostFxChange('colorGrade', 'enabled', e.target.checked)}
          />
          Color Grading
        </label>
        {pp.colorGrade?.enabled && (
          <div className="project-settings__grid-3">
            <label className="ps-text-sm">
              Exposure ({(pp.colorGrade?.exposure ?? 1.0).toFixed(2)})
              <input
                type="range"
                min={0.2}
                max={2.5}
                step={0.05}
                value={pp.colorGrade?.exposure ?? 1.0}
                onChange={e => onPostFxChange('colorGrade', 'exposure', parseFloat(e.target.value))}
              />
            </label>
            <label className="ps-text-sm">
              Contrast ({(pp.colorGrade?.contrast ?? 1.0).toFixed(2)})
              <input
                type="range"
                min={0.2}
                max={2.0}
                step={0.05}
                value={pp.colorGrade?.contrast ?? 1.0}
                onChange={e => onPostFxChange('colorGrade', 'contrast', parseFloat(e.target.value))}
              />
            </label>
            <label className="ps-text-sm">
              Saturation ({(pp.colorGrade?.saturation ?? 1.0).toFixed(2)})
              <input
                type="range"
                min={0}
                max={2.0}
                step={0.05}
                value={pp.colorGrade?.saturation ?? 1.0}
                onChange={e =>
                  onPostFxChange('colorGrade', 'saturation', parseFloat(e.target.value))
                }
              />
            </label>
          </div>
        )}
      </Field>

      <Field>
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={Boolean(pp.filmGrain?.enabled)}
            onChange={e => onPostFxChange('filmGrain', 'enabled', e.target.checked)}
          />
          Film Grain
        </label>
        {pp.filmGrain?.enabled && (
          <label className="project-settings__range-block">
            Intensity ({(pp.filmGrain?.intensity ?? 0.08).toFixed(2)})
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.01}
              value={pp.filmGrain?.intensity ?? 0.08}
              onChange={e => onPostFxChange('filmGrain', 'intensity', parseFloat(e.target.value))}
            />
          </label>
        )}
      </Field>

      <Field>
        <label className="ps-row-title">
          <input
            type="checkbox"
            checked={Boolean(pp.crt?.enabled)}
            onChange={e => onPostFxChange('crt', 'enabled', e.target.checked)}
          />
          Retro CRT Scanlines
        </label>
      </Field>
    </div>
  );
}
