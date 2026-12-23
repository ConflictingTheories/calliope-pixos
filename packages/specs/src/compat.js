/**
 * PixoSpritz format compatibility policy — v1.2.0 clean break.
 *
 * - Minimum supported package format version is `1.2.0`.
 * - Missing or pre-1.2.0 `formatVersion` values are rejected with an error;
 *   legacy auto-migrations have been removed prior to v1.0 release.
 * - Runtimes MUST reject packages whose `formatVersion` major is newer than
 *   the highest major they implement, with a typed error (never partial
 *   state). Minor/patch bumps from 1.2.0 onward are additive-only: unknown
 *   fields are allowed but reported (see validator `unknown-field` info issues).
 *
 * This module is the default `compatPolicy` for the validator. Pass an
 * explicit `{ compatPolicy }` to override, or `compatPolicy: null` to
 * disable version checking entirely.
 */

import { LATEST_FORMAT_VERSION, MIN_SUPPORTED_FORMAT_VERSION } from './migrations/index.js';

export { MIN_SUPPORTED_FORMAT_VERSION };

/** Highest format major this policy (and the migration runner) supports. */
export const SUPPORTED_FORMAT_MAJOR = 1;

/** Current canonical format version (mirrors the migration runner). */
export const CURRENT_FORMAT_VERSION = LATEST_FORMAT_VERSION;

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * Parses semver string into [major, minor, patch].
 * @param {*} version - Version.
 * @returns {[number, number, number]|null}
 */
function parseSemver(version) {
  if (typeof version !== 'string') return null;
  const m = version.match(SEMVER_RE);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/**
 * Check a document's format version against the v1.2.0 clean-break policy.
 * @param {{ formatVersion?: any }} data - document (manifest) to check
 * @returns {Array<any>} issues (possibly empty)
 */
export function checkFormatVersion(data) {
  const issues = [];
  const version = data && typeof data === 'object' ? data.formatVersion : undefined;

  if (version === undefined) {
    issues.push({
      code: 'format-version-missing',
      path: 'formatVersion',
      severity: 'error',
      message: `formatVersion is required (minimum supported is v${MIN_SUPPORTED_FORMAT_VERSION})`,
    });
    return issues;
  }

  const parsed = parseSemver(version);
  if (!parsed) {
    issues.push({
      code: 'format-version-malformed',
      path: 'formatVersion',
      severity: 'error',
      message: `formatVersion is not valid semver: ${JSON.stringify(version)}`,
    });
    return issues;
  }

  const [major, minor] = parsed;
  if (major > SUPPORTED_FORMAT_MAJOR) {
    issues.push({
      code: 'format-version-too-new',
      path: 'formatVersion',
      severity: 'error',
      message: `package format v${version} is newer than supported v${SUPPORTED_FORMAT_MAJOR}.x; refusing to load (never partial state)`,
    });
    return issues;
  }

  if (major < 1 || (major === 1 && minor < 2)) {
    issues.push({
      code: 'format-version-unsupported',
      path: 'formatVersion',
      severity: 'error',
      message: `package format v${version} is below minimum supported v${MIN_SUPPORTED_FORMAT_VERSION}; legacy pre-1.2.0 formats are not supported`,
    });
    return issues;
  }

  if (version !== CURRENT_FORMAT_VERSION) {
    issues.push({
      code: 'format-version-migratable',
      path: 'formatVersion',
      severity: 'info',
      message: `package format v${version} will be migrated to v${CURRENT_FORMAT_VERSION} on load`,
    });
  }

  return issues;
}

/** Default compat policy: plug into the validator via `{ compatPolicy }`. */
export const DEFAULT_COMPAT_POLICY = { checkFormatVersion };
