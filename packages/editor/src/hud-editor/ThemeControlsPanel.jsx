/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Shared HUD Theme Controls
 * ---------------------------------------------------------------
 * Reusable controlled panel for configuring HUD presets, ornate
 * frames, corner SVG ornaments, surface patterns, color tokens,
 * HUD status bar colors, typography, and spacing/padding.
 * Used by both HudEditorTool and MenuEditor's quick UI Theme tab.
 */

import PropTypes from 'prop-types';
import {
  DEFAULT_HUD_THEME,
  HUD_THEME_OPTIONS,
  HUD_THEME_PRESETS,
  stripThemePresetMeta,
} from 'pixospritz-core/components/TacticalHudOverlay.jsx';
import { Input } from '@pixospritz/ui/studio';
import './hud-editor.css';

const DECORATION_SELECTS = [
  ['frameStyle', 'Frame Style', HUD_THEME_OPTIONS.frameStyles],
  ['cornerOrnament', 'Corner Ornament', HUD_THEME_OPTIONS.cornerOrnaments],
  ['headerDecoration', 'Header Decoration', HUD_THEME_OPTIONS.headerDecorations],
  ['bgPattern', 'Panel Texture', HUD_THEME_OPTIONS.bgPatterns],
  ['shadowDepth', 'Shadow Depth', HUD_THEME_OPTIONS.shadowDepths],
  ['portraitStyle', 'Portrait Rendering', HUD_THEME_OPTIONS.portraitStyles],
  ['portraitShape', 'Portrait Frame', HUD_THEME_OPTIONS.portraitShapes],
];

const COLOR_FIELDS = [
  ['panelBg', 'Panel Top'],
  ['panelBgSecondary', 'Panel Bottom'],
  ['panelBorder', 'Outer Border'],
  ['innerBorderColor', 'Inner Bevel'],
  ['ornamentColor', 'Ornament Ink'],
  ['accentColor', 'Accent / Title'],
  ['textColor', 'Body Text'],
  ['mutedTextColor', 'Muted Text'],
  ['selectionBg', 'Selection Fill'],
  ['selectionBorder', 'Selection Edge'],
  ['hpBarColor', 'HP Bar'],
  ['mpBarColor', 'MP / SP Bar'],
  ['enemyBarColor', 'Enemy Bar'],
  ['staminaBarColor', 'ATB / Stamina'],
  ['successColor', 'Success'],
  ['dangerColor', 'Danger'],
];

