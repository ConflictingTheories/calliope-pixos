/**
 * Pure mobile touch keymap & overloaded hotkey resolver.
 * Maps the game's canonical pad actions onto the main touch controller AND
 * surfaces any extra / overloaded keyboard bindings (e.g., `[1] Cottage`,
 * `[V] DOF Bokeh`, `[H] Flask`, `[Shift] Roll`) inside a mobile hotkey tray.
 */

const MOVEMENT_KEYS = new Set([
  'w',
  'a',
  's',
  'd',
  'wasd',
  'up',
  'down',
  'left',
  'right',
  'arrow',
  'arrows',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
]);

const SKIP_ACTIONS = new Set([
  'move_up',
  'move_down',
  'move_left',
  'move_right',
  'select',
  'select_right',
  'camera_pan_left',
  'camera_pan_right',
  'camera_pan_up',
  'camera_pan_down',
  'chat',
]);

const KEY_DISPLAY_NAMES = {
  ' ': 'SPC',
  space: 'SPC',
  escape: 'ESC',
  esc: 'ESC',
  enter: 'ENT',
  return: 'ENT',
  shift: 'SHF',
  tab: 'TAB',
  control: 'CTL',
  ctrl: 'CTL',
  alt: 'ALT',
};

function normalizeKeyToken(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s === ' ' || s.toLowerCase() === 'space' || s.toLowerCase() === 'spacebar') return 'space';
  if (s.toLowerCase() === 'esc' || s.toLowerCase() === 'escape') return 'escape';
  if (s.toLowerCase() === 'return' || s.toLowerCase() === 'enter') return 'enter';
  if (
    s.toLowerCase() === 'shift' ||
    s.toLowerCase() === 'shiftleft' ||
    s.toLowerCase() === 'shiftright'
  ) {
    return 'shift';
  }
  if (/^key([a-z])$/i.test(s)) return s.slice(3).toLowerCase();
  if (/^digit([0-9])$/i.test(s)) return s.slice(5);
  return s.toLowerCase();
}

function formatKeyBadge(normKey) {
  if (!normKey) return '';
  if (KEY_DISPLAY_NAMES[normKey]) return KEY_DISPLAY_NAMES[normKey];
  return normKey.length === 1 ? normKey.toUpperCase() : normKey.slice(0, 4).toUpperCase();
}

function formatActionLabel(actionId) {
  return String(actionId || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function cleanLabel(raw, fallback = '') {
  const txt = String(raw || '')
    .replace(/^\d+\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!txt) return fallback;
  return txt.length > 18 ? `${txt.slice(0, 17).trim()}…` : txt;
}

function isValidHotkeyToken(token) {
  if (!token) return false;
  if (MOVEMENT_KEYS.has(token)) return false;
  if (token.length === 1 && /^[a-z0-9]$/i.test(token)) return true;
  if (['space', 'shift', 'tab', 'escape', 'enter'].includes(token)) return true;
  if (/^f([1-9]|1[0-2])$/i.test(token)) return true;
  return false;
}

/**
 * Parse descriptive `manifest.controls` strings shipped by PixoSpritz demos into
 * structured hotkey descriptors (e.g. `"V (DOF Bokeh) · T (Slow-Mo) · 1 Cottage · 2 Market"`).
 */
function extractDescriptiveHotkeys(controlsObj, mainPadKeys, mainPadActions) {
  const out = [];
  if (!controlsObj || typeof controlsObj !== 'object') return out;

  const pushKey = (rawKey, label, category, pin = false) => {
    const token = normalizeKeyToken(rawKey);
    if (!isValidHotkeyToken(token)) return;
    if (mainPadKeys.has(token)) return;
    out.push({
      id: `auto:${token}`,
      key: token,
      keyBadge: formatKeyBadge(token),
      action: `key:${token}`,
      label: cleanLabel(label, formatKeyBadge(token)),
      category: category || 'Extra',
      pin: Boolean(pin),
    });
  };

  for (const [category, val] of Object.entries(controlsObj)) {
    const catLower = category.toLowerCase();
    if (
      [
        'touch',
        'gamepad',
        'mouse',
        'keyboard',
        'movementmode',
        'deadzone',
        'rightstickcamera',
      ].includes(catLower)
    ) {
      continue;
    }
    if (typeof val !== 'string') continue;
    if (mainPadActions.has(catLower)) continue;

    // Split on middle-dot / pipe separators
    const segments = val
      .split(/[·|;]+/)
      .map(s => s.trim())
      .filter(Boolean);
    for (const seg of segments) {
      // Ignore pure mouse instructions like "Click Tile (Construct)" or pure WASD/Arrow segments
      if (/^(click|drag|scroll|mouse|wasd|arrows?)\b/i.test(seg) && !/\b[0-9]\b/.test(seg)) {
        continue;
      }

      // Pattern A: "1 / 2 / 3 (Jump Act)" or "Q / E (Orbit Yaw)"
      const multiKeyParen = seg.match(/^([A-Za-z0-9]+(?:\s*\/\s*[A-Za-z0-9]+)+)\s*\(([^)]+)\)$/);
      if (multiKeyParen) {
        const keys = multiKeyParen[1]
          .split('/')
          .map(k => k.trim())
          .filter(Boolean);
        const desc = multiKeyParen[2].trim();
        for (const k of keys) {
          const isNumeric = /^\d$/.test(k);
          const lbl = isNumeric
            ? `${desc.replace(/^jump\s+/i, '')} ${k}`.trim()
            : `${desc} ${k}`.trim();
          pushKey(k, lbl, formatActionLabel(category));
        }
        continue;
      }

      // Pattern B: "V (DOF Bokeh)" or "Space (Replay)" or "Shift (Dodge Roll)"
      const singleKeyParen = seg.match(/^([A-Za-z0-9]+)\s*\(([^)]+)\)$/);
      if (singleKeyParen) {
        pushKey(singleKeyParen[1], singleKeyParen[2], formatActionLabel(category));
        continue;
      }

      // Pattern C: "1 Cottage", "2 Market", "3 Windmill"
      const keyLabelPair = seg.match(
        /^([0-9]|[A-Za-z]|Space|Shift|Tab|Esc|Enter)\s+([A-Za-z].*)$/i
      );
      if (keyLabelPair) {
        pushKey(keyLabelPair[1], keyLabelPair[2], formatActionLabel(category));
        continue;
      }

      // Pattern D: bare slash list like "J / F" or "Esc / M"
      const bareSlash = seg.match(/^([A-Za-z0-9]+(?:\s*\/\s*[A-Za-z0-9]+)*)$/);
      if (bareSlash) {
        const keys = bareSlash[1]
          .split('/')
          .map(k => k.trim())
          .filter(Boolean);
        for (const k of keys) {
          pushKey(k, formatActionLabel(category), formatActionLabel(category));
        }
      }
    }
  }

  return out;
}

