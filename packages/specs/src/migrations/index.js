/**
 * PixoSpritz migration runner
 *
 * Clean-break baseline at Spritz format v1.2.0: pre-1.2.0 manifests are no
 * longer auto-migrated and are rejected with an explicit error. New additive
 * migrations (1.2.0 -> 1.3.0+) append to `MIGRATIONS`.
 *
 * Idempotence: running the runner on an already-current document is a
 * no-op — verified by deep-equality in the test suite.
 */

/** Ordered migration chain. New migrations (1.2.0+) append here. */
export const MIGRATIONS = [];

/** Minimum format version supported by this clean-break release. */
export const MIN_SUPPORTED_FORMAT_VERSION = '1.2.0';

/** Highest format version this runner knows how to produce. */
export const LATEST_FORMAT_VERSION =
  MIGRATIONS.length > 0 ? MIGRATIONS[MIGRATIONS.length - 1].to : MIN_SUPPORTED_FORMAT_VERSION;

/**
 * @param {Record<string, any>} manifest - Manifest.
 * @returns {string|null}
 */
function currentVersion(manifest) {
  return manifest && typeof manifest.formatVersion === 'string' ? manifest.formatVersion : null;
}

/**
 * @param {string} a - A.
 * @param {string} b - B.
 * @returns {number}
 */
function compareSemver(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

/**
 * Migrate a manifest document to the target format version.
 * Rejects missing or pre-1.2.0 legacy format versions.
 * @param {object} manifest - manifest document (not mutated)
 * @param {object} [opts] - { targetVersion?: string }
 * @returns {{ manifest: object, applied: string[], from: string, to: string }}
 * @throws {Error} on missing/legacy source version, missing chain link, or
 *   a target newer than LATEST_FORMAT_VERSION.
 */
export function migrateManifest(manifest, opts = {}) {
  const target = opts.targetVersion || LATEST_FORMAT_VERSION;
  if (compareSemver(target, LATEST_FORMAT_VERSION) > 0) {
    throw new Error(
      `Cannot migrate to ${target}: latest known format version is ${LATEST_FORMAT_VERSION}`
    );
  }

  let doc = JSON.parse(JSON.stringify(manifest));
  const from = currentVersion(doc);
  if (!from || !/^\d+\.\d+\.\d+$/.test(from)) {
    throw new Error(
      `Unsupported legacy format version ${from ?? '(missing)'}; minimum supported format version is ${MIN_SUPPORTED_FORMAT_VERSION}`
    );
  }

  const fromParts = from.split('.').map(Number);
  const latestParts = LATEST_FORMAT_VERSION.split('.').map(Number);
  if (Number.isFinite(fromParts[0]) && fromParts[0] > latestParts[0]) {
    throw new Error(
      `Unsupported future format version ${from} (latest known is ${LATEST_FORMAT_VERSION})`
    );
  }

  if (compareSemver(from, MIN_SUPPORTED_FORMAT_VERSION) < 0) {
    throw new Error(
      `Unsupported legacy format version ${from}; minimum supported format version is ${MIN_SUPPORTED_FORMAT_VERSION}`
    );
  }

  const applied = [];
  let cursor = from;
  while (compareSemver(cursor, target) < 0) {
    // Match exact version first, then fall back to matching same major.minor (patch-level compatibility).
    let step = MIGRATIONS.find(m => m.from === cursor);
    if (!step) {
      const [cMaj, cMin] = cursor.split('.').map(Number);
      step = MIGRATIONS.find(m => {
        const [mMaj, mMin] = m.from.split('.').map(Number);
        return mMaj === cMaj && mMin === cMin && compareSemver(cursor, m.to) < 0;
      });
    }
    if (!step) {
      throw new Error(`No migration registered from format version ${cursor} (target ${target})`);
    }
    if (compareSemver(step.to, target) > 0) {
      throw new Error(`Migration ${step.from} -> ${step.to} overshoots requested target ${target}`);
    }
    doc = step.migrate(doc);
    applied.push(`${step.from} -> ${step.to}`);
    cursor = step.to;
  }

  return { manifest: doc, applied, from, to: currentVersion(doc) };
}

/**
 * List registered migrations (for CLI / diagnostics).
 * @returns {Array}
 */
export function listMigrations() {
  return MIGRATIONS.map(m => ({ from: m.from, to: m.to, description: m.description }));
}

export default {
  migrateManifest,
  listMigrations,
  MIGRATIONS,
  MIN_SUPPORTED_FORMAT_VERSION,
  LATEST_FORMAT_VERSION,
};
