/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { Badge, Button, Field, Input, Modal } from '@pixospritz/ui';
import { BYOC_POLICIES, RIG_PROFILES, resolveByocPolicy } from 'pixospritz-specs';
import ProjectSettingsPublishingTab from './ProjectSettingsPublishingTab.jsx';

const BYOC_PRESET_INFO = [
  {
    id: BYOC_POLICIES.BASE_ONLY,
    label: 'Level-1 Base',
    desc: 'Visuals & shareable wardrobe only. Resets visitors to Level 1 and blocks outside items/skills.',
  },
  {
    id: BYOC_POLICIES.UNIVERSE,
    label: 'Shared Universe',
    desc: 'Allows items, skills, wardrobe, and progression earned within this universe or allowed universes.',
  },
  {
    id: BYOC_POLICIES.UNRESTRICTED,
    label: 'Unrestricted Sandbox',
    desc: 'Players can bring their entire accumulated arsenal, skills, outfits, and stats from any game.',
  },
  {
    id: BYOC_POLICIES.CUSTOM,
    label: 'Custom Rules',
    desc: 'Fine-tune every cross-world carryover rule, level cap, stat cap, and tag filter manually.',
  },
];

/**
 * Project Settings: form-based editor for manifest.json
 * Validates on input, shows errors clearly.
 */

const FIELD_DEFS = [
  {
    key: 'title',
    label: 'Game Title',
    type: 'text',
    required: true,
    validate: v => (v && v.trim().length > 0 ? null : 'Title is required'),
  },
  {
    key: 'version',
    label: 'Version',
    type: 'text',
    required: true,
    placeholder: '1.0.0',
    validate: v => (/^\d+\.\d+\.\d+$/.test(v || '') ? null : 'Use format like 1.0.0'),
  },
  {
    key: 'author',
    label: 'Author / Studio',
    type: 'text',
    placeholder: 'Studio or creator name',
    validate: () => null,
  },
  {
    key: 'license',
    label: 'License',
    type: 'text',
    placeholder: 'e.g. Proprietary, MIT, CC-BY-NC-SA-4.0',
    validate: () => null,
  },
  {
    key: 'website',
    label: 'Website / Store URL',
    type: 'text',
    placeholder: 'https://...',
    validate: () => null,
  },
  {
    key: 'description',
    label: 'Description',
    type: 'textarea',
    validate: () => null,
  },
  {
    key: 'genre',
    label: 'Genre',
    type: 'text',
    placeholder: 'e.g. RPG, Tactics, Adventure',
    validate: () => null,
  },
  {
    key: 'tags',
    label: 'Tags',
    type: 'list',
    hint: 'Searchable tags for cartridge discovery',
    validate: () => null,
  },
  {
    key: 'initialZones',
    label: 'Starting Maps',
    type: 'list',
    hint: 'Maps the player starts in',
    validate: v => (v && v.length > 0 ? null : 'Need at least one starting map'),
  },
  {
    key: 'modes',
    label: 'Game Modes',
    type: 'list',
    hint: 'e.g. explore, battle, tactics',
    validate: v => (v && v.length > 0 ? null : 'Need at least one mode'),
  },
];

