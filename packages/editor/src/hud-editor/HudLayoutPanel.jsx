/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – HUD Layout & Zone Overrides
 * ---------------------------------------------------------------
 * Controlled inspector for widget screen anchors, visibility toggles,
 * global HUD scaling, safe-area inset margins, and per-zone theme maps.
 */

import { useState } from 'react';
import PropTypes from 'prop-types';
import {
  HUD_LAYOUT_OPTIONS,
  HUD_THEME_PRESETS,
  resolveHudLayout,
} from 'pixospritz-core/components/TacticalHudOverlay.jsx';
// eslint-disable-next-line no-unused-vars
import { Button, Input } from '../ui';

export default function HudLayoutPanel({
  layout,
  onChange,
  availableMaps = [],
  onPreviewZoneTheme = null,
}) {
  const [newZoneId, setNewZoneId] = useState('');
  const resolved = resolveHudLayout(layout);

  const patchRoot = partial => onChange({ ...resolved, ...partial });
  const patchWidget = (widgetKey, partial) =>
    onChange({
      ...resolved,
      [widgetKey]: { ...(resolved[widgetKey] || {}), ...partial },
    });

  const zoneIds = Array.from(
    new Set([
      ...(availableMaps || [])
        .map(m => (typeof m === 'string' ? m : m?.id || m?.name))
        .filter(Boolean),
      ...Object.keys(resolved.zoneThemes || {}),
    ])
  );

  const setZoneTheme = (zoneId, presetId) => {
    const nextZones = { ...(resolved.zoneThemes || {}) };
    if (!presetId) {
      delete nextZones[zoneId];
    } else {
      nextZones[zoneId] = presetId;
    }
    patchRoot({ zoneThemes: nextZones });
  };

  const addCustomZone = () => {
    const clean = newZoneId.trim();
    if (!clean) return;
    if (!resolved.zoneThemes?.[clean]) {
      setZoneTheme(clean, 'cobalt-filigree');
    }
    setNewZoneId('');
  };

  return (
    <div className="ps-hud-controls">
      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Global Viewport &amp; Safe Area</div>
        <div className="ps-hud-grid-2">
          <label className="ps-hud-field">
            <span>HUD Scale ({Math.round(resolved.scale * 100)}%)</span>
            <input
              type="range"
              min="0.7"
              max="1.4"
              step="0.05"
              value={resolved.scale}
              onChange={e => patchRoot({ scale: Number(e.target.value) || 1 })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Safe Area Margin (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(resolved.safeAreaPadding)}
              onChange={v =>
                patchRoot({ safeAreaPadding: Math.min(64, Math.max(0, Number(v) || 0)) })
              }
            />
          </label>
        </div>
      </div>

      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Widget Anchors &amp; Visibility</div>
        <div className="ps-hud-layout-cards">
          <div className="ps-hud-layout-card">
            <div className="ps-hud-layout-card-title">Action / Command Menu</div>
            <label className="ps-hud-field">
              <span>Screen Anchor</span>
              <select
                aria-label="Action Menu Position"
                className="ps-input"
                value={resolved.actionMenu.position}
                onChange={e => patchWidget('actionMenu', { position: e.target.value })}
              >
                {HUD_LAYOUT_OPTIONS.actionMenuPositions.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ps-hud-layout-card">
            <div className="ps-hud-layout-card-title">Unit Status Cards</div>
            <label className="ps-hud-field">
              <span>Screen Anchor</span>
              <select
                aria-label="Unit Cards Position"
                className="ps-input"
                value={resolved.unitCards.position}
                onChange={e => patchWidget('unitCards', { position: e.target.value })}
              >
                {HUD_LAYOUT_OPTIONS.unitCardPositions.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="ps-hud-check-group">
              <label className="ps-hud-check">
                <input
                  type="checkbox"
                  checked={resolved.unitCards.showSp !== false}
                  onChange={e => patchWidget('unitCards', { showSp: e.target.checked })}
                />
                <span>Show SP / MP Bar</span>
              </label>
              <label className="ps-hud-check">
                <input
                  type="checkbox"
                  checked={resolved.unitCards.showStamina !== false}
                  onChange={e => patchWidget('unitCards', { showStamina: e.target.checked })}
                />
                <span>Show Stamina / ATB</span>
              </label>
              <label className="ps-hud-check">
                <input
                  type="checkbox"
                  checked={Boolean(resolved.unitCards.compact)}
                  onChange={e => patchWidget('unitCards', { compact: e.target.checked })}
                />
                <span>Compact Unit Cards</span>
              </label>
            </div>
          </div>

          <div className="ps-hud-layout-card">
            <div className="ps-hud-layout-card-title">Dialogue &amp; Choice Box</div>
            <div className="ps-hud-grid-2">
              <label className="ps-hud-field">
                <span>Position</span>
                <select
                  aria-label="Dialogue Position"
                  className="ps-input"
                  value={resolved.dialogue.position}
                  onChange={e => patchWidget('dialogue', { position: e.target.value })}
                >
                  {HUD_LAYOUT_OPTIONS.dialoguePositions.map(o => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ps-hud-field">
                <span>Max Width (px)</span>
                <Input
                  size="sm"
                  type="number"
                  value={String(resolved.dialogue.maxWidth)}
                  onChange={v =>
                    patchWidget('dialogue', {
                      maxWidth: Math.min(1100, Math.max(360, Number(v) || 700)),
                    })
                  }
                />
              </label>
            </div>
            <div className="ps-hud-check-group">
              <label className="ps-hud-check">
                <input
                  type="checkbox"
                  checked={resolved.dialogue.showPortrait !== false}
                  onChange={e => patchWidget('dialogue', { showPortrait: e.target.checked })}
                />
                <span>Show Character Portrait</span>
              </label>
              <label className="ps-hud-check">
                <input
                  type="checkbox"
                  checked={resolved.dialogue.showContinueHint !== false}
                  onChange={e => patchWidget('dialogue', { showContinueHint: e.target.checked })}
                />
                <span>Show Continue Prompt</span>
              </label>
            </div>
          </div>

          <div className="ps-hud-layout-card">
            <div className="ps-hud-layout-card-title">Turn Order Ribbon</div>
            <label className="ps-hud-check" style={{ marginBottom: 6 }}>
              <input
                type="checkbox"
                checked={resolved.turnOrder.visible !== false}
                onChange={e => patchWidget('turnOrder', { visible: e.target.checked })}
              />
              <span>Show Turn Order Ribbon</span>
            </label>
            <label className="ps-hud-field">
              <span>Screen Anchor</span>
              <select
                aria-label="Turn Order Position"
                className="ps-input"
                value={resolved.turnOrder.position}
                onChange={e => patchWidget('turnOrder', { position: e.target.value })}
              >
                {HUD_LAYOUT_OPTIONS.turnOrderPositions.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ps-hud-layout-card">
            <div className="ps-hud-layout-card-title">Prompts, Timer &amp; Controls Legend</div>
            <div className="ps-hud-grid-2">
              <label className="ps-hud-field">
                <span>Interact Prompt</span>
                <select
                  aria-label="Interaction Prompt Position"
                  className="ps-input"
                  value={resolved.prompt.position}
                  onChange={e => patchWidget('prompt', { position: e.target.value })}
                >
                  {HUD_LAYOUT_OPTIONS.promptPositions.map(o => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ps-hud-field">
                <span>Timer Pill</span>
                <select
                  aria-label="Timer Position"
                  className="ps-input"
                  value={resolved.timer.position}
                  onChange={e => patchWidget('timer', { position: e.target.value })}
                >
                  {HUD_LAYOUT_OPTIONS.timerPositions.map(o => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="ps-hud-grid-2" style={{ marginTop: 6, alignItems: 'center' }}>
              <label className="ps-hud-check">
                <input
                  type="checkbox"
                  checked={resolved.controlsHint.visible !== false}
                  onChange={e => patchWidget('controlsHint', { visible: e.target.checked })}
                />
                <span>Show Controls Legend</span>
              </label>
              <select
                aria-label="Controls Legend Position"
                className="ps-input"
                value={resolved.controlsHint.position}
                onChange={e => patchWidget('controlsHint', { position: e.target.value })}
              >
                {HUD_LAYOUT_OPTIONS.controlsHintPositions.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Per-Zone Theme Overrides</div>
        <div className="ps-hud-zone-help">
          Assign distinct presets per map or trigger <code>pixos.set_hud_theme(preset)</code>{' '}
          cleanly on zone entry.
        </div>
        {zoneIds.length === 0 ? (
          <div className="ps-hud-empty">No maps listed in manifest. Add a zone ID below.</div>
        ) : (
          <div className="ps-hud-zone-list">
            {zoneIds.map(zId => {
              const rawVal = resolved.zoneThemes?.[zId];
              const strVal = typeof rawVal === 'string' ? rawVal : rawVal?.preset || '';
              return (
                <div key={zId} className="ps-hud-zone-row">
                  <span className="ps-hud-zone-id">{zId}</span>
                  <select
                    className="ps-input"
                    value={strVal}
                    onChange={e => setZoneTheme(zId, e.target.value)}
                  >
                    <option value="">Default Manifest Theme</option>
                    {Object.values(HUD_THEME_PRESETS).map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  {onPreviewZoneTheme && (
                    <Button
                      size="xs"
                      appearance="subtle"
                      onClick={() => onPreviewZoneTheme(strVal || null, zId)}
                    >
                      Preview
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="ps-hud-zone-add">
          <Input
            size="sm"
            placeholder="Custom zone id (e.g. fire_cavern)"
            value={newZoneId}
            onChange={setNewZoneId}
          />
          <Button size="sm" appearance="subtle" onClick={addCustomZone}>
            + Add Zone
          </Button>
        </div>
      </div>
    </div>
  );
}

HudLayoutPanel.propTypes = {
  layout: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  availableMaps: PropTypes.array,
  onPreviewZoneTheme: PropTypes.func,
};
