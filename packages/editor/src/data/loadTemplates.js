let cachedIndexPromise = null;
let cachedTemplatesPromise = null;
const cachedTemplateById = new Map();

const templateModules =
  typeof import.meta !== 'undefined' && typeof import.meta.glob === 'function'
    ? import.meta.glob('./templates/*.json')
    : {};

/**
 * Lazily loads the lightweight template metadata index (~4 KB) without
 * pulling any embedded template assets or textures into memory.
 * @returns {Promise<{ templates: Array<Record<string, any>>, categories: Array<Record<string, any>> }>}
 */
export function loadTemplatesIndex() {
  if (!cachedIndexPromise) {
    cachedIndexPromise = import('./templates-index.json').then(mod => mod.default || mod);
  }
  return cachedIndexPromise;
}

/**
 * Lazily loads a single starter template (including its `files` payload) on demand
 * from its dedicated code-split chunk (`./templates/<id>.json`).
 * @param {string} templateId
 * @returns {Promise<Record<string, any> | null>}
 */
export function loadTemplateById(templateId) {
  if (!templateId) return Promise.resolve(null);
  if (cachedTemplateById.has(templateId)) return cachedTemplateById.get(templateId);

  const key = `./templates/${templateId}.json`;
  const loader = templateModules[key];
  const promise = loader
    ? loader().then(mod => mod.default || mod)
    : loadTemplatesData().then(
        data => (data?.templates || []).find(t => t.id === templateId) || null
      );

  cachedTemplateById.set(templateId, promise);
  return promise;
}

/**
 * Lazily loads the full starter template catalog (`templates.json`) in a separate
 * code-split chunk for backward compatibility. Prefer `loadTemplatesIndex()` +
 * `loadTemplateById(id)` to avoid downloading unused templates.
 * @returns {Promise<{ templates: Array<Record<string, any>>, categories: Array<Record<string, any>> }>}
 */
export function loadTemplatesData() {
  if (!cachedTemplatesPromise) {
    cachedTemplatesPromise = import('./templates.json').then(mod => mod.default || mod);
  }
  return cachedTemplatesPromise;
}

export default loadTemplatesData;
