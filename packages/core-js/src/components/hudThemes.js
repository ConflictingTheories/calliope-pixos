/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Shared HUD & Menu Theme Engine.
 * Supports rich palette gradients, typography, spacing/padding, frame styles,
 * SVG corner ornaments, surface patterns, cursor glyphs, and portrait framing.
 */

export const DEFAULT_HUD_THEME = {
  preset: 'tactical-slate',
  fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
  titleFontFamily: "'Inter', system-ui, -apple-system, sans-serif",
  fontSize: 13,
  titleFontSize: 11,
  letterSpacing: '0.06em',
  textShadow: '0 1px 2px rgba(0, 0, 0, 0.55)',
  panelBg: 'rgba(12, 18, 30, 0.92)',
  panelBgSecondary: 'rgba(8, 12, 22, 0.96)',
  panelBorder: '#38bdf8',
  innerBorderColor: 'rgba(148, 163, 184, 0.28)',
  ornamentColor: '#fde047',
  accentColor: '#fde047',
  textColor: '#f8fafc',
  mutedTextColor: '#94a3b8',
  selectionBg: 'rgba(56, 189, 248, 0.22)',
  selectionBorder: '#38bdf8',
  dangerColor: '#ef4444',
  successColor: '#22c55e',
  hpBarColor: '#22c55e',
  mpBarColor: '#38bdf8',
  enemyBarColor: '#ef4444',
  staminaBarColor: '#eab308',
  borderRadius: 8,
  borderWidth: 2,
  panelPadding: 10,
  itemPadding: '7px 11px',
  itemGap: 3,
  backdropBlur: 8,
  shadowDepth: 'deep',
  frameStyle: 'clean',
  cornerOrnament: 'none',
  headerDecoration: 'divider',
  bgPattern: 'none',
  cursorSymbol: '▶',
  portraitStyle: 'smooth',
  portraitShape: 'rounded',
};

