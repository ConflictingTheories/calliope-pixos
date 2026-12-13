/**
 * PixoPack (.pxpack) Contract & Archive Validator (`packages/specs`)
 *
 * Canonical schema contract shared by PixoSpritz Studio (`packLoader.js`,
 * `packExporter.js`) and store catalog verification scripts.
 */

export const PACK_FORMAT = 'pixopack';
export const PACK_FORMAT_VERSION = '1.0.0';

export const PACK_CATEGORIES = Object.freeze([
  'tilesets',
  'sprites',
  'overlays',
  'characters',
  'vfx',
  'cutscenes',
  'ui',
  'templates',
  'scripts',
  'audio',
]);

const PACK_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const SAFE_PATH_RE = /^(?!\/)(?!.*\.\.)[\w\-./ ]+$/;

const ALLOWED_PACK_CATEGORIES = new Set(PACK_CATEGORIES);

/**
 * Validates that an entry path inside a `.pxpack` archive is relative,
 * normalized, and free of directory traversal (`..`) or URI schemes.
 * @param {string} rawPath
 * @returns {boolean}
 */
export function isSafePackPath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return false;
  const p = rawPath.trim().replace(/\\/g, '/');
  if (p.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(p)) return false;
  if (!SAFE_PATH_RE.test(p)) return false;
  const segments = p.split('/');
  return !segments.some(seg => seg === '..' || seg === '.');
}

/**
 * Validates a `.pxpack` archive's `pack.json` manifest and file inventory.
 *
 * @param {string[] | Set<string> | Record<string, unknown> | null} zipFiles
 *   List/Set of archive-relative file paths (or JSZip `zip.files` map). Pass `null` to skip file existence checks.
 * @param {object} packJson Parsed `pack.json` object.
 * @returns {{ valid: boolean, issues: Array<{ code: string, path: string, severity: 'error'|'warning', message: string }> }}
 */
export function validatePackArchive(zipFiles, packJson) {
  const issues = [];
  if (!packJson || typeof packJson !== 'object' || Array.isArray(packJson)) {
    return {
      valid: false,
      issues: [
        {
          code: 'invalid-pack-manifest',
          path: '',
          severity: 'error',
          message: 'pack.json must be a JSON object',
        },
      ],
    };
  }

  if (packJson.format !== PACK_FORMAT) {
    issues.push({
      code: 'invalid-pack-format',
      path: 'format',
      severity: 'error',
      message: `Expected format "${PACK_FORMAT}", got "${packJson.format}"`,
    });
  }

  if (packJson.formatVersion !== undefined && !SEMVER_RE.test(String(packJson.formatVersion))) {
    issues.push({
      code: 'invalid-format-version',
      path: 'formatVersion',
      severity: 'error',
      message: `formatVersion must be semver (x.y.z), got "${packJson.formatVersion}"`,
    });
  }

  if (!packJson.id || !PACK_ID_RE.test(String(packJson.id))) {
    issues.push({
      code: 'invalid-pack-id',
      path: 'id',
      severity: 'error',
      message: 'Pack id must match ^[a-z0-9][a-z0-9-]*$',
    });
  }

  if (!packJson.name || typeof packJson.name !== 'string' || !packJson.name.trim()) {
    issues.push({
      code: 'missing-pack-name',
      path: 'name',
      severity: 'error',
      message: 'Pack name is required',
    });
  }

  if (!packJson.version || !SEMVER_RE.test(String(packJson.version))) {
    issues.push({
      code: 'invalid-pack-version',
      path: 'version',
      severity: 'error',
      message: 'Pack version must be semver (x.y.z)',
    });
  }

  if (
    !packJson.contents ||
    typeof packJson.contents !== 'object' ||
    Array.isArray(packJson.contents)
  ) {
    issues.push({
      code: 'missing-pack-contents',
      path: 'contents',
      severity: 'error',
      message: 'Pack contents object is required',
    });
    return { valid: false, issues };
  }

  let fileSet = null;
  if (zipFiles instanceof Set) {
    fileSet = zipFiles;
  } else if (Array.isArray(zipFiles)) {
    fileSet = new Set(zipFiles.map(f => String(f).replace(/^\.\//, '')));
  } else if (zipFiles && typeof zipFiles === 'object') {
    fileSet = new Set(
      Object.entries(zipFiles)
        .filter(([, entry]) => !entry?.dir)
        .map(([name]) => name.replace(/^\.\//, ''))
    );
  }

  if (fileSet && !fileSet.has('pack.json')) {
    issues.push({
      code: 'missing-pack-json',
      path: 'pack.json',
      severity: 'error',
      message: 'Archive is missing pack.json at root',
    });
  }

  let totalEntries = 0;

  for (const [category, items] of Object.entries(packJson.contents)) {
    if (!ALLOWED_PACK_CATEGORIES.has(category)) {
      issues.push({
        code: 'unknown-pack-category',
        path: `contents.${category}`,
        severity: 'error',
        message: `Unknown pack category "${category}". Allowed: ${PACK_CATEGORIES.join(', ')}`,
      });
      continue;
    }

    if (!Array.isArray(items)) {
      issues.push({
        code: 'invalid-category-list',
        path: `contents.${category}`,
        severity: 'error',
        message: `contents.${category} must be an array`,
      });
      continue;
    }

    items.forEach((entry, idx) => {
      totalEntries += 1;
      const entryPath = `contents.${category}[${idx}]`;
      if (!entry || typeof entry !== 'object') {
        issues.push({
          code: 'invalid-pack-entry',
          path: entryPath,
          severity: 'error',
          message: 'Pack entry must be an object',
        });
        return;
      }

      if (!Array.isArray(entry.files) || entry.files.length === 0) {
        issues.push({
          code: 'missing-entry-files',
          path: `${entryPath}.files`,
          severity: 'error',
          message: 'Pack entry must include a non-empty files array',
        });
        return;
      }

      entry.files.forEach((filePath, fIdx) => {
        const fp = `${entryPath}.files[${fIdx}]`;
        if (!isSafePackPath(filePath)) {
          issues.push({
            code: 'unsafe-pack-path',
            path: fp,
            severity: 'error',
            message: `Unsafe file path "${filePath}"`,
          });
        } else if (fileSet && !fileSet.has(filePath)) {
          issues.push({
            code: 'missing-pack-file',
            path: fp,
            severity: 'error',
            message: `Referenced file "${filePath}" not found in archive`,
          });
        }
      });

      if (entry.preview) {
        if (!isSafePackPath(entry.preview)) {
          issues.push({
            code: 'unsafe-pack-path',
            path: `${entryPath}.preview`,
            severity: 'error',
            message: `Unsafe preview path "${entry.preview}"`,
          });
        } else if (fileSet && !fileSet.has(entry.preview)) {
          issues.push({
            code: 'missing-pack-file',
            path: `${entryPath}.preview`,
            severity: 'warning',
            message: `Preview file "${entry.preview}" not found in archive`,
          });
        }
      }
    });
  }

  if (totalEntries === 0) {
    issues.push({
      code: 'empty-pack',
      path: 'contents',
      severity: 'warning',
      message: 'Pack declares no asset entries',
    });
  }

  return {
    valid: !issues.some(i => i.severity === 'error'),
    issues,
  };
}