/**
 * Renders the ThemeControlsPanel component.
 * @param {{ value: Record<string, any>, onChange: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export default function ThemeControlsPanel({ value, onChange }) {
  const draft = value || DEFAULT_HUD_THEME;
  const patch = partial => onChange({ ...draft, ...partial });

  return (
    <div className="ps-hud-controls">
      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Theme Presets</div>
        <div className="ps-hud-preset-grid">
          {Object.values(HUD_THEME_PRESETS).map(preset => {
            const isActive = (draft.preset || '') === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`ps-hud-preset-card${isActive ? ' is-active' : ''}`}
                onClick={() => onChange(stripThemePresetMeta(preset))}
              >
                <div className="ps-hud-preset-swatches">
                  <span style={{ background: preset.panelBg }} />
                  <span style={{ background: preset.panelBorder }} />
                  <span style={{ background: preset.accentColor }} />
                  <span style={{ background: preset.textColor }} />
                </div>
                <div className="ps-hud-preset-name">
                  {preset.cursorSymbol} {preset.name}
                </div>
                <div className="ps-hud-preset-sub">{preset.subtitle}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Decorations &amp; Ornate Framing</div>
        <div className="ps-hud-grid-2">
          {DECORATION_SELECTS.map(([key, label, opts]) => (
            <label key={key} className="ps-hud-field">
              <span>{label}</span>
              <select
                className="ps-input"
                value={draft[key] || opts[0].value}
                onChange={e => patch({ [key]: e.target.value })}
              >
                {opts.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <div className="ps-hud-field">
            <span>Selection Cursor</span>
            <div className="ps-hud-chip-row">
              {HUD_THEME_OPTIONS.cursorSymbols.map(sym => (
                <button
                  key={sym}
                  type="button"
                  className={`ps-hud-chip${draft.cursorSymbol === sym ? ' is-active' : ''}`}
                  onClick={() => patch({ cursorSymbol: sym })}
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Colors, Gradients &amp; HUD Bars</div>
        <div className="ps-hud-grid-3">
          {COLOR_FIELDS.map(([key, label]) => (
            <label key={key} className="ps-hud-color-field">
              <span>{label}</span>
              <div className="ps-hud-color-input-row">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(draft[key] || '') ? draft[key] : '#38bdf8'}
                  onChange={e => patch({ [key]: e.target.value })}
                />
                <Input
                  size="sm"
                  value={draft[key] || ''}
                  onChange={e => patch({ [key]: e.target.value })}
                />
              </div>
            </label>
          ))}
        </div>
      </div>

      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Typography</div>
        <div className="ps-hud-chip-row" style={{ marginBottom: 8 }}>
          {HUD_THEME_OPTIONS.fontStacks.map(fs => (
            <button
              key={fs.label}
              type="button"
              className={`ps-hud-chip${draft.fontFamily === fs.value ? ' is-active' : ''}`}
              onClick={() => patch({ fontFamily: fs.value, titleFontFamily: fs.value })}
            >
              {fs.label}
            </button>
          ))}
        </div>
        <div className="ps-hud-grid-2">
          <label className="ps-hud-field">
            <span>Body Font Family</span>
            <Input
              size="sm"
              value={draft.fontFamily || ''}
              onChange={e => patch({ fontFamily: e.target.value })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Header Title Font Family</span>
            <Input
              size="sm"
              value={draft.titleFontFamily || ''}
              onChange={e => patch({ titleFontFamily: e.target.value })}
            />
          </label>
        </div>
        <div className="ps-hud-grid-3" style={{ marginTop: 8 }}>
          <label className="ps-hud-field">
            <span>Body Size (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(parseFloat(draft.fontSize ?? 13) || 13)}
              onChange={e => patch({ fontSize: Number(e.target.value) || 13 })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Title Size (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(parseFloat(draft.titleFontSize ?? 11) || 11)}
              onChange={e => patch({ titleFontSize: Number(e.target.value) || 11 })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Title Tracking</span>
            <Input
              size="sm"
              value={draft.letterSpacing || '0.06em'}
              onChange={e => patch({ letterSpacing: e.target.value })}
            />
          </label>
        </div>
      </div>

      <div className="ps-hud-section">
        <div className="ps-hud-section-title">Spacing, Padding &amp; Borders</div>
        <div className="ps-hud-grid-3">
          <label className="ps-hud-field">
            <span>Panel Padding (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(parseFloat(draft.panelPadding ?? 10) || 10)}
              onChange={e => patch({ panelPadding: Math.max(2, Number(e.target.value) || 0) })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Item Padding</span>
            <Input
              size="sm"
              value={String(draft.itemPadding || '7px 11px')}
              onChange={e => patch({ itemPadding: e.target.value })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Item Gap (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(parseFloat(draft.itemGap ?? 3) || 0)}
              onChange={e => patch({ itemGap: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Border Width (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(parseFloat(draft.borderWidth ?? 2) || 0)}
              onChange={e => patch({ borderWidth: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Border Radius (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(draft.borderRadius ?? 8)}
              onChange={e => patch({ borderRadius: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className="ps-hud-field">
            <span>Backdrop Blur (px)</span>
            <Input
              size="sm"
              type="number"
              value={String(draft.backdropBlur ?? 8)}
              onChange={e => patch({ backdropBlur: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
        </div>
      </div>

      <div className="ps-hud-section">
        <div className="ps-hud-section-title">
          9-Slice Frame, Cursor Sprite &amp; UI SFX (ui/theme.json)
        </div>
        <div className="ps-hud-grid-2">
          <label className="ps-hud-field">
            <span>9-Slice Border Image Path</span>
            <Input
              size="sm"
              placeholder="ui/frames/window_9slice.png"
              value={draft.borderImage || ''}
              onChange={e => patch({ borderImage: e.target.value })}
            />
          </label>
          <label className="ps-hud-field">
            <span>9-Slice Insets (px: top / side)</span>
            <Input
              size="sm"
              type="number"
              value={String(draft.nineSlice?.top ?? 12)}
              onChange={e => {
                const n = Math.max(0, Number(e.target.value) || 0);
                patch({ nineSlice: { top: n, right: n, bottom: n, left: n } });
              }}
            />
          </label>
          <label className="ps-hud-field">
            <span>Cursor Sprite Path</span>
            <Input
              size="sm"
              placeholder="ui/cursor.png"
              value={draft.cursorSprite || ''}
              onChange={e => patch({ cursorSprite: e.target.value })}
            />
          </label>
          <label className="ps-hud-field">
            <span>UI Move SFX</span>
            <Input
              size="sm"
              placeholder="audio/sfx/ui_move.ogg"
              value={draft.sfx?.move || ''}
              onChange={e => patch({ sfx: { ...(draft.sfx || {}), move: e.target.value } })}
            />
          </label>
          <label className="ps-hud-field">
            <span>UI Confirm SFX</span>
            <Input
              size="sm"
              placeholder="audio/sfx/ui_confirm.ogg"
              value={draft.sfx?.confirm || ''}
              onChange={e => patch({ sfx: { ...(draft.sfx || {}), confirm: e.target.value } })}
            />
          </label>
          <label className="ps-hud-field">
            <span>UI Cancel SFX</span>
            <Input
              size="sm"
              placeholder="audio/sfx/ui_cancel.ogg"
              value={draft.sfx?.cancel || ''}
              onChange={e => patch({ sfx: { ...(draft.sfx || {}), cancel: e.target.value } })}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

ThemeControlsPanel.propTypes = {
  value: PropTypes.object,
  onChange: PropTypes.func.isRequired,
};