export const HUD_THEME_PRESETS = {
  'cobalt-filigree': {
    id: 'cobalt-filigree',
    name: 'Cobalt Filigree',
    subtitle: 'Gunmetal-cobalt lacquer, antique gold filigree & woven trim',
    ...DEFAULT_HUD_THEME,
    preset: 'cobalt-filigree',
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    titleFontFamily: "Georgia, 'Palatino Linotype', 'Book Antiqua', serif",
    fontSize: 13,
    titleFontSize: 12,
    letterSpacing: '0.08em',
    textShadow: '0 1px 3px rgba(0, 0, 0, 0.75)',
    panelBg: 'rgba(20, 29, 46, 0.94)',
    panelBgSecondary: 'rgba(10, 15, 28, 0.97)',
    panelBorder: '#60a5fa',
    innerBorderColor: '#d4af37',
    ornamentColor: '#e9c46a',
    accentColor: '#f6d365',
    textColor: '#f4f7fc',
    mutedTextColor: '#9fb4d6',
    selectionBg: 'rgba(56, 189, 248, 0.24)',
    selectionBorder: '#e9c46a',
    hpBarColor: '#34d399',
    mpBarColor: '#38bdf8',
    enemyBarColor: '#f87171',
    staminaBarColor: '#fbbf24',
    borderRadius: 6,
    borderWidth: 2,
    panelPadding: 12,
    itemPadding: '7px 12px',
    itemGap: 4,
    backdropBlur: 10,
    shadowDepth: 'deep',
    frameStyle: 'filigree',
    cornerOrnament: 'filigree',
    headerDecoration: 'flourish',
    bgPattern: 'weave',
    cursorSymbol: '◆',
    portraitStyle: 'smooth',
    portraitShape: 'rounded',
  },
  'illuminated-parchment': {
    id: 'illuminated-parchment',
    name: 'Illuminated Parchment',
    subtitle: 'Illuminated vellum, bronze ink & wax crimson accents',
    ...DEFAULT_HUD_THEME,
    preset: 'illuminated-parchment',
    fontFamily: "Georgia, 'Palatino Linotype', 'Book Antiqua', serif",
    titleFontFamily: "Georgia, 'Palatino Linotype', 'Book Antiqua', serif",
    fontSize: 14,
    titleFontSize: 12,
    letterSpacing: '0.07em',
    textShadow: '0 1px 0 rgba(255, 248, 232, 0.7)',
    panelBg: 'rgba(243, 233, 208, 0.96)',
    panelBgSecondary: 'rgba(222, 206, 171, 0.96)',
    panelBorder: '#8b6939',
    innerBorderColor: '#b79156',
    ornamentColor: '#9e2a2b',
    accentColor: '#9e2a2b',
    textColor: '#2b1e12',
    mutedTextColor: '#6b533b',
    selectionBg: 'rgba(158, 42, 43, 0.14)',
    selectionBorder: '#8b6939',
    dangerColor: '#b91c1c',
    successColor: '#15803d',
    hpBarColor: '#2e7d32',
    mpBarColor: '#1d4ed8',
    enemyBarColor: '#9e2a2b',
    staminaBarColor: '#b45309',
    borderRadius: 4,
    borderWidth: 2,
    panelPadding: 14,
    itemPadding: '7px 12px',
    itemGap: 3,
    backdropBlur: 4,
    shadowDepth: 'deep',
    frameStyle: 'royal-crest',
    cornerOrnament: 'filigree',
    headerDecoration: 'flourish',
    bgPattern: 'parchment',
    cursorSymbol: '☞',
    portraitStyle: 'smooth',
    portraitShape: 'arched',
  },
  'classic-crystal': {
    id: 'classic-crystal',
    name: 'Classic Crystal',
    subtitle: 'Classic cobalt gradient & crisp beveled crystal border',
    ...DEFAULT_HUD_THEME,
    preset: 'classic-crystal',
    fontFamily: "'Inter', system-ui, sans-serif",
    titleFontFamily: "'Inter', system-ui, sans-serif",
    fontSize: 13,
    titleFontSize: 11,
    letterSpacing: '0.05em',
    textShadow: '1px 1px 0 #04081a',
    panelBg: 'rgba(29, 62, 143, 0.95)',
    panelBgSecondary: 'rgba(7, 13, 44, 0.97)',
    panelBorder: '#e2e8f0',
    innerBorderColor: '#64748b',
    ornamentColor: '#f8fafc',
    accentColor: '#fde047',
    textColor: '#f8fafc',
    mutedTextColor: '#bfdbfe',
    selectionBg: 'rgba(255, 255, 255, 0.18)',
    selectionBorder: '#f8fafc',
    hpBarColor: '#4ade80',
    mpBarColor: '#60a5fa',
    enemyBarColor: '#fb7185',
    staminaBarColor: '#fde047',
    borderRadius: 6,
    borderWidth: 3,
    panelPadding: 10,
    itemPadding: '6px 10px',
    itemGap: 2,
    backdropBlur: 2,
    shadowDepth: 'medium',
    frameStyle: 'crystal-ridge',
    cornerOrnament: 'diamond',
    headerDecoration: 'divider',
    bgPattern: 'none',
    cursorSymbol: '▶',
    portraitStyle: 'pixelated',
    portraitShape: 'square',
  },
  'storybook-walnut': {
    id: 'storybook-walnut',
    name: 'Storybook Walnut',
    subtitle: 'Carved walnut leather, gilded botanical filigree & emerald',
    ...DEFAULT_HUD_THEME,
    preset: 'storybook-walnut',
    fontFamily: "Georgia, 'Trebuchet MS', serif",
    titleFontFamily: "Georgia, 'Palatino Linotype', serif",
    fontSize: 13,
    titleFontSize: 12,
    letterSpacing: '0.06em',
    textShadow: '0 1px 2px rgba(10, 6, 3, 0.8)',
    panelBg: 'rgba(44, 31, 22, 0.95)',
    panelBgSecondary: 'rgba(25, 17, 12, 0.97)',
    panelBorder: '#d9a441',
    innerBorderColor: '#7c5c32',
    ornamentColor: '#f3d078',
    accentColor: '#f3d078',
    textColor: '#fbf5e6',
    mutedTextColor: '#d1bfa0',
    selectionBg: 'rgba(16, 185, 129, 0.22)',
    selectionBorder: '#f3d078',
    hpBarColor: '#10b981',
    mpBarColor: '#38bdf8',
    enemyBarColor: '#f97316',
    staminaBarColor: '#f3d078',
    borderRadius: 10,
    borderWidth: 2,
    panelPadding: 12,
    itemPadding: '7px 12px',
    itemGap: 4,
    backdropBlur: 6,
    shadowDepth: 'deep',
    frameStyle: 'storybook',
    cornerOrnament: 'leaf',
    headerDecoration: 'flourish',
    bgPattern: 'lattice',
    cursorSymbol: '✦',
    portraitStyle: 'smooth',
    portraitShape: 'arched',
  },
  'obsidian-forge': {
    id: 'obsidian-forge',
    name: 'Obsidian Forge',
    subtitle: 'Smoked obsidian, forged steel rivets & crimson accents',
    ...DEFAULT_HUD_THEME,
    preset: 'obsidian-forge',
    fontFamily: "'Inter', system-ui, sans-serif",
    titleFontFamily: "Georgia, 'Times New Roman', serif",
    fontSize: 13,
    titleFontSize: 12,
    letterSpacing: '0.09em',
    textShadow: '0 2px 3px rgba(0, 0, 0, 0.85)',
    panelBg: 'rgba(24, 15, 26, 0.95)',
    panelBgSecondary: 'rgba(11, 7, 15, 0.98)',
    panelBorder: '#a89f91',
    innerBorderColor: '#991b1b',
    ornamentColor: '#f59e0b',
    accentColor: '#fbbf24',
    textColor: '#f5f2f7',
    mutedTextColor: '#b7a9c2',
    selectionBg: 'rgba(220, 38, 38, 0.24)',
    selectionBorder: '#fbbf24',
    hpBarColor: '#16a34a',
    mpBarColor: '#818cf8',
    enemyBarColor: '#dc2626',
    staminaBarColor: '#f59e0b',
    borderRadius: 4,
    borderWidth: 2,
    panelPadding: 11,
    itemPadding: '7px 11px',
    itemGap: 3,
    backdropBlur: 8,
    shadowDepth: 'deep',
    frameStyle: 'riveted',
    cornerOrnament: 'rivets',
    headerDecoration: 'ribbon',
    bgPattern: 'weave',
    cursorSymbol: '⚔',
    portraitStyle: 'smooth',
    portraitShape: 'octagonal',
  },
  'royal-velvet': {
    id: 'royal-velvet',
    name: 'Royal Velvet',
    subtitle: 'Twilight plum velvet, royal crest filigree & starlight',
    ...DEFAULT_HUD_THEME,
    preset: 'royal-velvet',
    fontFamily: "Georgia, 'Palatino Linotype', serif",
    titleFontFamily: "Georgia, 'Palatino Linotype', serif",
    fontSize: 13,
    titleFontSize: 12,
    letterSpacing: '0.07em',
    panelBg: 'rgba(36, 24, 52, 0.95)',
    panelBgSecondary: 'rgba(17, 11, 28, 0.98)',
    panelBorder: '#eab308',
    innerBorderColor: '#a855f7',
    ornamentColor: '#fde047',
    accentColor: '#fde047',
    textColor: '#faf5ff',
    mutedTextColor: '#d8b4fe',
    selectionBg: 'rgba(168, 85, 247, 0.28)',
    selectionBorder: '#fde047',
    hpBarColor: '#4ade80',
    mpBarColor: '#c084fc',
    enemyBarColor: '#fb7185',
    staminaBarColor: '#fde047',
    borderRadius: 9,
    borderWidth: 2,
    panelPadding: 12,
    itemPadding: '7px 12px',
    itemGap: 4,
    backdropBlur: 8,
    shadowDepth: 'deep',
    frameStyle: 'royal-crest',
    cornerOrnament: 'crest',
    headerDecoration: 'flourish',
    bgPattern: 'stars',
    cursorSymbol: '❖',
    portraitStyle: 'smooth',
    portraitShape: 'arched',
  },
  'holo-terminal': {
    id: 'holo-terminal',
    name: 'Holo Terminal',
    subtitle: 'Crisp cyan glass HUD with corner tech brackets & scanlines',
    ...DEFAULT_HUD_THEME,
    preset: 'holo-terminal',
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    titleFontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 12,
    titleFontSize: 11,
    letterSpacing: '0.08em',
    panelBg: 'rgba(6, 20, 34, 0.92)',
    panelBgSecondary: 'rgba(4, 12, 24, 0.96)',
    panelBorder: '#22d3ee',
    innerBorderColor: '#0284c7',
    ornamentColor: '#67e8f9',
    accentColor: '#67e8f9',
    textColor: '#ecfeff',
    mutedTextColor: '#7dd3fc',
    selectionBg: 'rgba(34, 211, 238, 0.22)',
    selectionBorder: '#67e8f9',
    hpBarColor: '#2dd4bf',
    mpBarColor: '#38bdf8',
    enemyBarColor: '#fb7185',
    staminaBarColor: '#facc15',
    borderRadius: 3,
    borderWidth: 1,
    panelPadding: 10,
    itemPadding: '6px 10px',
    itemGap: 3,
    backdropBlur: 10,
    shadowDepth: 'medium',
    frameStyle: 'tech-brackets',
    cornerOrnament: 'brackets',
    headerDecoration: 'underline-glow',
    bgPattern: 'scanlines',
    cursorSymbol: '◀',
    portraitStyle: 'smooth',
    portraitShape: 'octagonal',
  },
  'tactical-slate': {
    id: 'tactical-slate',
    name: 'Tactical Slate',
    subtitle: 'Clean neutral glass HUD with crisp sky-blue accents',
    ...DEFAULT_HUD_THEME,
    preset: 'tactical-slate',
  },
};

