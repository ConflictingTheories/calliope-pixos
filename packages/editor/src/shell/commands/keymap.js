/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – KeymapRegistry
 * The single keyboard dispatcher for the editor.  Tools
 * register shortcuts here instead of attaching ad-hoc global
 * keydown listeners.  One listener is installed by the shell;
 * everything else is data.
 */

/**
 * Normalize a KeyboardEvent into a canonical chord string, e.g.
 * "ctrl+shift+z", "meta+s", "Escape", "delete".
 * @param {KeyboardEvent} event
 * @returns {string}
 */
export function chordOf(event) {
  const parts = [];
  if (event.ctrlKey) parts.push('ctrl');
  if (event.metaKey) parts.push('meta');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  let key = event.key;
  if (key === ' ') key = 'space';
  // Always lowercase: parseShortcut() lowercases declared shortcuts, so
  // multi-char keys like Tab/Escape must match case-insensitively too.
  key = key.toLowerCase();
  parts.push(key);
  return parts.join('+');
}

/**
 * Parse a declared shortcut ("ctrl+s", "meta+shift+z", "Escape")
 * into a canonical chord string.
 * @param {string} shortcut
 * @returns {string}
 */
export function parseShortcut(shortcut) {
  return shortcut
    .split('+')
    .map(p => {
      const t = p.trim().toLowerCase();
      if (t === 'cmd' || t === 'command') return 'meta';
      if (t === 'mod') return 'ctrl';
      if (t === ' ') return 'space';
      return t;
    })
    .join('+');
}

/**
 * Detect macOS/iOS platforms for rendering native modifier glyphs (⌘, ⇧, ⌥).
 * @returns {boolean}
 */
export function isMacPlatform() {
  if (typeof navigator === 'undefined') return false;
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/**
 * Format a shortcut label (e.g. "Ctrl+Shift+Z", "Ctrl+S") for the active OS.
 * Returns macOS glyphs ("⇧⌘Z", "⌘S") on Apple platforms and standard
 * "Ctrl+..." strings elsewhere.
 * @param {string} shortcut
 * @param {boolean} [mac]
 * @returns {string}
 */
export function formatShortcut(shortcut, mac = isMacPlatform()) {
  if (!shortcut || !mac) return shortcut;
  const parts = String(shortcut)
    .split('+')
    .map(p => p.trim())
    .filter(Boolean);
  let hasCtrl = false;
  let hasShift = false;
  let hasAlt = false;
  const keys = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'cmd' || lower === 'meta' || lower === 'mod') {
      hasCtrl = true;
    } else if (lower === 'shift') {
      hasShift = true;
    } else if (lower === 'alt' || lower === 'option') {
      hasAlt = true;
    } else {
      keys.push(part);
    }
  }
  return `${hasAlt ? '⌥' : ''}${hasShift ? '⇧' : ''}${hasCtrl ? '⌘' : ''}${keys.join('+')}`;
}

const INPUT_ALLOWED_GLOBAL_CHORDS = new Set([
  'ctrl+s',
  'meta+s',
  'ctrl+shift+s',
  'meta+shift+s',
  'ctrl+shift+m',
  'meta+shift+m',
  'ctrl+k',
  'meta+k',
  'ctrl+p',
  'meta+p',
  'ctrl+t',
  'meta+t',
]);

/**
 * KeymapRegistry class.
 */
export class KeymapRegistry {
  constructor() {
    /** @type {Map<string, Array<{id:string, when?:Function, run:Function}>>} */
    this.bindings = new Map();
  }

  /**
   * @param {string} id        stable binding id, e.g. 'map.brush'
   * @param {string} shortcut  e.g. 'ctrl+s', 'b', 'Escape'
   * @param {Function} run     handler(event) -> boolean|void
   * @param {{when?: (event: KeyboardEvent) => boolean,
   *          priority?: number}} [options]
   *   when: skip this binding unless it returns true for the event.
   *   priority: when several bindings share a chord, higher priority
   *     runs first (default 0 = global/shell level). A focused tool
   *     uses a positive priority so its local bindings win over shell
   *     commands while its panel has focus. Ties keep registration
   *     order, so existing bindings are unaffected.
   * @returns {Function}
   */
  register(id, shortcut, run, options = {}) {
    const chord = parseShortcut(shortcut);
    if (!this.bindings.has(chord)) this.bindings.set(chord, []);
    this.bindings.get(chord).push({ id, run, when: options.when, priority: options.priority || 0 });
    return () => this.unregister(id, chord);
  }

  /**
   * Unregisters the value.
   * @param {string} id - ID.
   * @param {*} chord - Chord.
   */
  unregister(id, chord) {
    const list = this.bindings.get(chord);
    if (!list) return;
    const i = list.findIndex(b => b.id === id);
    if (i >= 0) list.splice(i, 1);
    if (list.length === 0) this.bindings.delete(chord);
  }

  /**
   * The ONE keydown handler the shell installs.  Returns true when a
   * binding consumed the event.
   * @param {KeyboardEvent} event
   * @returns {boolean}
   */
  handleKeyDown(event) {
    const chord = chordOf(event);
    // Allow global save/command/search shortcuts inside inputs/Monaco; block typing keys.
    const t = event.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
      if (event.key !== 'Escape' && !INPUT_ALLOWED_GLOBAL_CHORDS.has(chord)) {
        return false;
      }
    }
    let list = this.bindings.get(chord);
    // On macOS, Cmd+<key> (meta+...) transparently matches ctrl+... bindings if no meta+ override exists.
    if ((!list || list.length === 0) && chord.startsWith('meta+')) {
      list = this.bindings.get(`ctrl+${chord.slice(5)}`);
    }
    if (!list) return false;
    // Higher-priority bindings run first (e.g. a focused tool over a
    // global shell command). Array.prototype.sort is stable, so ties
    // keep registration order and existing behavior is unchanged.
    const ordered = [...list].sort((a, b) => (b.priority || 0) - (a.priority || 0));
    for (const b of ordered) {
      if (b.when && !b.when(event)) continue;
      const consumed = b.run(event);
      if (consumed !== false) {
        event.preventDefault();
        return true;
      }
    }
    return false;
  }

  /**
   * Human-readable list for the palette/help UI.
   */
  describe() {
    const out = [];
    for (const [chord, list] of this.bindings) {
      for (const b of list) out.push({ id: b.id, chord });
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  }
}

/** Shared singleton for the editor shell. */
export const keymap = new KeymapRegistry();
