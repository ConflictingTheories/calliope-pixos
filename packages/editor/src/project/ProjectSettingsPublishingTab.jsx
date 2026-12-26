/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState } from 'react';
import { Badge, Button, Field, Input } from '@pixospritz/ui';

const RARITY_OPTIONS = ['common', 'rare', 'epic', 'legendary'];

/**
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

  const preflightChecks = [
    {
      id: 'identity',
      label: 'Title & description',
      ok: Boolean(values.title?.trim() && values.description?.trim()),
      detail: values.title?.trim()
        ? values.description?.trim()
          ? `${values.title.trim()} (${values.version || '1.0.0'})`
          : 'Add a short description in General settings for Pixoverse discovery'
        : 'Add a project title and description in General settings',
    },
    {
      id: 'entry',
      label: 'Playable entry zone',
      ok:
        Array.isArray(values.initialZones) &&
        values.initialZones.length > 0 &&
        Array.isArray(values.maps) &&
        values.maps.length > 0,
      detail:
        Array.isArray(values.initialZones) && values.initialZones.length > 0
          ? `Boots into ${values.initialZones[0]} (${(values.maps || []).length} map${(values.maps || []).length === 1 ? '' : 's'})`
          : 'Set at least one initial zone and map',
    },
    {
      id: 'byoc',
      label: 'BYOC (.pxa) avatar support',
      ok: values.byoc?.enabled !== false,
      detail:
        values.byoc?.enabled === false
          ? 'Disabled — players will use the cartridge default hero only'
          : 'Enabled — visitors can bring portable .pxa avatars into your world',
    },
    {
      id: 'discovery',
      label: 'Pixoverse visibility & remixing',
      ok: (permissions.visibility || 'public') !== 'private',
      detail: `Visibility: ${permissions.visibility || 'public'} · Remixing: ${permissions.fork || 'public'}`,
    },
  ];
  const readyCount = preflightChecks.filter(c => c.ok).length;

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
    <div className="ps-stack-lg">
      <div className="ps-stack-md" aria-label="Pixoverse Publish Preflight Checklist">
        <div className="ps-row-wrap">
          <h3 className="ps-section-heading">Pixoverse Publish Preflight</h3>
          <Badge variant={readyCount === preflightChecks.length ? 'success' : 'default'}>
            {readyCount}/{preflightChecks.length} ready
          </Badge>
        </div>
        <div className="ps-stack-sm">
          {preflightChecks.map(check => (
            <div key={check.id} className="ps-list-card">
              <div className="ps-row-wrap">
                <Badge variant={check.ok ? 'success' : 'warning'}>
                  {check.ok ? 'Ready' : 'Review'}
                </Badge>
                <strong>{check.label}</strong>
                <span className="ps-muted">{check.detail}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="ps-stack-md">
        <h3 className="ps-section-heading">Localization</h3>
        <div className="ps-grid-2-1">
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

      <div className="ps-stack-md">
        <h3 className="ps-section-heading">Ecosystem Permissions</h3>
        <div className="ps-grid-2-md">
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

      <div className="ps-stack-md">
        <h3 className="ps-section-heading">Trophies &amp; Achievements ({trophies.length})</h3>
        {trophies.length > 0 && (
          <div className="ps-stack-sm">
            {trophies.map(t => (
              <div key={t.id} className="ps-list-card">
                <div className="ps-row-wrap">
                  <strong>{t.title}</strong>
                  <code className="ps-code-muted">{t.id}</code>
                  <Badge variant="default">{t.rarity || 'common'}</Badge>
                  {t.description && <span className="ps-muted">{t.description}</span>}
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
        <div className="ps-trophy-form">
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

      <div className="ps-stack-md">
        <h3 className="ps-section-heading">Daily Challenges &amp; Replays</h3>
        <div className="ps-grid-2-md">
          <Field>
            <label className="ps-row-sm">
              <input
                type="checkbox"
                checked={Boolean(values.dailyChallenge?.enabled)}
                onChange={e => onNestedChange('dailyChallenge', 'enabled', e.target.checked)}
              />
              Enable Daily Challenge Seed &amp; Leaderboards
            </label>
          </Field>
          <Field label="Leaderboard Cap" hint="Top runs retained per UTC day">
            <Input
              type="number"
              min={10}
              max={500}
              aria-label="Daily Challenge Leaderboard Cap"
              value={values.dailyChallenge?.leaderboardLimit ?? 50}
              onChange={e =>
                onNestedChange(
                  'dailyChallenge',
                  'leaderboardLimit',
                  Math.max(10, Math.min(500, Number(e.target.value) || 50))
                )
              }
            />
          </Field>
        </div>
      </div>
    </div>
  );
}