/**
 * Renders the ProjectSettings component.
 * @param {{ manifest: Record<string, any>, initialSection?: string, onSave: Function, onClose: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function ProjectSettings({
  manifest,
  initialSection = 'general',
  onSave,
  onClose,
  onOpenHudStudio,
  onOpenAvatarViewer,
}) {
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [section, setSection] = useState(initialSection || 'general');

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setValues({ ...(manifest || {}) });
  }, [manifest]);

  const validateField = (key, value) => {
    const def = FIELD_DEFS.find(f => f.key === key);
    if (!def || !def.validate) return null;
    return def.validate(value);
  };

  const validateAll = vals => {
    const errs = {};
    for (const def of FIELD_DEFS) {
      const err = validateField(def.key, vals[def.key]);
      if (err) errs[def.key] = err;
    }
    return errs;
  };

  const handleChange = (key, value) => {
    const newValues = { ...values, [key]: value };
    setValues(newValues);
    setTouched({ ...touched, [key]: true });
    if (touched[key]) {
      setErrors({ ...errors, [key]: validateField(key, value) });
    }
  };

  const handleNestedChange = (group, key, value) => {
    setValues(prev => ({
      ...prev,
      [group]: { ...(prev[group] || {}), [key]: value },
    }));
  };

  const handlePostFxChange = (fxName, field, value) => {
    setValues(prev => ({
      ...prev,
      postProcessing: {
        ...(prev.postProcessing || {}),
        [fxName]: {
          ...(prev.postProcessing?.[fxName] || {}),
          [field]: value,
        },
      },
    }));
  };

  const handleShadowsChange = partial => {
    setValues(prev => {
      const prevShadows =
        prev.shadows && typeof prev.shadows === 'object'
          ? prev.shadows
          : { enabled: prev.shadows !== false };
      return {
        ...prev,
        shadows: { ...prevShadows, ...partial },
      };
    });
  };

  const handlePixelVfxShadowChange = partial => {
    setValues(prev => {
      const prevShadows =
        prev.shadows && typeof prev.shadows === 'object'
          ? prev.shadows
          : { enabled: prev.shadows !== false };
      return {
        ...prev,
        shadows: {
          ...prevShadows,
          pixelVfx: { ...(prevShadows.pixelVfx || {}), ...partial },
        },
      };
    });
  };

  const handleByocPresetChange = preset => {
    const defaults = resolveByocPolicy({ byoc: { enabled: true, policy: preset } });
    setValues(prev => ({
      ...prev,
      byoc: {
        ...(prev.byoc || {}),
        enabled: prev.byoc?.enabled !== false,
        policy: preset,
        allowCrossWorldWardrobe: defaults.allowCrossWorldWardrobe,
        allowCrossWorldItems: defaults.allowCrossWorldItems,
        allowCrossWorldSkills: defaults.allowCrossWorldSkills,
        allowCrossWorldStats: defaults.allowCrossWorldStats,
        resetToLevel1: defaults.resetToLevel1,
      },
    }));
  };

  const handleToggleRigProfile = rigId => {
    setValues(prev => {
      const current = Array.isArray(prev.byoc?.allowedRigProfiles)
        ? prev.byoc.allowedRigProfiles
        : [];
      const next = current.includes(rigId)
        ? current.filter(id => id !== rigId)
        : [...current, rigId];
      return {
        ...prev,
        byoc: { ...(prev.byoc || {}), allowedRigProfiles: next },
      };
    });
  };

  const handleBlur = key => {
    setTouched({ ...touched, [key]: true });
    setErrors({ ...errors, [key]: validateField(key, values[key]) });
  };

  const handleSave = () => {
    const errs = validateAll(values);
    setErrors(errs);
    setTouched(Object.fromEntries(FIELD_DEFS.map(f => [f.key, true])));
    if (Object.keys(errs).length === 0) {
      onSave(values);
    }
  };

  const renderField = def => {
    const err = touched[def.key] && errors[def.key];
    const val = values[def.key] ?? (def.type === 'list' ? [] : '');

    return (
      <Field key={def.key} label={def.label} required={def.required} hint={def.hint} error={err}>
        {def.type === 'text' && (
          <Input
            type="text"
            error={Boolean(err)}
            value={val}
            placeholder={def.placeholder || ''}
            onChange={e => handleChange(def.key, e.target.value)}
            onBlur={() => handleBlur(def.key)}
          />
        )}

        {def.type === 'textarea' && (
          <textarea
            className={`ps-input ${err ? 'ps-input-error' : ''}`}
            value={val}
            rows={3}
            onChange={e => handleChange(def.key, e.target.value)}
            onBlur={() => handleBlur(def.key)}
          />
        )}

        {def.type === 'list' && (
          <ListEditor
            items={val}
            onChange={items => handleChange(def.key, items)}
            onBlur={() => handleBlur(def.key)}
            hasError={!!err}
          />
        )}
      </Field>
    );
  };

  const settings = values.settings || {};
  const resolution = Array.isArray(settings.resolution) ? settings.resolution : [960, 640];
  const saveConfig = values.saveConfig || {};
  const pp = values.postProcessing || {};
  const shadows =
    typeof values.shadows === 'boolean'
      ? { enabled: values.shadows }
      : values.shadows && typeof values.shadows === 'object'
        ? values.shadows
        : {};
  const shadowsEnabled = shadows.enabled !== false;
  const spriteShadowMode = shadows.spriteShadowMode === 'pixel-vfx' ? 'pixel-vfx' : 'directional';
  const pixelVfx = shadows.pixelVfx || {};
  const byoc = resolveByocPolicy(values);

  return (
    <Modal
      title="Project Settings"
      onClose={onClose}
      wide
      beforeBody={
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            padding: '8px 16px',
            borderBottom: '1px solid var(--color-border-subtle)',
          }}
        >
          {[
            { id: 'general', label: 'Identity & World' },
            { id: 'display', label: 'Display, Audio & Game Saves' },
            { id: 'byoc', label: 'BYOC & Avatars' },
            { id: 'effects', label: 'Shadows & Post-Processing' },
            { id: 'publishing', label: 'Trophies, Locales & Permissions' },
          ].map(tab => (
            <Button
              key={tab.id}
              variant={section === tab.id ? 'primary' : 'secondary'}
              style={{ fontSize: 12, padding: '4px 10px' }}
              onClick={() => setSection(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>
      }
      footer={
        <>
          {onOpenHudStudio && (
            <Button
              variant="secondary"
              style={{ marginRight: 'auto' }}
              onClick={() => {
                onClose?.();
                onOpenHudStudio();
              }}
            >
              Open HUD &amp; UI Theme Studio
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave}>
            Save
          </Button>
        </>
      }
    >
      {section === 'general' && (
        <>
          {FIELD_DEFS.map(renderField)}
          <div className="ps-grid-3-md">
            <Field label="Icon Path">
              <Input
                type="text"
                value={values.icon || ''}
                placeholder="assets/icon.png"
                onChange={e => handleChange('icon', e.target.value)}
              />
            </Field>
            <Field label="Thumbnail Path">
              <Input
                type="text"
                value={values.thumbnail || ''}
                placeholder="assets/thumb.png"
                onChange={e => handleChange('thumbnail', e.target.value)}
              />
            </Field>
            <Field label="Splash Image">
              <Input
                type="text"
                value={values.splash || ''}
                placeholder="assets/splash.png"
                onChange={e => handleChange('splash', e.target.value)}
              />
            </Field>
          </div>
        </>
      )}

      {section === 'display' && (
        <>
          <Field label="Target Resolution (W × H)">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Input
                type="number"
                min={320}
                max={3840}
                value={resolution[0] ?? 960}
                onChange={e =>
                  handleNestedChange('settings', 'resolution', [
                    Math.max(320, Number(e.target.value) || 960),
                    resolution[1] ?? 640,
                  ])
                }
                aria-label="Resolution width"
              />
              <span>×</span>
              <Input
                type="number"
                min={240}
                max={2160}
                value={resolution[1] ?? 640}
                onChange={e =>
                  handleNestedChange('settings', 'resolution', [
                    resolution[0] ?? 960,
                    Math.max(240, Number(e.target.value) || 640),
                  ])
                }
                aria-label="Resolution height"
              />
            </div>
          </Field>
          <Field label="Aspect Ratio" hint="Optional viewport aspect ratio constraint">
            <select
              className="ps-input"
              aria-label="Aspect Ratio"
              value={settings.aspectRatio || ''}
              onChange={e =>
                handleNestedChange('settings', 'aspectRatio', e.target.value || undefined)
              }
            >
              <option value="">Auto (from resolution)</option>
              <option value="16:9">16:9 (Widescreen)</option>
              <option value="16:10">16:10 (Handheld / Deck)</option>
              <option value="3:2">3:2 (Classic Portable)</option>
              <option value="4:3">4:3 (Retro CRT)</option>
              <option value="1:1">1:1 (Square)</option>
              <option value="21:9">21:9 (Ultrawide)</option>
            </select>
          </Field>
          <Field>
            <label className="ps-row">
              <input
                type="checkbox"
                checked={Boolean(settings.fullscreen)}
                onChange={e => handleNestedChange('settings', 'fullscreen', e.target.checked)}
              />
              Launch in Fullscreen (Desktop / Steam)
            </label>
          </Field>
          <div className="ps-grid-3-md">
            <Field label={`Music Volume (${Math.round((settings.musicVolume ?? 0.8) * 100)}%)`}>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume ?? 0.8}
                onChange={e =>
                  handleNestedChange('settings', 'musicVolume', parseFloat(e.target.value))
                }
              />
            </Field>
            <Field label={`SFX Volume (${Math.round((settings.sfxVolume ?? 0.9) * 100)}%)`}>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume ?? 0.9}
                onChange={e =>
                  handleNestedChange('settings', 'sfxVolume', parseFloat(e.target.value))
                }
              />
            </Field>
            <Field label="Default Language">
              <Input
                type="text"
                value={settings.language || 'en'}
                onChange={e => handleNestedChange('settings', 'language', e.target.value)}
              />
            </Field>
          </div>

          <hr style={{ margin: '12px 0', opacity: 0.2 }} />
          <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>
            Avatar Movement &amp; Direction Basis
          </h3>
          <div className="ps-grid-3-md">
            <Field label="Movement Mode" hint="Snap to grid tiles or smooth sub-tile roam">
              <select
                className="ps-input"
                aria-label="Movement Mode"
                value={settings.movement?.mode === 'free-roam' ? 'free-roam' : 'snap-to-tile'}
                onChange={e =>
                  handleNestedChange('settings', 'movement', {
                    ...(settings.movement || {}),
                    mode: e.target.value,
                  })
                }
              >
                <option value="snap-to-tile">Snap to Tile (Grid)</option>
                <option value="free-roam">Free Roam (Continuous)</option>
              </select>
            </Field>
            <Field
              label="Direction Basis"
              hint="8-way camera lock rotates controls with the camera while staying locked to tile directions"
            >
              <select
                className="ps-input"
                aria-label="Movement Direction Basis"
                value={settings.movement?.basis === 'camera' ? 'camera' : 'tile'}
                onChange={e =>
                  handleNestedChange('settings', 'movement', {
                    ...(settings.movement || {}),
                    basis: e.target.value,
                  })
                }
              >
                <option value="tile">Tile-Aligned (8-Way Camera Lock)</option>
                <option value="camera">Camera-Relative (Continuous)</option>
              </select>
            </Field>
            <Field
              label={`Move Speed (${(settings.movement?.speed ?? 3.5).toFixed(1)} tiles/sec)`}
            >
              <input
                type="range"
                min={0.5}
                max={12}
                step={0.5}
                value={settings.movement?.speed ?? 3.5}
                onChange={e =>
                  handleNestedChange('settings', 'movement', {
                    ...(settings.movement || {}),
                    speed: parseFloat(e.target.value),
                  })
                }
              />
            </Field>
          </div>
          <label className="ps-row-sm" style={{ marginTop: 4 }}>
            <input
              type="checkbox"
              checked={settings.movement?.diagonals !== false}
              onChange={e =>
                handleNestedChange('settings', 'movement', {
                  ...(settings.movement || {}),
                  diagonals: e.target.checked,
                })
              }
            />
            Allow 8-Directional Diagonal Movement &amp; Facing
          </label>

          <hr style={{ margin: '12px 0', opacity: 0.2 }} />
          <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>
            Game Save System Configuration (Runtime Player Slots)
          </h3>
          <div className="ps-grid-2-md">
            <Field label="Save Slots">
              <Input
                type="number"
                min={1}
                max={99}
                value={saveConfig.slots ?? saveConfig.maxSlots ?? 3}
                onChange={e =>
                  handleNestedChange(
                    'saveConfig',
                    'slots',
                    Math.max(1, Math.min(99, Number(e.target.value) || 3))
                  )
                }
              />
            </Field>
            <Field label="Autosave Interval (sec)">
              <Input
                type="number"
                min={15}
                max={3600}
                value={saveConfig.autosaveInterval ?? 300}
                onChange={e =>
                  handleNestedChange(
                    'saveConfig',
                    'autosaveInterval',
                    Math.max(15, Number(e.target.value) || 300)
                  )
                }
              />
            </Field>
          </div>
          <div style={{ display: 'flex', gap: 16 }}>
            <label className="ps-row-sm">
              <input
                type="checkbox"
                checked={saveConfig.autosave !== false}
                onChange={e => handleNestedChange('saveConfig', 'autosave', e.target.checked)}
              />
              Autosave Enabled
            </label>
            <label className="ps-row-sm">
              <input
                type="checkbox"
                checked={saveConfig.quicksave !== false}
                onChange={e => handleNestedChange('saveConfig', 'quicksave', e.target.checked)}
              />
              Quicksave Enabled
            </label>
          </div>
        </>
      )}

      {section === 'effects' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div
            style={{
              display: 'grid',
              gap: 10,
              padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border-subtle)',
              background: 'var(--color-bg-elevated)',
            }}
          >
            <label className="ps-row-title">
              <input
                type="checkbox"
                checked={shadowsEnabled}
                onChange={e => handleShadowsChange({ enabled: e.target.checked })}
              />
              Default Dynamic Shadows (Project-Wide Fallback)
            </label>
            {shadowsEnabled && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    Sprite Shadow Style:
                  </span>
                  <Button
                    variant={spriteShadowMode === 'directional' ? 'primary' : 'secondary'}
                    size="small"
                    onClick={() => handleShadowsChange({ spriteShadowMode: 'directional' })}
                  >
                    Directional Shadow Map
                  </Button>
                  <Button
                    variant={spriteShadowMode === 'pixel-vfx' ? 'primary' : 'secondary'}
                    size="small"
                    onClick={() => handleShadowsChange({ spriteShadowMode: 'pixel-vfx' })}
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
                      onChange={e => handleShadowsChange({ strength: parseFloat(e.target.value) })}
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
                      onChange={e =>
                        handleShadowsChange({ ambientOcclusion: parseFloat(e.target.value) })
                      }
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
                      onChange={e => handleShadowsChange({ softness: parseFloat(e.target.value) })}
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
                        onChange={e =>
                          handleShadowsChange({ resolution: Number(e.target.value) || 2048 })
                        }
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
                        onChange={e =>
                          handleShadowsChange({ normalBias: parseFloat(e.target.value) })
                        }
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
                        onChange={e =>
                          handleShadowsChange({ billboardOffset: parseFloat(e.target.value) })
                        }
                      />
                    </label>
                  </div>
                )}
                {spriteShadowMode === 'pixel-vfx' && (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <div className="ps-grid-2-md">
                      <label className="ps-text-sm">
                        Pixel Resolution ({pixelVfx.resolution ?? 32}px)
                        <input
                          type="range"
                          min={16}
                          max={64}
                          step={4}
                          value={pixelVfx.resolution ?? 32}
                          onChange={e =>
                            handlePixelVfxShadowChange({ resolution: Number(e.target.value) })
                          }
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
                            handlePixelVfxShadowChange({ maxStretch: parseFloat(e.target.value) })
                          }
                        />
                      </label>
                    </div>
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
                      <label className="ps-row-sm">
                        <input
                          type="checkbox"
                          checked={pixelVfx.dither !== false}
                          onChange={e => handlePixelVfxShadowChange({ dither: e.target.checked })}
                        />
                        4×4 Bayer Ordered Dither
                      </label>
                      <label className="ps-row-sm">
                        <input
                          type="checkbox"
                          checked={pixelVfx.pulse !== false}
                          onChange={e => handlePixelVfxShadowChange({ pulse: e.target.checked })}
                        />
                        Animated Idle/Walk Pulse
                      </label>
                    </div>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
                  <label className="ps-row-sm">
                    <input
                      type="checkbox"
                      checked={shadows.castFromTerrain !== false}
                      onChange={e => handleShadowsChange({ castFromTerrain: e.target.checked })}
                    />
                    Terrain
                  </label>
                  <label className="ps-row-sm">
                    <input
                      type="checkbox"
                      checked={shadows.castFromObjects !== false}
                      onChange={e => handleShadowsChange({ castFromObjects: e.target.checked })}
                    />
                    3D Objects
                  </label>
                  <label className="ps-row-sm">
                    <input
                      type="checkbox"
                      checked={shadows.castFromSprites !== false}
                      onChange={e => handleShadowsChange({ castFromSprites: e.target.checked })}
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
                onChange={e => handlePostFxChange('bloom', 'enabled', e.target.checked)}
              />
              2.5HD Bloom
            </label>
            {pp.bloom?.enabled && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  marginTop: 6,
                }}
              >
                <label className="ps-text-sm">
                  Threshold ({(pp.bloom?.threshold ?? 0.78).toFixed(2)})
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={pp.bloom?.threshold ?? 0.78}
                    onChange={e =>
                      handlePostFxChange('bloom', 'threshold', parseFloat(e.target.value))
                    }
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
                    onChange={e =>
                      handlePostFxChange('bloom', 'intensity', parseFloat(e.target.value))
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
                checked={Boolean(pp.vignette?.enabled)}
                onChange={e => handlePostFxChange('vignette', 'enabled', e.target.checked)}
              />
              Cinematic Vignette
            </label>
            {pp.vignette?.enabled && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  marginTop: 6,
                }}
              >
                <label className="ps-text-sm">
                  Intensity ({(pp.vignette?.intensity ?? 0.35).toFixed(2)})
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={pp.vignette?.intensity ?? 0.35}
                    onChange={e =>
                      handlePostFxChange('vignette', 'intensity', parseFloat(e.target.value))
                    }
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
                    onChange={e =>
                      handlePostFxChange('vignette', 'radius', parseFloat(e.target.value))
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
                checked={Boolean(pp.chromaticAberration?.enabled)}
                onChange={e =>
                  handlePostFxChange('chromaticAberration', 'enabled', e.target.checked)
                }
              />
              Chromatic Aberration
            </label>
            {pp.chromaticAberration?.enabled && (
              <label style={{ fontSize: 12, marginTop: 6, display: 'block' }}>
                Intensity ({(pp.chromaticAberration?.intensity ?? 0.004).toFixed(4)})
                <input
                  type="range"
                  min={0}
                  max={0.02}
                  step={0.001}
                  value={pp.chromaticAberration?.intensity ?? 0.004}
                  onChange={e =>
                    handlePostFxChange(
                      'chromaticAberration',
                      'intensity',
                      parseFloat(e.target.value)
                    )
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
                onChange={e => handlePostFxChange('focalShift', 'enabled', e.target.checked)}
              />
              Tilt-Shift / Focal Depth of Field
            </label>
            {pp.focalShift?.enabled && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  marginTop: 6,
                }}
              >
                <label className="ps-text-sm">
                  Focus Y ({(pp.focalShift?.focusY ?? 0.5).toFixed(2)})
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={pp.focalShift?.focusY ?? 0.5}
                    onChange={e =>
                      handlePostFxChange('focalShift', 'focusY', parseFloat(e.target.value))
                    }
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
                      handlePostFxChange('focalShift', 'focusRange', parseFloat(e.target.value))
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
                      handlePostFxChange('focalShift', 'blurAmount', parseFloat(e.target.value))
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
                      handlePostFxChange('focalShift', 'bokehBoost', parseFloat(e.target.value))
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
                onChange={e => handlePostFxChange('colorGrade', 'enabled', e.target.checked)}
              />
              Color Grading
            </label>
            {pp.colorGrade?.enabled && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 1fr',
                  gap: 8,
                  marginTop: 6,
                }}
              >
                <label className="ps-text-sm">
                  Exposure ({(pp.colorGrade?.exposure ?? 1.0).toFixed(2)})
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.05}
                    value={pp.colorGrade?.exposure ?? 1.0}
                    onChange={e =>
                      handlePostFxChange('colorGrade', 'exposure', parseFloat(e.target.value))
                    }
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
                    onChange={e =>
                      handlePostFxChange('colorGrade', 'contrast', parseFloat(e.target.value))
                    }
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
                      handlePostFxChange('colorGrade', 'saturation', parseFloat(e.target.value))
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
                onChange={e => handlePostFxChange('filmGrain', 'enabled', e.target.checked)}
              />
              Film Grain
            </label>
            {pp.filmGrain?.enabled && (
              <label style={{ fontSize: 12, marginTop: 6, display: 'block' }}>
                Intensity ({(pp.filmGrain?.intensity ?? 0.08).toFixed(2)})
                <input
                  type="range"
                  min={0}
                  max={0.5}
                  step={0.01}
                  value={pp.filmGrain?.intensity ?? 0.08}
                  onChange={e =>
                    handlePostFxChange('filmGrain', 'intensity', parseFloat(e.target.value))
                  }
                />
              </label>
            )}
          </Field>

          <Field>
            <label className="ps-row-title">
              <input
                type="checkbox"
                checked={Boolean(pp.crt?.enabled)}
                onChange={e => handlePostFxChange('crt', 'enabled', e.target.checked)}
              />
              Retro CRT Scanlines
            </label>
          </Field>
        </div>
      )}

      {section === 'publishing' && (
        <ProjectSettingsPublishingTab
          values={values}
          onChange={handleChange}
          onNestedChange={handleNestedChange}
          ListEditor={ListEditor}
        />
      )}

      {section === 'byoc' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              padding: '10px 12px',
              borderRadius: 6,
              border: '1px solid var(--color-border-subtle)',
              background: 'var(--color-bg-elevated)',
            }}
          >
            <label className="ps-row-title">
              <input
                type="checkbox"
                checked={byoc.enabled}
                onChange={e => handleNestedChange('byoc', 'enabled', e.target.checked)}
              />
              Enable Bring Your Own Character (.pxa Universal Avatars)
            </label>
            <div className="ps-row">
              <Badge variant={byoc.enabled ? 'success' : 'default'}>
                {byoc.enabled ? byoc.policy : 'disabled'}
              </Badge>
              {onOpenAvatarViewer && (
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => {
                    onClose?.();
                    onOpenAvatarViewer();
                  }}
                >
                  Inspect .pxa Avatar…
                </Button>
              )}
            </div>
          </div>

          {!byoc.enabled ? (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-secondary)' }}>
              When enabled, players can load their local <code>.pxa</code> avatar file into this
              game. You control whether visitors start fresh at Level 1 with visual cosmetics only,
              carry over gear within a shared universe, or bring everything freely.
            </p>
          ) : (
            <>
              <Field
                label="BYOC Policy Preset"
                hint="Choose the baseline rule set for visiting .pxa avatars."
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {BYOC_PRESET_INFO.map(preset => {
                    const active = byoc.policy === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleByocPresetChange(preset.id)}
                        style={{
                          fontFamily: 'inherit',
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-md)',
                          cursor: 'pointer',
                          border: active
                            ? '1px solid var(--color-brand-primary)'
                            : '1px solid var(--color-border-subtle)',
                          background: active ? 'var(--color-brand-primary-muted)' : 'transparent',
                          color: 'inherit',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 3 }}>
                          {preset.label}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--color-text-secondary)',
                            lineHeight: 1.4,
                          }}
                        >
                          {preset.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field
                label="Carryover & Balance Rules"
                hint="Override what crosses from the player's .pxa archive into this world."
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label className="ps-row-sm-text">
                    <input
                      type="checkbox"
                      checked={byoc.allowCrossWorldWardrobe}
                      onChange={e =>
                        handleNestedChange('byoc', 'allowCrossWorldWardrobe', e.target.checked)
                      }
                    />
                    Allow Cross-World Wardrobe &amp; Outfits
                  </label>
                  <label className="ps-row-sm-text">
                    <input
                      type="checkbox"
                      checked={byoc.allowCrossWorldItems}
                      onChange={e =>
                        handleNestedChange('byoc', 'allowCrossWorldItems', e.target.checked)
                      }
                    />
                    Allow Cross-World Items &amp; Gear
                  </label>
                  <label className="ps-row-sm-text">
                    <input
                      type="checkbox"
                      checked={byoc.allowCrossWorldSkills}
                      onChange={e =>
                        handleNestedChange('byoc', 'allowCrossWorldSkills', e.target.checked)
                      }
                    />
                    Allow Cross-World Skills &amp; Spells
                  </label>
                  <label className="ps-row-sm-text">
                    <input
                      type="checkbox"
                      checked={byoc.allowCrossWorldStats}
                      onChange={e =>
                        handleNestedChange('byoc', 'allowCrossWorldStats', e.target.checked)
                      }
                    />
                    Allow Cross-World Levels &amp; Stats
                  </label>
                  <label className="ps-row-sm-text">
                    <input
                      type="checkbox"
                      checked={byoc.resetToLevel1}
                      onChange={e => handleNestedChange('byoc', 'resetToLevel1', e.target.checked)}
                    />
                    Reset First-Time Visitors to Level 1
                  </label>
                </div>
              </Field>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
                <Field label="Level Cap" hint="Leave blank for no cap">
                  <Input
                    type="number"
                    min={1}
                    max={999}
                    placeholder="Uncapped"
                    aria-label="BYOC Level Cap"
                    value={byoc.levelCap ?? ''}
                    onChange={e => {
                      const raw = e.target.value.trim();
                      handleNestedChange(
                        'byoc',
                        'levelCap',
                        raw === '' ? undefined : Math.max(1, Number(raw) || 1)
                      );
                    }}
                  />
                </Field>
                <Field
                  label="Allowed Rig Profiles"
                  hint="Leave all unchecked to accept any .pxa rig profile."
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {Object.values(RIG_PROFILES).map(rig => (
                      <label
                        key={rig.id}
                        style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}
                      >
                        <input
                          type="checkbox"
                          checked={byoc.allowedRigProfiles.includes(rig.id)}
                          onChange={() => handleToggleRigProfile(rig.id)}
                        />
                        {rig.id}
                      </label>
                    ))}
                  </div>
                </Field>
              </div>

              <div className="ps-grid-3-md">
                <Field label="Allowed Universes" hint="For shared-universe mode">
                  <ListEditor
                    items={byoc.allowedUniverses}
                    onChange={items => handleNestedChange('byoc', 'allowedUniverses', items)}
                  />
                </Field>
                <Field label="Allowed Tags" hint="Require at least one tag">
                  <ListEditor
                    items={byoc.allowedTags}
                    onChange={items => handleNestedChange('byoc', 'allowedTags', items)}
                  />
                </Field>
                <Field label="Blocked Tags" hint="Deny items/skills with tag">
                  <ListEditor
                    items={byoc.blockedTags}
                    onChange={items => handleNestedChange('byoc', 'blockedTags', items)}
                  />
                </Field>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field
                  label="Default Stats"
                  hint="Starting stat values for new BYOC visitors (e.g. hp, atk)"
                >
                  <StatMapEditor
                    map={byoc.defaultStats}
                    onChange={next => handleNestedChange('byoc', 'defaultStats', next)}
                  />
                </Field>
                <Field label="Stat Caps" hint="Maximum allowed stat values in this game">
                  <StatMapEditor
                    map={byoc.statCaps}
                    onChange={next => handleNestedChange('byoc', 'statCaps', next)}
                  />
                </Field>
              </div>
            </>
          )}

          <hr style={{ margin: '8px 0', opacity: 0.2 }} />
          <h3 style={{ margin: 0, fontSize: 13 }}>
            Shared Universe, Episodic Saga Continuity &amp; Modding
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field
              label="Universe ID"
              hint="Shared universe namespace (e.g. pixospritz-festival, aether)"
            >
              <Input
                type="text"
                value={values.universe?.id || ''}
                placeholder="standalone"
                onChange={e =>
                  handleNestedChange('universe', 'id', e.target.value.trim() || undefined)
                }
              />
            </Field>
            <Field
              label="Saga Import Sources"
              hint="Previous episode game IDs whose .pxa saves this episode can import"
            >
              <ListEditor
                items={Array.isArray(values.saga?.importSavesFrom) ? values.saga.importSavesFrom : []}
                onChange={items => handleNestedChange('saga', 'importSavesFrom', items)}
              />
            </Field>
          </div>
          <label className="ps-row-sm-text">
            <input
              type="checkbox"
              checked={values.modding?.allowMods !== false}
              onChange={e => handleNestedChange('modding', 'allowMods', e.target.checked)}
            />
            Allow Runtime .pxpack Mod &amp; Remix Overlays
          </label>
        </div>
      )}
    </Modal>
  );
}

ProjectSettings.propTypes = {
  manifest: PropTypes.object,
  initialSection: PropTypes.string,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  onOpenHudStudio: PropTypes.func,
  onOpenAvatarViewer: PropTypes.func,
};

/**
 * Renders the ListEditor component.
 * @param {{ items: Array<any>, onChange: Function, onBlur: Function, hasError: boolean }} props - Component props.
 * @returns {JSX.Element}
 */
