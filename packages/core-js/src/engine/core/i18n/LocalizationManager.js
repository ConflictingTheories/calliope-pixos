/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * @param {Object} obj - OBJ.
 * @param {string} key - Key.
 * @returns {undefined}
 */
function resolveNestedKey(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
  const parts = String(key).split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

/**
 * LocalizationManager — Standard `locales/<lang>.json` string table manager
 * for dialogue, UI widgets, and `.pxc` cutscenes with `{param}` interpolation
 * and automatic fallback locale resolution.
 */
export default class LocalizationManager {
  /**
   * @param {GLEngine} [engine] - Engine.
   * @param {string} [defaultLocale] - Default locale.
   */
  constructor(engine = null, defaultLocale = 'en') {
    this.engine = engine;
    this.locale = defaultLocale;
    this.fallbackLocale = 'en';
    /** @type {Map<string, object>} */
    this.tables = new Map();
  }

  /**
   * Sets locale.
   * @param {string} lang - Lang.
   */
  setLocale(lang) {
    if (typeof lang === 'string' && lang.trim()) {
      this.locale = lang.trim();
    }
    return this.locale;
  }

  /**
   * Gets locale.
   */
  getLocale() {
    return this.locale;
  }

  /**
   * Sets fallback locale.
   * @param {string} lang - Lang.
   */
  setFallbackLocale(lang) {
    if (typeof lang === 'string' && lang.trim()) {
      this.fallbackLocale = lang.trim();
    }
    return this.fallbackLocale;
  }

  /**
   * Registers or merges a string table for `lang`.
   * @param {string} lang
   * @param {object} entries
   */
  registerTable(lang, entries = {}) {
    if (!lang || !entries || typeof entries !== 'object') return;
    const prev = this.tables.get(lang) || {};
    this.tables.set(lang, { ...prev, ...entries });
  }

  /**
   * Loads `locales/<lang>.json` (and fallback `locales/<fallback>.json` if present) from a `.pxz` zip.
   * @param {object} zip
   * @param {string} [lang=this.locale]
   * @returns {Promise<boolean>}
   */
  async loadFromZip(zip, lang = this.locale) {
    if (!zip || typeof zip.file !== 'function') return false;
    let loadedAny = false;
    const langs = lang === this.fallbackLocale ? [lang] : [this.fallbackLocale, lang];
    for (const code of langs) {
      try {
        const entry = zip.file(`locales/${code}.json`);
        if (entry && typeof entry.async === 'function') {
          const parsed = JSON.parse(await entry.async('string'));
          this.registerTable(code, parsed);
          loadedAny = true;
        }
      } catch {
        // Missing or invalid locale file; continue
      }
    }
    if (lang) this.locale = lang;

    // Fallback: load Studio Game Database table `data/localization.json` without overriding explicit locales/*.json keys
    try {
      const dbEntry = zip.file('data/localization.json');
      if (dbEntry && typeof dbEntry.async === 'function') {
        const rawDb = JSON.parse(await dbEntry.async('string'));
        const rows = Array.isArray(rawDb)
          ? rawDb
          : Array.isArray(rawDb?.localization)
            ? rawDb.localization
            : [];
        for (const row of rows) {
          const key = row?.key || row?.id;
          if (!key || typeof key !== 'string') continue;
          const map = row.strings || row.translations || null;
          if (map && typeof map === 'object') {
            for (const [code, val] of Object.entries(map)) {
              if (typeof val !== 'string' || !val) continue;
              const existing = this.tables.get(code) || {};
              if (resolveNestedKey(existing, key) === undefined) {
                this.registerTable(code, { [key]: val });
                loadedAny = true;
              }
            }
          }
        }
      }
    } catch {
      // Missing or invalid data/localization.json; ignore
    }

    return loadedAny;
  }

  /**
   * Translates a string key with optional `{param}` interpolation.
   * Falls back to `fallbackLocale`, then to `key` itself.
   * @param {string} key
   * @param {object} [params={}]
   * @returns {string}
   */
  t(key, params = {}) {
    if (key == null) return '';
    const strKey = String(key);
    const activeTable = this.tables.get(this.locale);
    let template = resolveNestedKey(activeTable, strKey);

    if (template === undefined && this.locale !== this.fallbackLocale) {
      const fallbackTable = this.tables.get(this.fallbackLocale);
      template = resolveNestedKey(fallbackTable, strKey);
    }

    if (template === undefined) {
      return strKey;
    }

    if (!params || typeof params !== 'object') return template;
    return template.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
    );
  }

  /**
   * Helper for `.pxc` or dialogue strings: if text begins with `$t:`, translates the key.
   * @param {string} text
   * @param {object} [params={}]
   * @returns {string}
   */
  resolveText(text, params = {}) {
    if (typeof text !== 'string') return '';
    if (text.startsWith('$t:')) {
      return this.t(text.slice(3).trim(), params);
    }
    return text;
  }

  /**
   * Clears the current state.
   */
  clear() {
    this.tables.clear();
  }
}
