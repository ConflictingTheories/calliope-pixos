/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect } from 'react';
import { Badge, Button, Field, Input, Modal } from '@pixospritz/ui';
import { RIG_PROFILES, resolveByocPolicy } from 'pixospritz-specs';
import { useUndoHistory } from '../shared/hooks/useUndoHistory.js';
import ProjectSettingsPublishingTab from './ProjectSettingsPublishingTab.jsx';
import ProjectSettingsEffectsTab from './ProjectSettingsEffectsTab.jsx';
import ProjectSettingsControlsTab from './ProjectSettingsControlsTab.jsx';
import {
  BYOC_PRESET_INFO,
  FIELD_DEFS,
  ListEditor,
  StatMapEditor,
} from './ProjectSettingsEditors.jsx';
import './ProjectSettings.css';

/**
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
  const {
    current: values,
    commit: setValues,
    reset: resetValues,
    undo: undoValues,
    redo: redoValues,
  } = useUndoHistory(() => ({ ...(manifest || {}) }), { maxHistory: 50, debounceMs: 250 });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [section, setSection] = useState(initialSection || 'general');
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    resetValues({ ...(manifest || {}) });
    setConfirmDiscard(false);
  }, [manifest, resetValues]);

  useEffect(() => {
    const onKeyDown = e => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        undoValues();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        e.stopPropagation();
        redoValues();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [undoValues, redoValues]);

  const isDirty = JSON.stringify(values) !== JSON.stringify(manifest || {});
  const handleRequestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose?.();
  };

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
      onSave({
        ...values,
        format: 'spritz',
        formatVersion: values.formatVersion || '1.2.0',
      });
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
      onClose={handleRequestClose}
      wide
      beforeBody={
        <div className="project-settings__tabs">
          {[
            { id: 'general', label: 'Identity & World' },
            { id: 'display', label: 'Display, Audio & Game Saves' },
            { id: 'controls', label: 'Controls & Gamepad' },
            { id: 'byoc', label: 'BYOC & Avatars' },
            { id: 'effects', label: 'Shadows & Post-Processing' },
            { id: 'publishing', label: 'Trophies, Locales & Permissions' },
          ].map(tab => (
            <Button
              key={tab.id}
              variant={section === tab.id ? 'primary' : 'secondary'}
              size="small"
              onClick={() => setSection(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>
      }
      footer={
        confirmDiscard ? (
          <>
            <span
              style={{
                marginRight: 'auto',
                fontSize: '13px',
                color: 'var(--color-text-secondary)',
              }}
            >
              Discard unsaved project settings?
            </span>
            <Button variant="secondary" onClick={() => setConfirmDiscard(false)}>
              Keep editing
            </Button>
            <Button variant="danger" onClick={onClose}>
              Discard changes
            </Button>
            <Button variant="primary" onClick={handleSave}>
              Save &amp; close
            </Button>
          </>
        ) : (
          <>
            {onOpenHudStudio && (
              <Button
                variant="secondary"
                className="project-settings__hud-btn"
                onClick={() => {
                  onClose?.();
                  onOpenHudStudio();
                }}
              >
                Open HUD &amp; UI Theme Studio
              </Button>
            )}
            <Button variant="secondary" onClick={handleRequestClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSave}>
              Save
            </Button>
          </>
        )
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
            <div className="project-settings__res-row">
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
          <div className="ps-grid-2-md">
            <Field>
              <label className="ps-row-sm">
                <input
                  type="checkbox"
                  checked={settings.audio?.reverbEnabled !== false}
                  onChange={e =>
                    handleNestedChange('settings', 'audio', {
                      ...(settings.audio || {}),
                      reverbEnabled: e.target.checked,
                    })
                  }
                />
                Enable Spatial Audio Reverb Zones
              </label>
            </Field>
            <Field label="Default Reverb Preset">
              <select
                className="ps-input"
                aria-label="Default Reverb Preset"
                value={settings.audio?.defaultReverbPreset || 'none'}
                onChange={e =>
                  handleNestedChange('settings', 'audio', {
                    ...(settings.audio || {}),
                    defaultReverbPreset: e.target.value,
                  })
                }
              >
                <option value="none">None (Dry)</option>
                <option value="room">Small Room</option>
                <option value="hall">Hall</option>
                <option value="cavern">Cavern</option>
                <option value="cathedral">Cathedral</option>
              </select>
            </Field>
          </div>

          <hr className="project-settings__divider" />
          <h3 className="project-settings__heading">Avatar Movement &amp; Direction Basis</h3>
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
            <Field label={`Move Speed (${(settings.movement?.speed ?? 3.5).toFixed(1)} tiles/sec)`}>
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
          <label className="ps-row-sm project-settings__mt-xs">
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

          <hr className="project-settings__divider" />
          <h3 className="project-settings__heading">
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
          <div className="project-settings__check-row">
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

      {section === 'controls' && (
        <ProjectSettingsControlsTab
          controls={values.controls}
          onChange={next => handleChange('controls', next)}
        />
      )}

      {section === 'effects' && (
        <ProjectSettingsEffectsTab
          shadows={shadows}
          shadowsEnabled={shadowsEnabled}
          spriteShadowMode={spriteShadowMode}
          pixelVfx={pixelVfx}
          pp={pp}
          onShadowsChange={handleShadowsChange}
          onPixelVfxShadowChange={handlePixelVfxShadowChange}
          onPostFxChange={handlePostFxChange}
        />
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
        <div className="project-settings__stack">
          <div className="project-settings__byoc-banner">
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
            <p className="project-settings__muted-copy">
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
                <div className="ps-grid-2">
                  {BYOC_PRESET_INFO.map(preset => {
                    const active = byoc.policy === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleByocPresetChange(preset.id)}
                        className={`project-settings__preset-btn${active ? ' is-active' : ''}`}
                      >
                        <div className="project-settings__preset-title">{preset.label}</div>
                        <div className="project-settings__preset-desc">{preset.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field
                label="Carryover & Balance Rules"
                hint="Override what crosses from the player's .pxa archive into this world."
              >
                <div className="ps-grid-2">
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

              <div className="project-settings__grid-1-2">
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
                  <div className="ps-row-wrap">
                    {Object.values(RIG_PROFILES).map(rig => (
                      <label key={rig.id} className="project-settings__rig-label">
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

              <div className="project-settings__grid-2--lg">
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

          <hr className="project-settings__divider project-settings__divider--compact" />
          <h3 className="project-settings__heading project-settings__heading--flush">
            Shared Universe, Episodic Saga Continuity &amp; Modding
          </h3>
          <div className="project-settings__grid-2--lg">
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
                items={
                  Array.isArray(values.saga?.importSavesFrom) ? values.saga.importSavesFrom : []
                }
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
