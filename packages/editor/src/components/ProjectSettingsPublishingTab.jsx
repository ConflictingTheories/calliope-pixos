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

import { useState } from 'react';
import PropTypes from 'prop-types';
import { Badge, Button, Field, Input } from '@pixospritz/ui';

const RARITY_OPTIONS = ['common', 'rare', 'epic', 'legendary'];

/**
 * Renders the ProjectSettingsPublishingTab component.
 * @param {{ values: Record<string, any>, onChange: Function, onNestedChange: Function, ListEditor: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function ProjectSettingsPublishingTab({
  values,
  onChange,
  onNestedChange,
  ListEditor,
}) {
  const [trophyId, setTrophyId] = useState('');
  const [trophyTitle, setTrophyTitle] = useState('');
  const [trophyDesc, setTrophyDesc] = useState('');
  const [trophyRarity, setTrophyRarity] = useState('common');

  const trophies = Array.isArray(values.trophies) ? values.trophies : [];
  const locales = Array.isArray(values.locales) ? values.locales : [];
  const permissions = values.permissions || {};

  const addTrophy = () => {
    const id = trophyId.trim();
    const title = trophyTitle.trim();
    if (!id || !title) return;
    if (trophies.some(t => t.id === id)) return;
    const entry = { id, title, rarity: trophyRarity };
    if (trophyDesc.trim()) entry.description = trophyDesc.trim();
    onChange('trophies', [...trophies, entry]);
    setTrophyId('');
    setTrophyTitle('');
    setTrophyDesc('');
    setTrophyRarity('common');
  };

  const removeTrophy = id => {
    onChange(
      'trophies',
      trophies.filter(t => t.id !== id)
    );
  };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'grid', gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 13 }}>Localization</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
          <Field
            label="Supported Locales"
            hint="BCP-47 language codes with matching locales/<code>.json files (e.g. en, fr, ja)"
          >
            <ListEditor items={locales} onChange={items => onChange('locales', items)} />
          </Field>
          <Field label="Default Locale" hint="Fallback language code">
            <Input
              type="text"
              aria-label="Default Locale"
              placeholder="en"
              value={values.defaultLocale || ''}
              onChange={e => onChange('defaultLocale', e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 13 }}>Ecosystem Permissions</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Visibility">
            <select
              className="ps-input"
              aria-label="Package Visibility"
              value={permissions.visibility || 'public'}
              onChange={e => onNestedChange('permissions', 'visibility', e.target.value)}
            >
              <option value="public">Public (Discoverable)</option>
              <option value="unlisted">Unlisted (Direct Link Only)</option>
              <option value="private">Private (Owner / Allowlist)</option>
            </select>
          </Field>
          <Field label="Live Sessions">
            <select
              className="ps-input"
              aria-label="Live Session Access"
              value={permissions.liveSession || 'public'}
              onChange={e => onNestedChange('permissions', 'liveSession', e.target.value)}
            >
              <option value="public">Public</option>
              <option value="invite">Invite Only</option>
              <option value="private">Private</option>
            </select>
          </Field>
          <Field label="World Merging">
            <select
              className="ps-input"
              aria-label="World Merging Policy"
              value={permissions.merge || 'public'}
              onChange={e => onNestedChange('permissions', 'merge', e.target.value)}
            >
              <option value="public">Public</option>
              <option value="allowlist">Allowlist Only</option>
              <option value="private">Private</option>
            </select>
          </Field>
          <Field label="Forking / Remixing">
            <select
              className="ps-input"
              aria-label="Forking Policy"
              value={permissions.fork || 'public'}
              onChange={e => onNestedChange('permissions', 'fork', e.target.value)}
            >
              <option value="public">Public</option>
              <option value="allowlist">Allowlist Only</option>
              <option value="private">Private</option>
            </select>
          </Field>
        </div>
        <Field label="Permission Allowlist" hint="PixoSpritz Account IDs granted allowlist access">
          <ListEditor
            items={Array.isArray(permissions.allowlist) ? permissions.allowlist : []}
            onChange={items => onNestedChange('permissions', 'allowlist', items)}
          />
        </Field>
      </div>

      <div style={{ display: 'grid', gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 13 }}>Trophies &amp; Achievements ({trophies.length})</h3>
        {trophies.length > 0 && (
          <div style={{ display: 'grid', gap: 6 }}>
            {trophies.map(t => (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '6px 10px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border-subtle)',
                  background: 'var(--color-bg-elevated)',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{t.title}</strong>
                  <code style={{ opacity: 0.7 }}>{t.id}</code>
                  <Badge variant="default">{t.rarity || 'common'}</Badge>
                  {t.description && (
                    <span style={{ color: 'var(--color-text-secondary)' }}>{t.description}</span>
                  )}
                </div>
                <Button
                  variant="secondary"
                  size="small"
                  aria-label={`Remove trophy ${t.id}`}
                  onClick={() => removeTrophy(t.id)}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1.2fr 1.4fr 110px auto',
            gap: 6,
            alignItems: 'center',
          }}
        >
          <Input
            type="text"
            aria-label="Trophy ID"
            placeholder="id (e.g. first_clear)"
            value={trophyId}
            onChange={e => setTrophyId(e.target.value)}
          />
          <Input
            type="text"
            aria-label="Trophy Title"
            placeholder="Title"
            value={trophyTitle}
            onChange={e => setTrophyTitle(e.target.value)}
          />
          <Input
            type="text"
            aria-label="Trophy Description"
            placeholder="Description (optional)"
            value={trophyDesc}
            onChange={e => setTrophyDesc(e.target.value)}
          />
          <select
            className="ps-input"
            aria-label="Trophy Rarity"
            value={trophyRarity}
            onChange={e => setTrophyRarity(e.target.value)}
          >
            {RARITY_OPTIONS.map(r => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={addTrophy}>
            Add
          </Button>
        </div>
      </div>
    </div>
  );
}

ProjectSettingsPublishingTab.propTypes = {
  values: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  onNestedChange: PropTypes.func.isRequired,
  ListEditor: PropTypes.elementType.isRequired,
};
