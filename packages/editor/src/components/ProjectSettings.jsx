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
import { Button, Field, Input, Modal } from '@pixospritz/ui';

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

export default function ProjectSettings({ manifest, onSave, onClose, onOpenHudStudio }) {
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [section, setSection] = useState('general');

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

  return (
    <Modal
      title="Project Settings"
      onClose={onClose}
      wide
      beforeBody={
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '8px 16px',
            borderBottom: '1px solid var(--color-border-subtle, #2d3748)',
          }}
        >
          {[
            { id: 'general', label: 'Identity & World' },
            { id: 'display', label: 'Display, Audio & Saves' },
            { id: 'effects', label: 'Post-Processing' },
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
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
          <Field>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={Boolean(settings.fullscreen)}
                onChange={e => handleNestedChange('settings', 'fullscreen', e.target.checked)}
              />
              Launch in Fullscreen (Desktop / Steam)
            </label>
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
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
          <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>Save System Configuration</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="Save Slots">
              <Input
                type="number"
                min={1}
                max={99}
                value={saveConfig.slots ?? 3}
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
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={saveConfig.autosave !== false}
                onChange={e => handleNestedChange('saveConfig', 'autosave', e.target.checked)}
              />
              Autosave Enabled
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
        <div style={{ display: 'grid', gap: 12 }}>
          <Field>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={Boolean(pp.bloom?.enabled)}
                onChange={e => handlePostFxChange('bloom', 'enabled', e.target.checked)}
              />
              HD-2D Bloom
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
                <label style={{ fontSize: 12 }}>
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
                <label style={{ fontSize: 12 }}>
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
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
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
                <label style={{ fontSize: 12 }}>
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
                <label style={{ fontSize: 12 }}>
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
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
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
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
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
    </Modal>
  );
}

ProjectSettings.propTypes = {
  manifest: PropTypes.object,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  onOpenHudStudio: PropTypes.func,
};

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