/**
 * Canonical aliases mapping audit-friendly theme IDs to the 8 curated built-in
 * HUD presets so ThemeControlsPanel remains uncluttered while supporting either name.
 */
export const HUD_THEME_PRESET_ALIASES = {
  'classic-16bit-blue': 'classic-crystal',
  'parchment-fantasy': 'illuminated-parchment',
  'scifi-terminal': 'holo-terminal',
  'minimalist-modern': 'tactical-slate',
};

/**
 * Resolves preset key.
 * @param {string} presetId - Preset ID.
 * @returns {*|null}
 */
function resolvePresetKey(presetId) {
  if (typeof presetId !== 'string') return null;
  if (HUD_THEME_PRESETS[presetId]) return presetId;
  return HUD_THEME_PRESET_ALIASES[presetId] || null;
}

export const HUD_THEME_OPTIONS = {
  frameStyles: [
    { value: 'clean', label: 'Clean Glass' },
    { value: 'double-bevel', label: 'Double Bevel' },
    { value: 'filigree', label: 'Etched Filigree' },
    { value: 'royal-crest', label: 'Royal Crest' },
    { value: 'storybook', label: 'Carved Storybook' },
    { value: 'riveted', label: 'Forged Riveted Steel' },
    { value: 'crystal-ridge', label: 'Classic Crystal Ridge' },
    { value: 'tech-brackets', label: 'Tech Holo Brackets' },
  ],
  cornerOrnaments: [
    { value: 'none', label: 'None' },
    { value: 'filigree', label: 'Gold Filigree Scrolls' },
    { value: 'diamond', label: 'Crystal Diamonds' },
    { value: 'crest', label: 'Royal Fleur-Crest' },
    { value: 'leaf', label: 'Botanical Leaf' },
    { value: 'rivets', label: 'Forged Stud Rivets' },
    { value: 'brackets', label: 'Tech Brackets' },
  ],
  headerDecorations: [
    { value: 'none', label: 'Plain' },
    { value: 'divider', label: 'Single Divider Rule' },
    { value: 'flourish', label: 'Ornamental Flourish ◆' },
    { value: 'ribbon', label: 'Banner Ribbon' },
    { value: 'underline-glow', label: 'Luminous Glow Rule' },
  ],
  bgPatterns: [
    { value: 'none', label: 'Solid / Gradient' },
    { value: 'weave', label: 'Fine Cloth Weave' },
    { value: 'parchment', label: 'Illuminated Vellum' },
    { value: 'lattice', label: 'Diamond Lattice' },
    { value: 'stars', label: 'Celestial Starlight' },
    { value: 'scanlines', label: 'Holo Scanlines' },
  ],
  cursorSymbols: ['▶', '◆', '❖', '✦', '☞', '⚔', '◀', '▸'],
  shadowDepths: [
    { value: 'flat', label: 'Flat' },
    { value: 'soft', label: 'Soft' },
    { value: 'medium', label: 'Medium' },
    { value: 'deep', label: 'Deep Dramatics' },
  ],
  portraitStyles: [
    { value: 'smooth', label: 'Smooth Watercolor' },
    { value: 'pixelated', label: 'Crisp Nearest-Neighbor Pixel' },
  ],
  portraitShapes: [
    { value: 'rounded', label: 'Rounded Frame' },
    { value: 'square', label: 'Classic Square' },
    { value: 'arched', label: 'Storybook Arch' },
    { value: 'octagonal', label: 'Cut-Corner Octagon' },
  ],
  fontStacks: [
    { label: 'Modern Sans', value: "'Inter', system-ui, -apple-system, sans-serif" },
    { label: 'Classic Serif', value: "Georgia, 'Palatino Linotype', 'Book Antiqua', serif" },
    {
      label: 'Holo Mono',
      value: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    },
    { label: 'Fantasy Humanist', value: "'Trebuchet MS', 'Gill Sans', sans-serif" },
  ],
};