/**
 * Resolves the mobile hotkey list (explicit author hotkeys + non-pad keyboard bindings +
 * auto-extracted demo controls) deduplicated by normalized key, capped at `maxHotkeys`.
 *
 * @param {object} params
 * @param {object|null} [params.manifest]
 * @param {object|null} [params.touchConfig]
 * @param {object|null} [params.inputConfig]
 * @param {Array<{action?: string}>} [params.mainButtons]
 * @param {number} [params.maxHotkeys=16]
 * @returns {{ hotkeys: Array<object>, pinnedHotkeys: Array<object>, extraHotkeys: Array<object> }}
 */
export function resolveTouchKeymap({
  manifest = null,
  touchConfig = null,
  inputConfig = null,
  mainButtons = [],
  maxHotkeys = 16,
} = {}) {
  const cfg = touchConfig && typeof touchConfig === 'object' ? touchConfig : {};
  const manifestControls =
    manifest?.controls && typeof manifest.controls === 'object' ? manifest.controls : null;

  const mainPadActions = new Set(
    mainButtons.map(b => String(b?.action || '').toLowerCase()).filter(Boolean)
  );
  const mainPadKeys = new Set();

  // Record keys already bound to main pad actions via inputConfig or manifest.controls.keyboard
  const kbMap = {
    ...(inputConfig?.keyboard && typeof inputConfig.keyboard === 'object'
      ? inputConfig.keyboard
      : {}),
    ...(manifestControls?.keyboard && typeof manifestControls.keyboard === 'object'
      ? manifestControls.keyboard
      : {}),
  };
  for (const act of mainPadActions) {
    const raw = kbMap[act];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const k of list) {
      const tok = normalizeKeyToken(k);
      if (tok) mainPadKeys.add(tok);
    }
  }

  const seenKeys = new Set();
  const seenActions = new Set();
  const collected = [];

  const addEntry = entry => {
    if (!entry || collected.length >= maxHotkeys) return;
    const rawAction = String(entry.action || '').trim();
    const keyTok = normalizeKeyToken(
      entry.key || (rawAction.startsWith('key:') ? rawAction.slice(4) : '')
    );
    const finalAction = rawAction || (keyTok ? `key:${keyTok}` : '');
    if (!finalAction) return;
    if (keyTok && seenKeys.has(keyTok)) return;
    if (seenActions.has(finalAction) && !keyTok) return;
    if (keyTok) seenKeys.add(keyTok);
    seenActions.add(finalAction);
    collected.push({
      id: entry.id || `${finalAction}:${keyTok}`,
      key: keyTok || null,
      keyBadge: entry.keyBadge || formatKeyBadge(keyTok) || finalAction.slice(0, 3).toUpperCase(),
      action: finalAction,
      label: cleanLabel(entry.label, formatKeyBadge(keyTok) || formatActionLabel(finalAction)),
      category: entry.category || 'Hotkeys',
      pin: Boolean(entry.pin),
    });
  };

  // Priority 1: Author-declared touch hotkeys
  if (Array.isArray(cfg.hotkeys)) {
    for (const hk of cfg.hotkeys) {
      if (!hk || typeof hk !== 'object') continue;
      addEntry({
        id: hk.id,
        key: hk.key,
        action: hk.action,
        label: hk.label,
        category: hk.category || 'Custom',
        pin: hk.pin,
      });
    }
  }

  // Priority 2: Structured keyboard bindings not covered by movement or main pad buttons
  const structuredKb =
    manifestControls?.keyboard && typeof manifestControls.keyboard === 'object'
      ? manifestControls.keyboard
      : null;
  if (structuredKb) {
    for (const [act, rawKey] of Object.entries(structuredKb)) {
      if (SKIP_ACTIONS.has(act) || mainPadActions.has(act.toLowerCase())) continue;
      const firstKey = Array.isArray(rawKey) ? rawKey[0] : rawKey;
      const token = normalizeKeyToken(firstKey);
      if (!isValidHotkeyToken(token) || mainPadKeys.has(token)) continue;
      addEntry({
        id: `kb:${act}`,
        key: token,
        action: act,
        label: formatActionLabel(act),
        category: 'Actions',
      });
    }
  }

  // Priority 3: Auto-extracted hotkeys from descriptive demo manifest.controls strings
  for (const hk of extractDescriptiveHotkeys(manifestControls, mainPadKeys, mainPadActions)) {
    addEntry(hk);
  }

  const pinnedHotkeys = collected.filter(h => h.pin).slice(0, 3);
  return {
    hotkeys: collected,
    pinnedHotkeys,
    extraHotkeys: collected,
  };
}