function ListEditor({ items, onChange, onBlur, hasError }) {
  const [input, setInput] = useState('');

  const add = () => {
    const v = input.trim();
    if (v && !items.includes(v)) {
      onChange([...items, v]);
      setInput('');
    }
  };

  const remove = idx => {
    onChange(items.filter((_, i) => i !== idx));
  };

  return (
    <div className={`ps-list-editor ${hasError ? 'ps-input-error' : ''}`}>
      <div className="ps-list-items">
        {items.map((item, i) => (
          <span key={i} className="ps-chip">
            {item}
            <button type="button" onClick={() => remove(i)} aria-label={`Remove ${item}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="ps-list-add">
        <Input
          type="text"
          value={input}
          placeholder="Add item..."
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={onBlur}
        />
        <Button variant="secondary" onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}

ListEditor.propTypes = {
  items: PropTypes.arrayOf(PropTypes.string).isRequired,
  onChange: PropTypes.func.isRequired,
  onBlur: PropTypes.func,
  hasError: PropTypes.bool,
};

/**
 * Renders the StatMapEditor component.
 * @param {{ map: Record<string, any>, onChange: Function }} props - Component props.
 * @returns {JSX.Element}
 */
function StatMapEditor({ map, onChange }) {
  const [statKey, setStatKey] = useState('');
  const [statVal, setStatVal] = useState('');
  const entries = Object.entries(map || {});

  const add = () => {
    const k = statKey.trim();
    const n = Number(statVal);
    if (!k || !Number.isFinite(n)) return;
    onChange({ ...(map || {}), [k]: n });
    setStatKey('');
    setStatVal('');
  };

  const remove = key => {
    const next = { ...(map || {}) };
    delete next[key];
    onChange(next);
  };

  return (
    <div className="ps-list-editor">
      <div className="ps-list-items">
        {entries.map(([k, v]) => (
          <span key={k} className="ps-chip">
            {k}: {v}
            <button type="button" onClick={() => remove(k)} aria-label={`Remove ${k}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="ps-list-add ps-row-gap-sm">
        <Input
          type="text"
          value={statKey}
          placeholder="stat (e.g. hp)"
          onChange={e => setStatKey(e.target.value)}
          style={{ flex: 1 }}
        />
        <Input
          type="number"
          value={statVal}
          placeholder="100"
          onChange={e => setStatVal(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          style={{ width: 76 }}
        />
        <Button variant="secondary" onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}

StatMapEditor.propTypes = {
  map: PropTypes.object,
  onChange: PropTypes.func.isRequired,
};
