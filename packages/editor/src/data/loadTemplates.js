let cachedTemplatesPromise = null;

/**
 * Lazily loads the starter template catalog (`templates.json`) in a separate
 * code-split chunk so embedded template assets stay out of the main shell bundle.
 * @returns {Promise<{ templates: Array<Record<string, any>>, categories: Array<Record<string, any>> }>}
 */
export function loadTemplatesData() {
  if (!cachedTemplatesPromise) {
    cachedTemplatesPromise = import('./templates.json').then(mod => mod.default || mod);
  }
  return cachedTemplatesPromise;
}

export default loadTemplatesData;
