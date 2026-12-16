/**
 * Migration: spritz format 1.1.0 -> 1.2.0 (SPEC-02).
 *
 * v1.2.0 deprecates the legacy console fields `consoleVersion`,
 * `supportedConsoleVersions`, and `callbacks`. This migration removes them
 * from the manifest so downstream consumers no longer see them.
 *
 * Replacements:
 *  - `consoleVersion` → `formatVersion` (already set by earlier migrations)
 *  - `supportedConsoleVersions` → declare console compatibility in the ecosystem catalog
 *  - `callbacks` → `triggers`
 *
 * Pure: never mutates its input, always returns a new object. Idempotent:
 * running it on an already-migrated document is a deep-equal no-op.
 */
export const from = '1.1.0';
export const to = '1.2.0';
export const description =
  'Remove legacy console fields (consoleVersion, supportedConsoleVersions, callbacks) deprecated in spritz format 1.2.0. Will be fully removed in 2.0.0.';

/**
 * Handles deep clone.
 * @param {*} value - Value.
 * @returns {Record<string, any>}
 */
function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Handles migrate.
 * @param {object} manifest - format 1.1.0 manifest document
 * @returns {object} migrated manifest at format 1.2.0
 */
export function migrate(manifest) {
  const out = deepClone(manifest);

  out.formatVersion = '1.2.0';

  // Preserve legacy callbacks by migrating them into triggers before stripping
  if (Array.isArray(out.callbacks) && out.callbacks.length > 0) {
    const existing = Array.isArray(out.triggers) ? [...out.triggers] : [];
    const seen = new Set(existing);
    for (const cb of out.callbacks) {
      if (typeof cb === 'string' && cb.trim() && !seen.has(cb)) {
        existing.push(cb);
        seen.add(cb);
      }
    }
    out.triggers = existing;
  }

  // Strip deprecated legacy console fields
  delete out.consoleVersion;
  delete out.supportedConsoleVersions;
  delete out.callbacks;

  return out;
}