/**
 * Converts the input to px.
 * @param {number} val - Val.
 * @param {string} fallback - Fallback.
 * @returns {string}
 */
function toPx(val, fallback) {
  if (val === undefined || val === null || val === '') return fallback;
  return typeof val === 'number' ? `${val}px` : String(val);
}

const SHADOW_MAP = {
  flat: 'none',
  soft: '0 4px 12px rgba(0, 0, 0, 0.35)',
  medium: '0 8px 22px rgba(0, 0, 0, 0.52)',
  deep: '0 14px 36px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
};

/**
 * Resolve a preset id string or partial theme object against defaults + matching preset.
 * @param {string|object|null|undefined} theme
 * @returns {object}
 */
export function resolveHudTheme(theme) {
  if (typeof theme === 'string') {
    const key = resolvePresetKey(theme);
    return { ...(key ? HUD_THEME_PRESETS[key] : DEFAULT_HUD_THEME) };
  }
  if (!theme || typeof theme !== 'object') {
    return { ...DEFAULT_HUD_THEME };
  }
  const key = resolvePresetKey(theme.preset);
  const presetBase = key ? HUD_THEME_PRESETS[key] : DEFAULT_HUD_THEME;
  const merged = { ...presetBase };
  for (const [k, v] of Object.entries(theme)) {
    if (v !== undefined && v !== null && v !== '') {
      merged[k] = v;
    }
  }
  if (key && !HUD_THEME_PRESETS[theme.preset]) {
    merged.preset = key;
  }
  return merged;
}

