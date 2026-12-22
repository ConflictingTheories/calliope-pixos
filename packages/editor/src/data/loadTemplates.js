let cachedIndexPromise = null;
let cachedTemplatesPromise = null;
const cachedTemplateById = new Map();

const templateModules = import.meta.glob('./templates/*.json');

/**
 * Lazily loads the lightweight template metadata index (~13 KB) without
 * pulling any embedded template assets or textures into memory.
 * @returns {Promise<{ templates: Array<Record<string, any>>, categories: Array<Record<string, any>> }>}
 */
export function loadTemplatesIndex() {
  if (!cachedIndexPromise) {
    cachedIndexPromise = import('./templates-index.json')
      .then(mod => mod.default || mod)
      .catch(err => {
        cachedIndexPromise = null;
        throw err;
      });
  }
  return cachedIndexPromise;
}

/**
 * Lazily loads a single starter template (including its `files` payload) on demand
 * from its dedicated code-split chunk (`./templates/<id>.json`).
 * Never caches failed or null lookups so HMR/network recovery works cleanly.
 * @param {string} templateId
 * @returns {Promise<Record<string, any> | null>}
 */
export function loadTemplateById(templateId) {
  if (!templateId) return Promise.resolve(null);
  if (cachedTemplateById.has(templateId)) return cachedTemplateById.get(templateId);

  const key = `./templates/${templateId}.json`;
  const loader = templateModules[key];
  if (typeof loader !== 'function') {
    return Promise.resolve(null);
  }
  const promise = loader()
    .then(mod => {
      const data = mod?.default || mod || null;
      if (!data || !data.files) {
        cachedTemplateById.delete(templateId);
        return null;
      }
      return data;
    })
    .catch(err => {
      cachedTemplateById.delete(templateId);
      throw err;
    });

  cachedTemplateById.set(templateId, promise);
  return promise;
}

/**
 * Assembles the full starter template catalog from the individual code-split
 * per-template JSON chunks (`./templates/*.json`), avoiding bundling a duplicate
 * monolithic `templates.json` chunk into the editor build.
 * @returns {Promise<{ templates: Array<Record<string, any>>, categories: Array<Record<string, any>> }>}
 */
export function loadTemplatesData() {
  if (!cachedTemplatesPromise) {
    cachedTemplatesPromise = loadTemplatesIndex()
      .then(async index => {
        const entries = index?.templates || [];
        const loaded = await Promise.all(
          entries.map(meta => loadTemplateById(meta.id).catch(() => null))
        );
        return {
          categories: index?.categories || [],
          templates: loaded.filter(Boolean),
        };
      })
      .catch(err => {
        cachedTemplatesPromise = null;
        throw err;
      });
  }
  return cachedTemplatesPromise;
}

/**
 * Returns a unified catalog combining canonical starter templates (`templates-index.json`)
 * with AI Studio prompt templates (`gameTemplates.js`), deduplicated by `id`.
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function loadUnifiedTemplates() {
  const [indexData, aiMod] = await Promise.all([
    loadTemplatesIndex(),
    import('../tools/ai-generator/services/gameTemplates.js'),
  ]);
  const byId = new Map();
  for (const t of indexData?.templates || []) {
    byId.set(t.id, { ...t, formatMode: t.formatMode || 'game', hasStarterZip: true });
  }
  for (const ai of aiMod?.GAME_TEMPLATES || []) {
    const existing = byId.get(ai.id);
    if (existing) {
      byId.set(ai.id, { ...existing, aiPrompt: ai.prompt, estimatedAssets: ai.estimatedAssets });
    } else {
      byId.set(ai.id, {
        ...aiMod.toCanonicalTemplateMeta(ai),
        description: ai.description,
        formatMode: ai.formatMode || 'game',
        hasStarterZip: false,
        aiPrompt: ai.prompt,
      });
    }
  }
  return Array.from(byId.values());
}

export default loadTemplatesData;
