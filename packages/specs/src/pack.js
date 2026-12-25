/**
 * PixoPack (.pxpack) Contract & Archive Validator (`packages/specs`)
 *
 * Canonical schema contract shared by PixoSpritz Studio (`packLoader.js`,
 * `packExporter.js`) and store catalog verification scripts.
 */

export const PACK_FORMAT = 'pixopack';
export const PACK_FORMAT_VERSION = '1.1.0';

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

export const PACK_PLUGIN_PARAM_TYPES = Object.freeze([
  'boolean',
  'number',
  'string',
  'enum',
  'color',
  'entity',
  'zone',
  'asset',
]);

const PACK_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const NAMESPACE_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const SAFE_PATH_RE = /^(?!\/)(?!.*\.\.)[\w\-./ ]+$/;

const ALLOWED_PACK_CATEGORIES = new Set(PACK_CATEGORIES);
const ALLOWED_PARAM_TYPES = new Set(PACK_PLUGIN_PARAM_TYPES);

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

  if (packJson.plugin !== undefined) {
    validatePackPlugin(packJson.plugin, fileSet, issues);
  }

  if (totalEntries === 0 && !packJson.plugin) {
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

/**
 * Validates the optional `plugin` block of a PixoPack 1.1+ `pack.json`.
 * @param {any} plugin
 * @param {Set<string>|null} fileSet
 * @param {Array<object>} issues
 */
export function validatePackPlugin(plugin, fileSet = null, issues = []) {
  if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin)) {
    issues.push({
      code: 'invalid-plugin-block',
      path: 'plugin',
      severity: 'error',
      message: 'plugin must be an object',
    });
    return issues;
  }
  if (plugin.namespace !== undefined && !NAMESPACE_RE.test(String(plugin.namespace))) {
    issues.push({
      code: 'invalid-plugin-namespace',
      path: 'plugin.namespace',
      severity: 'error',
      message: `plugin.namespace must be a valid identifier, got "${plugin.namespace}"`,
    });
  }
  if (plugin.entry !== undefined) {
    if (!isSafePackPath(plugin.entry)) {
      issues.push({
        code: 'unsafe-pack-path',
        path: 'plugin.entry',
        severity: 'error',
        message: `Unsafe plugin.entry path "${plugin.entry}"`,
      });
    } else if (fileSet && !fileSet.has(plugin.entry)) {
      issues.push({
        code: 'missing-pack-file',
        path: 'plugin.entry',
        severity: 'error',
        message: `plugin.entry "${plugin.entry}" not found in archive`,
      });
    }
  }
  if (plugin.params !== undefined) {
    if (!plugin.params || typeof plugin.params !== 'object' || Array.isArray(plugin.params)) {
      issues.push({
        code: 'invalid-plugin-params',
        path: 'plugin.params',
        severity: 'error',
        message: 'plugin.params must be an object map',
      });
    } else {
      for (const [k, def] of Object.entries(plugin.params)) {
        if (!def || typeof def !== 'object') continue;
        if (def.type && !ALLOWED_PARAM_TYPES.has(def.type)) {
          issues.push({
            code: 'invalid-param-type',
            path: `plugin.params.${k}.type`,
            severity: 'error',
            message: `Unknown param type "${def.type}". Allowed: ${PACK_PLUGIN_PARAM_TYPES.join(', ')}`,
          });
        }
      }
    }
  }
  if (Array.isArray(plugin.vfx)) {
    plugin.vfx.forEach((vfx, idx) => {
      const vp = `plugin.vfx[${idx}]`;
      if (!vfx || typeof vfx !== 'object' || !vfx.id) {
        issues.push({
          code: 'invalid-plugin-vfx',
          path: vp,
          severity: 'error',
          message: 'Each plugin.vfx item must have an id',
        });
        return;
      }
      if (vfx.file) {
        if (!isSafePackPath(vfx.file)) {
          issues.push({
            code: 'unsafe-pack-path',
            path: `${vp}.file`,
            severity: 'error',
            message: `Unsafe VFX file path "${vfx.file}"`,
          });
        } else if (fileSet && !fileSet.has(vfx.file)) {
          issues.push({
            code: 'missing-pack-file',
            path: `${vp}.file`,
            severity: 'error',
            message: `VFX file "${vfx.file}" not found in archive`,
          });
        }
      }
    });
  }
  return issues;
}

/**
 * Resolves a pack plugin's declared parameter schema against manifest overrides.
 * @param {Record<string, any>} paramSchema
 * @param {Record<string, any>} [overrides]
 * @returns {Record<string, any>}
 */
export function resolvePackParams(paramSchema = {}, overrides = {}) {
  const resolved = {};
  if (paramSchema && typeof paramSchema === 'object') {
    for (const [key, def] of Object.entries(paramSchema)) {
      if (!def || typeof def !== 'object') {
        resolved[key] = def;
        continue;
      }
      const raw = overrides && key in overrides ? overrides[key] : def.default;
      if (def.type === 'number') {
        let num = Number(raw);
        if (!Number.isFinite(num)) num = Number(def.default) || 0;
        if (typeof def.min === 'number') num = Math.max(def.min, num);
        if (typeof def.max === 'number') num = Math.min(def.max, num);
        resolved[key] = num;
      } else if (def.type === 'boolean') {
        resolved[key] = Boolean(raw);
      } else if (def.type === 'enum' && Array.isArray(def.values) && def.values.length > 0) {
        resolved[key] = def.values.includes(raw) ? raw : (def.default ?? def.values[0]);
      } else {
        resolved[key] = raw;
      }
    }
  }
  if (overrides && typeof overrides === 'object') {
    for (const [key, val] of Object.entries(overrides)) {
      if (!(key in resolved)) resolved[key] = val;
    }
  }
  return resolved;
}
