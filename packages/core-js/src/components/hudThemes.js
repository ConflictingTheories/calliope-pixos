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
  'balamb-ivalice': {
    id: 'balamb-ivalice',
    name: 'Ivalice × Balamb',
    subtitle: 'Gunmetal-cobalt lacquer, antique gold filigree & woven trim',
    ...DEFAULT_HUD_THEME,
    preset: 'balamb-ivalice',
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
  'ivalice-parchment': {
    id: 'ivalice-parchment',
    name: 'Ivalice Parchment',
    subtitle: 'FFT / FFXII illuminated vellum, bronze ink & wax crimson',
    ...DEFAULT_HUD_THEME,
    preset: 'ivalice-parchment',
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
    subtitle: 'FF7 / FF8 / Pixel Remaster cobalt gradient & crystal bevel',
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
  'legend-of-mana': {
    id: 'legend-of-mana',
    name: 'Storybook Mana',
    subtitle: 'Carved walnut leather, gilded botanical filigree & emerald',
    ...DEFAULT_HUD_THEME,
    preset: 'legend-of-mana',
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
  'dragoon-obsidian': {
    id: 'dragoon-obsidian',
    name: 'Dragoon Citadel',
    subtitle: 'Legend of Dragoon smoked obsidian, forged rivets & crimson',
    ...DEFAULT_HUD_THEME,
    preset: 'dragoon-obsidian',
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
  'alexandria-royal': {
    id: 'alexandria-royal',
    name: 'Alexandria Velvet',
    subtitle: 'FF9 twilight plum velvet, royal crest filigree & starlight',
    ...DEFAULT_HUD_THEME,
    preset: 'alexandria-royal',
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
  'seed-terminal': {
    id: 'seed-terminal',
    name: 'SeeD Holo Terminal',
    subtitle: 'Crisp cyan tactical HUD with corner tech brackets & scanlines',
    ...DEFAULT_HUD_THEME,
    preset: 'seed-terminal',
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
    { value: 'leaf', label: 'Botanical Mana Leaf' },
    { value: 'rivets', label: 'Forged Stud Rivets' },
    { value: 'brackets', label: 'Tactical Tech Brackets' },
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
    return { ...(HUD_THEME_PRESETS[theme] || DEFAULT_HUD_THEME) };
  }
  if (!theme || typeof theme !== 'object') {
    return { ...DEFAULT_HUD_THEME };
  }
  const presetBase =
    theme.preset && HUD_THEME_PRESETS[theme.preset]
      ? HUD_THEME_PRESETS[theme.preset]
      : DEFAULT_HUD_THEME;
  const merged = { ...presetBase };
  for (const [k, v] of Object.entries(theme)) {
    if (v !== undefined && v !== null && v !== '') {
      merged[k] = v;
    }
  }
  return merged;
}

/**
 * Convert a manifest/runtime `theme` object into inline CSS custom properties.
 * Backwards compatible with sparse legacy manifest `theme` objects.
 * @param {string|object|null|undefined} theme
 * @returns {Record<string, string>}
 */
export function themeToCssVars(theme) {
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
  return vars;
}

/**
 * Return data-* attributes driving decorative CSS variants.
 * @param {string|object|null|undefined} theme
 * @returns {Record<string, string>}
 */
export function themeToDataAttrs(theme) {
  const t = resolveHudTheme(theme);
  return {
    'data-frame': t.frameStyle || 'clean',
    'data-ornament': t.cornerOrnament || 'none',
    'data-header-deco': t.headerDecoration || 'divider',
    'data-pattern': t.bgPattern || 'none',
    'data-portrait-style': t.portraitStyle || 'smooth',
    'data-portrait-shape': t.portraitShape || 'rounded',
  };
}