/**
 * Convert a manifest/runtime `theme` object into inline CSS custom properties.
 * Backwards compatible with sparse legacy manifest `theme` objects.
 * @param {string|object|null|undefined} theme
 * @param {{ borderImageUrl?: string|null }} [resolvedAssets]
 * @returns {Record<string, string>}
 */
export function themeToCssVars(theme, resolvedAssets = {}) {
  if (!theme || (typeof theme !== 'object' && typeof theme !== 'string')) return {};
  const t = resolveHudTheme(theme);
  const vars = {};
  vars['--pixos-font'] = t.fontFamily;
  vars['--pixos-title-font'] = t.titleFontFamily || t.fontFamily;
  vars['--pixos-font-size'] = toPx(t.fontSize, '13px');
  vars['--pixos-title-size'] = toPx(t.titleFontSize, '11px');
  vars['--pixos-letter-spacing'] = t.letterSpacing || '0.06em';
  vars['--pixos-text-shadow'] = t.textShadow || 'none';
  vars['--pixos-panel-bg'] = t.panelBg;
  vars['--pixos-panel-bg-secondary'] = t.panelBgSecondary || t.panelBg;
  vars['--pixos-panel-surface'] = t.panelBgSecondary
    ? `linear-gradient(168deg, ${t.panelBg}, ${t.panelBgSecondary})`
    : t.panelBg;
  vars['--pixos-panel-border'] = t.panelBorder;
  vars['--pixos-inner-border'] = t.innerBorderColor || t.panelBorder;
  vars['--pixos-ornament'] = t.ornamentColor || t.accentColor;
  vars['--pixos-accent'] = t.accentColor;
  vars['--pixos-text'] = t.textColor;
  vars['--pixos-text-muted'] = t.mutedTextColor;
  vars['--pixos-selection-bg'] = t.selectionBg;
  vars['--pixos-selection-border'] = t.selectionBorder || t.panelBorder;
  vars['--pixos-danger'] = t.dangerColor;
  vars['--pixos-success'] = t.successColor;
  vars['--pixos-hp-bar'] = t.hpBarColor || t.successColor;
  vars['--pixos-mp-bar'] = t.mpBarColor || '#38bdf8';
  vars['--pixos-enemy-bar'] = t.enemyBarColor || t.dangerColor;
  vars['--pixos-stamina-bar'] = t.staminaBarColor || t.accentColor;
  vars['--pixos-radius'] = toPx(t.borderRadius, '8px');
  vars['--pixos-border-width'] = toPx(t.borderWidth, '2px');
  vars['--pixos-panel-padding'] = toPx(t.panelPadding, '10px');
  vars['--pixos-item-padding'] = toPx(t.itemPadding, '7px 11px');
  vars['--pixos-item-gap'] = toPx(t.itemGap, '3px');
  vars['--pixos-blur'] = toPx(t.backdropBlur, '8px');
  vars['--pixos-shadow'] = SHADOW_MAP[t.shadowDepth] || SHADOW_MAP.deep;
  vars['--pixos-cursor-symbol'] = `'${String(t.cursorSymbol || '▶').replace(/'/g, '')} '`;
  const borderImgSrc = resolvedAssets?.borderImageUrl || t.borderImage;
  if (typeof borderImgSrc === 'string' && borderImgSrc.trim()) {
    const safeUrl = borderImgSrc.trim().replace(/["'()\\\n\r]/g, '');
    vars['--pixos-border-image'] = `url("${safeUrl}")`;
  }
  if (t.nineSlice && typeof t.nineSlice === 'object') {
    const top = Math.max(0, Number(t.nineSlice.top ?? 12) || 0);
    const right = Math.max(0, Number(t.nineSlice.right ?? top) || 0);
    const bottom = Math.max(0, Number(t.nineSlice.bottom ?? top) || 0);
    const left = Math.max(0, Number(t.nineSlice.left ?? right) || 0);
    vars['--pixos-nine-slice'] = `${top} ${right} ${bottom} ${left}`;
    vars['--pixos-nine-slice-width'] = `${top}px ${right}px ${bottom}px ${left}px`;
  }
  return vars;
}

/**
 * Return data-* attributes driving decorative CSS variants.
 * @param {string|object|null|undefined} theme
 * @returns {Record<string, string>}
 */
export function themeToDataAttrs(theme) {
  const t = resolveHudTheme(theme);
  const attrs = {
    'data-frame': t.frameStyle || 'clean',
    'data-ornament': t.cornerOrnament || 'none',
    'data-header-deco': t.headerDecoration || 'divider',
    'data-pattern': t.bgPattern || 'none',
    'data-portrait-style': t.portraitStyle || 'smooth',
    'data-portrait-shape': t.portraitShape || 'rounded',
  };
  if (typeof t.borderImage === 'string' && t.borderImage.trim()) {
    attrs['data-has-border-image'] = 'true';
  }
  return attrs;
}

/**
 * Resolve a preset or partial theme into a clean serializable manifest.theme object,
 * stripping UI gallery display metadata (`id`, `name`, `subtitle`).
 * @param {string|object|null|undefined} theme
 * @returns {object}
 */
export function stripThemePresetMeta(theme) {
  const copy = { ...resolveHudTheme(theme) };
  delete copy.id;
  delete copy.name;
  delete copy.subtitle;
  return copy;
}

export const DEFAULT_HUD_LAYOUT = {
  scale: 1,
  safeAreaPadding: 14,
  showZoneBanner: true,
  showMinimap: true,
  dialogue: {
    enabled: true,
    position: 'bottom',
    showPortrait: true,
    showContinueHint: true,
    maxWidth: 700,
    continueText: 'Press Enter / Space or click to continue',
  },
  actionMenu: { enabled: true, position: 'top-left', defaultTitle: 'MENU' },
  unitCards: {
    enabled: true,
    position: 'top-right',
    showSp: true,
    showStamina: true,
    compact: false,
    hpLabel: 'HP',
    spLabel: 'SP',
    staminaLabel: 'ST',
  },
  turnOrder: { enabled: true, visible: true, position: 'top-left', label: 'ORDER' },
  prompt: { enabled: true, position: 'bottom-center' },
  timer: { enabled: true, position: 'top-center' },
  controlsHint: { enabled: true, visible: true, position: 'bottom-left' },
  resultsCard: { enabled: true },
  zoneThemes: {},
};

export const HUD_LAYOUT_OPTIONS = {
  dialoguePositions: [
    { value: 'bottom', label: 'Bottom Center' },
    { value: 'top', label: 'Top Center' },
  ],
  actionMenuPositions: [
    { value: 'top-left', label: 'Top Left' },
    { value: 'top-right', label: 'Top Right' },
    { value: 'bottom-left', label: 'Bottom Left' },
    { value: 'bottom-right', label: 'Bottom Right' },
    { value: 'center', label: 'Center Stage' },
  ],
  unitCardPositions: [
    { value: 'top-right', label: 'Top Right' },
    { value: 'top-left', label: 'Top Left' },
    { value: 'bottom-right', label: 'Bottom Right' },
    { value: 'bottom-left', label: 'Bottom Left' },
  ],
  turnOrderPositions: [
    { value: 'top-left', label: 'Top Left' },
    { value: 'top-center', label: 'Top Center' },
    { value: 'top-right', label: 'Top Right' },
  ],
  promptPositions: [
    { value: 'bottom-center', label: 'Bottom Center' },
    { value: 'top-center', label: 'Top Center' },
  ],
  timerPositions: [
    { value: 'top-center', label: 'Top Center' },
    { value: 'top-left', label: 'Top Left' },
    { value: 'top-right', label: 'Top Right' },
  ],
  controlsHintPositions: [
    { value: 'bottom-left', label: 'Bottom Left' },
    { value: 'bottom-right', label: 'Bottom Right' },
  ],
};

/**
 * Clamps num.
 * @param {*} val - Val.
 * @param {number} min - Min.
 * @param {number} max - Max.
 * @param {string} fallback - Fallback.
 * @returns {number}
 */
function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Deep-merge a partial `manifest.hud` config over `DEFAULT_HUD_LAYOUT` and clamp bounds.
 * @param {object|null|undefined} hud
 * @returns {object}
 */
export function resolveHudLayout(hud) {
  const src = hud && typeof hud === 'object' ? hud : {};
  const controlsVisibleOverride =
    src.showControlsHint !== undefined
      ? { enabled: src.showControlsHint !== false, visible: src.showControlsHint !== false }
      : {};
  const unitCardsOverride =
    src.showPartyBar !== undefined ? { enabled: src.showPartyBar !== false } : {};
  return {
    scale: clampNum(src.scale, 0.7, 1.5, DEFAULT_HUD_LAYOUT.scale),
    safeAreaPadding: clampNum(src.safeAreaPadding, 0, 64, DEFAULT_HUD_LAYOUT.safeAreaPadding),
    showZoneBanner: src.showZoneBanner !== false,
    showMinimap: src.showMinimap !== false,
    dialogue: {
      ...DEFAULT_HUD_LAYOUT.dialogue,
      ...(src.dialogue || {}),
      maxWidth: clampNum(src.dialogue?.maxWidth, 360, 1100, DEFAULT_HUD_LAYOUT.dialogue.maxWidth),
    },
    actionMenu: {
      ...DEFAULT_HUD_LAYOUT.actionMenu,
      ...(src.actionMenu || {}),
    },
    unitCards: {
      ...DEFAULT_HUD_LAYOUT.unitCards,
      ...unitCardsOverride,
      ...(src.unitCards || {}),
    },
    turnOrder: {
      ...DEFAULT_HUD_LAYOUT.turnOrder,
      ...(src.turnOrder || {}),
    },
    prompt: {
      ...DEFAULT_HUD_LAYOUT.prompt,
      ...(src.prompt || {}),
    },
    timer: {
      ...DEFAULT_HUD_LAYOUT.timer,
      ...(src.timer || {}),
    },
    controlsHint: {
      ...DEFAULT_HUD_LAYOUT.controlsHint,
      ...controlsVisibleOverride,
      ...(src.controlsHint || {}),
    },
    resultsCard: {
      ...DEFAULT_HUD_LAYOUT.resultsCard,
      ...(src.resultsCard || {}),
    },
    zoneThemes: src.zoneThemes && typeof src.zoneThemes === 'object' ? { ...src.zoneThemes } : {},
  };
}

/**
 * Project HUD layout numeric sizing into CSS custom properties.
 * @param {object|null|undefined} hud
 * @returns {Record<string, string>}
 */
export function hudLayoutToCssVars(hud) {
  const l = resolveHudLayout(hud);
  return {
    '--pixos-hud-scale': String(l.scale),
    '--pixos-safe-pad': `${l.safeAreaPadding}px`,
    '--pixos-dialogue-max-w': `${l.dialogue.maxWidth}px`,
  };
}

/**
 * Return data-* attributes driving HUD widget anchor & compact layout variants.
 * @param {object|null|undefined} hud
 * @returns {Record<string, string>}
 */
export function hudLayoutToDataAttrs(hud) {
  const l = resolveHudLayout(hud);
  return {
    'data-pos-menu': l.actionMenu.position || 'top-left',
    'data-pos-units': l.unitCards.position || 'top-right',
    'data-pos-turn': l.turnOrder.position || 'top-left',
    'data-pos-dialogue': l.dialogue.position || 'bottom',
    'data-pos-prompt': l.prompt.position || 'bottom-center',
    'data-pos-timer': l.timer.position || 'top-center',
    'data-pos-controls': l.controlsHint.position || 'bottom-left',
    'data-units-compact': l.unitCards.compact ? 'true' : 'false',
  };
}
