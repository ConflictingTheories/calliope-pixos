/**
 * PixoSpritz package validator
 *
 * Compiles the JSON schemas in `../formats/*.schema.json` into validator
 * functions exposing validateManifest / validateMap / validateSave /
 * validateSprite. All validators return structured issues:
 *
 *   { valid: boolean, issues: Array<{ code, path, message, severity }> }
 *
 * Severity is one of 'error' | 'warning' | 'info'. `valid` is true only when
 * there are no 'error' issues.
 *
 * No console side effects: validation is pure. Pass `{ verbose: false }`
 * (default); callers format issues themselves.
 *
 * Compatibility policy (v1.2.0 clean break): the validator defaults to
 * the format-version policy in `./compat.js` (`DEFAULT_COMPAT_POLICY`).
 * Pass an explicit `{ compatPolicy }` to override, or `compatPolicy: null`
 * to disable version checking. Unknown top-level fields are allowed but
 * reported as `unknown-field` info issues.
 *
 * Supported schema subset (covers every construct used in formats/*.schema.json):
 * type, const, enum, required, properties (recursive), items, pattern,
 * format:'uri', minItems, maxItems, minimum, maximum, additionalProperties.
 */

import manifestSchema from '../formats/manifest.schema.json' with { type: 'json' };
import mapSchema from '../formats/map.schema.json' with { type: 'json' };
import saveSchema from '../formats/save.schema.json' with { type: 'json' };
import memoryCardSchema from '../formats/memory-card.schema.json' with { type: 'json' };
import spriteSchema from '../formats/sprite.schema.json' with { type: 'json' };
import characterSchema from '../formats/character.schema.json' with { type: 'json' };
import characterSchemaDef from '../formats/character-schema.schema.json' with { type: 'json' };
import uiThemeSchema from '../formats/ui-theme.schema.json' with { type: 'json' };
import assetSpecSchema from '../formats/asset-spec.schema.json' with { type: 'json' };
import packSchema from '../formats/pack.schema.json' with { type: 'json' };
import tilesetSchema from '../formats/tileset.schema.json' with { type: 'json' };
import tilesSchema from '../formats/tiles.schema.json' with { type: 'json' };
import geometrySchema from '../formats/geometry.schema.json' with { type: 'json' };
import mapSidecarsSchema from '../formats/map-sidecars.schema.json' with { type: 'json' };
import vfxSchema from '../formats/vfx.schema.json' with { type: 'json' };
import universeSchema from '../formats/universe.schema.json' with { type: 'json' };
import localeSchema from '../formats/locale.schema.json' with { type: 'json' };
import dataTableSchema from '../formats/data-table.schema.json' with { type: 'json' };
import { DEFAULT_COMPAT_POLICY } from './compat.js';

/** Stable, machine-readable issue codes. */
export const ISSUE_CODES = {
  MISSING_REQUIRED: 'missing-required',
  WRONG_TYPE: 'wrong-type',
  PATTERN_MISMATCH: 'pattern-mismatch',
  ENUM_MISMATCH: 'enum-mismatch',
  CONST_MISMATCH: 'const-mismatch',
  OUT_OF_RANGE: 'out-of-range',
  ARRAY_LENGTH: 'array-length',
  BAD_URI: 'bad-uri',
  UNKNOWN_FIELD: 'unknown-field',
  ADDITIONAL_FORBIDDEN: 'additional-forbidden',
  NOT_AN_OBJECT: 'not-an-object',
};

/**
 * Very small URI sanity check (full RFC3986 validation is out of scope).
 * @param {string} value - Value.
 * @returns {boolean}
 */
function looksLikeUri(value) {
  return typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value);
}

/**
 * @param {*} value - Value.
 * @returns {string}
 */
function typeOf(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  return typeof value;
}

/**
 * Checks type.
 * @param {*} value - Value.
 * @param {*} expected - Expected.
 * @param {string} path - Path.
 * @param {*} issues - Issues.
 * @returns {boolean}
 */
function checkType(value, expected, path, issues) {
  const actual = typeOf(value);
  if (Array.isArray(expected)) {
    const matches = expected.some(t =>
      t === 'integer' ? actual === 'number' && Number.isInteger(value) : actual === t
    );
    if (!matches) {
      issues.push({
        code: ISSUE_CODES.WRONG_TYPE,
        path,
        severity: 'error',
        message: `Expected ${expected.join(' | ')} at ${path}, got ${actual}`,
      });
      return false;
    }
    return true;
  }
  if (expected === 'integer') {
    if (actual !== 'number' || !Number.isInteger(value)) {
      issues.push({
        code: ISSUE_CODES.WRONG_TYPE,
        path,
        severity: 'error',
        message: `Expected integer at ${path}, got ${actual}`,
      });
      return false;
    }
    return true;
  }
  if (actual !== expected) {
    issues.push({
      code: ISSUE_CODES.WRONG_TYPE,
      path,
      severity: 'error',
      message: `Expected ${expected} at ${path}, got ${actual}`,
    });
    return false;
  }
  return true;
}

/**
 * Validate a value against a (subset) JSON schema, appending issues.
 * @param {*} value - value under validation
 * @param {object} schema - schema node
 * @param {string} path - JSON-path-ish locator, e.g. "settings.resolution[0]"
 * @param {Array} issues - collector
 * @param {object} opts - { allowUnknownFields: boolean }
 */
/**
 * Resolves a local JSON-Pointer `$ref` (e.g. `#/definitions/entries` or `#/$defs/foo`)
 * against the root schema document.
 * @param {object} rootSchema
 * @param {string} ref
 * @returns {object|null}
 */
function resolveLocalRef(rootSchema, ref) {
  if (!rootSchema || typeof ref !== 'string' || !ref.startsWith('#/')) return null;
  const segments = ref
    .slice(2)
    .split('/')
    .map(s => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  let current = rootSchema;
  for (const seg of segments) {
    if (current && typeof current === 'object' && seg in current) {
      current = current[seg];
    } else {
      return null;
    }
  }
  return current && typeof current === 'object' ? current : null;
}

function validateNode(value, schema, path, issues, opts) {
  if (!schema || typeof schema !== 'object') return;

  // Local JSON-Pointer $ref resolution (with cycle guard)
  if (typeof schema.$ref === 'string') {
    const seen = opts._seenRefs || new Set();
    if (!seen.has(schema.$ref)) {
      const target = resolveLocalRef(opts.rootSchema, schema.$ref);
      if (target) {
        const nextSeen = new Set(seen);
        nextSeen.add(schema.$ref);
        const siblings = { ...schema };
        delete siblings.$ref;
        const nextOpts = { ...opts, _seenRefs: nextSeen };
        validateNode(value, target, path, issues, nextOpts);
        if (Object.keys(siblings).length > 0) {
          validateNode(value, siblings, path, issues, nextOpts);
        }
        return;
      }
    }
  }

  // const
  if ('const' in schema && value !== schema.const) {
    issues.push({
      code: ISSUE_CODES.CONST_MISMATCH,
      path,
      severity: 'error',
      message: `Expected constant ${JSON.stringify(schema.const)} at ${path}`,
    });
  }

  // enum
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    issues.push({
      code: ISSUE_CODES.ENUM_MISMATCH,
      path,
      severity: 'error',
      message: `Value at ${path} must be one of ${schema.enum.map(v => JSON.stringify(v)).join(', ')}`,
    });
  }

  // type
  if (schema.type) {
    if (!checkType(value, schema.type, path, issues)) return;
  }

  // combinators (allOf / anyOf / oneOf)
  if (Array.isArray(schema.allOf)) {
    for (const sub of schema.allOf) {
      validateNode(value, sub, path, issues, opts);
    }
  }
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    const ok = schema.anyOf.some(sub => {
      const subIssues = [];
      validateNode(value, sub, path, subIssues, { ...opts, reportUnknownFields: false });
      return !subIssues.some(i => i.severity === 'error');
    });
    if (!ok) {
      issues.push({
        code: ISSUE_CODES.WRONG_TYPE,
        path,
        severity: 'error',
        message: `Value at ${path} does not match any allowed schema`,
      });
    }
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    let matches = 0;
    for (const sub of schema.oneOf) {
      const subIssues = [];
      validateNode(value, sub, path, subIssues, { ...opts, reportUnknownFields: false });
      if (!subIssues.some(i => i.severity === 'error')) matches++;
    }
    if (matches !== 1) {
      issues.push({
        code: ISSUE_CODES.WRONG_TYPE,
        path,
        severity: 'error',
        message: `Value at ${path} must match exactly one allowed schema (matched ${matches})`,
      });
    }
  }

  // string bounds
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      issues.push({
        code: ISSUE_CODES.OUT_OF_RANGE,
        path,
        severity: 'error',
        message: `String at ${path} has length ${value.length}, minimum is ${schema.minLength}`,
      });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      issues.push({
        code: ISSUE_CODES.OUT_OF_RANGE,
        path,
        severity: 'error',
        message: `String at ${path} has length ${value.length}, maximum is ${schema.maxLength}`,
      });
    }
  }

  // pattern
  if (schema.pattern && typeof value === 'string') {
    let re;
    try {
      re = new RegExp(schema.pattern);
    } catch {
      re = null;
    }
    if (re && !re.test(value)) {
      issues.push({
        code: ISSUE_CODES.PATTERN_MISMATCH,
        path,
        severity: 'error',
        message: `Value at ${path} does not match pattern ${schema.pattern}`,
      });
    }
  }

  // format: uri
  if (schema.format === 'uri' && typeof value === 'string' && !looksLikeUri(value)) {
    issues.push({
      code: ISSUE_CODES.BAD_URI,
      path,
      severity: 'error',
      message: `Value at ${path} is not a valid URI`,
    });
  }

  // numeric bounds
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      issues.push({
        code: ISSUE_CODES.OUT_OF_RANGE,
        path,
        severity: 'error',
        message: `Value at ${path} (${value}) is below minimum ${schema.minimum}`,
      });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      issues.push({
        code: ISSUE_CODES.OUT_OF_RANGE,
        path,
        severity: 'error',
        message: `Value at ${path} (${value}) is above maximum ${schema.maximum}`,
      });
    }
  }

  // arrays
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      issues.push({
        code: ISSUE_CODES.ARRAY_LENGTH,
        path,
        severity: 'error',
        message: `Array at ${path} has ${value.length} items, minimum is ${schema.minItems}`,
      });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      issues.push({
        code: ISSUE_CODES.ARRAY_LENGTH,
        path,
        severity: 'error',
        message: `Array at ${path} has ${value.length} items, maximum is ${schema.maxItems}`,
      });
    }
    if (schema.items && typeof schema.items === 'object') {
      value.forEach((item, i) => validateNode(item, schema.items, `${path}[${i}]`, issues, opts));
    }
    return;
  }

  // objects
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const isMapSchema = Boolean(opts.allowExtendsSkip);
    const usesExtends =
      isMapSchema && path === '' && Array.isArray(value.extends) && value.extends.length > 0;
    if (Array.isArray(schema.required) && !usesExtends) {
      for (const field of schema.required) {
        if (!(field in value)) {
          issues.push({
            code: ISSUE_CODES.MISSING_REQUIRED,
            path: path ? `${path}.${field}` : field,
            severity: 'error',
            message: `Missing required field: ${path ? `${path}.${field}` : field}`,
          });
        }
      }
    }
    const props = schema.properties || {};
    for (const [key, propSchema] of Object.entries(props)) {
      if (key in value) {
        validateNode(value[key], propSchema, path ? `${path}.${key}` : key, issues, opts);
      }
    }
    // Unknown fields: validate against additionalProperties schema if object, reject if false, else info.
    for (const key of Object.keys(value)) {
      if (!(key in props)) {
        if (schema.additionalProperties === false) {
          issues.push({
            code: ISSUE_CODES.ADDITIONAL_FORBIDDEN,
            path: path ? `${path}.${key}` : key,
            severity: 'error',
            message: `Additional property not allowed: ${path ? `${path}.${key}` : key}`,
          });
        } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
          validateNode(
            value[key],
            schema.additionalProperties,
            path ? `${path}.${key}` : key,
            issues,
            opts
          );
        } else if (opts.reportUnknownFields !== false) {
          issues.push({
            code: ISSUE_CODES.UNKNOWN_FIELD,
            path: path ? `${path}.${key}` : key,
            severity: 'info',
            message: `Unknown field (allowed per additive-only minor-version rule): ${path ? `${path}.${key}` : key}`,
          });
        }
      }
    }
  }
}

/**
 * Compiles the input.
 * @param {Record<string, any>} schema - Schema.
 * @param {string} name - Name.
 * @param {Object} [compileOpts] - Compile opts.
 * @returns {Function}
 */
function compile(schema, name, compileOpts = {}) {
  /**
   * @param {*} data - document to validate
   * @param {object} [opts] - { compatPolicy?: { checkFormatVersion?: (data) => issue[] } | null, reportUnknownFields?: boolean }
   *   compatPolicy defaults to the v1.2.0 clean-break format-version policy (./compat.js);
   *   pass `compatPolicy: null` to disable version checking.
   * @returns {{ valid: boolean, issues: Array }}
   */
  return function validate(data, opts = {}) {
    const issues = [];
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      issues.push({
        code: ISSUE_CODES.NOT_AN_OBJECT,
        path: '',
        severity: 'error',
        message: `${name} document must be an object`,
      });
      return { valid: false, issues };
    }
    validateNode(data, schema, '', issues, { ...compileOpts, ...opts, rootSchema: schema });
    // v1.2.0 clean break: reject pre-1.2.0 format versions by default.
    const defaultPolicy = compileOpts.checkFormatVersion === false ? null : DEFAULT_COMPAT_POLICY;
    const policy = 'compatPolicy' in opts ? opts.compatPolicy : defaultPolicy;
    if (policy && typeof policy.checkFormatVersion === 'function') {
      for (const issue of policy.checkFormatVersion(data) || []) {
        issues.push(issue);
      }
    }
    const valid = !issues.some(i => i.severity === 'error');
    return { valid, issues };
  };
}

export const validateManifest = compile(manifestSchema, 'manifest', { checkFormatVersion: true });
export const validateMap = compile(mapSchema, 'map', {
  allowExtendsSkip: true,
  checkFormatVersion: false,
});
export const validateSave = compile(saveSchema, 'save', { checkFormatVersion: false });
export const validateMemoryCard = compile(memoryCardSchema, 'memoryCard', {
  checkFormatVersion: false,
});
export const validateSprite = compile(spriteSchema, 'sprite', {
  allowExtendsSkip: true,
  checkFormatVersion: false,
});
export const validateCharacter = compile(characterSchema, 'character', {
  checkFormatVersion: false,
});
export const validateCharacterSchema = compile(characterSchemaDef, 'characterSchema', {
  checkFormatVersion: false,
});
export const validateUiTheme = compile(uiThemeSchema, 'uiTheme', {
  checkFormatVersion: false,
});
export const validateAssetSpec = compile(assetSpecSchema, 'assetSpec', {
  checkFormatVersion: false,
});
export const validatePack = compile(packSchema, 'pack', {
  checkFormatVersion: false,
});
export const validateTileset = compile(tilesetSchema, 'tileset', {
  allowExtendsSkip: true,
  checkFormatVersion: false,
});
export const validateTiles = compile(tilesSchema, 'tiles', {
  allowExtendsSkip: true,
  checkFormatVersion: false,
});
export const validateGeometry = compile(geometrySchema, 'geometry', {
  allowExtendsSkip: true,
  checkFormatVersion: false,
});
export const validateMapSidecars = compile(mapSidecarsSchema, 'mapSidecars', {
  checkFormatVersion: false,
});
export const validateVfx = compile(vfxSchema, 'vfx', {
  checkFormatVersion: false,
});
export const validateUniverse = compile(universeSchema, 'universe', {
  checkFormatVersion: false,
});
export const validateLocale = compile(localeSchema, 'locale', {
  checkFormatVersion: false,
});
const _validateDataTableObject = compile(dataTableSchema, 'dataTable', {
  checkFormatVersion: false,
});
export function validateDataTable(data, opts = {}) {
  if (Array.isArray(data)) {
    return _validateDataTableObject({ entries: data }, opts);
  }
  return _validateDataTableObject(data, opts);
}

export const schemas = {
  manifest: manifestSchema,
  map: mapSchema,
  save: saveSchema,
  memoryCard: memoryCardSchema,
  sprite: spriteSchema,
  character: characterSchema,
  characterSchema: characterSchemaDef,
  uiTheme: uiThemeSchema,
  assetSpec: assetSpecSchema,
  pack: packSchema,
  tileset: tilesetSchema,
  tiles: tilesSchema,
  geometry: geometrySchema,
  mapSidecars: mapSidecarsSchema,
  vfx: vfxSchema,
  universe: universeSchema,
  locale: localeSchema,
  dataTable: dataTableSchema,
};

export default {
  validateManifest,
  validateMap,
  validateSave,
  validateMemoryCard,
  validateSprite,
  validateCharacter,
  validateCharacterSchema,
  validateUiTheme,
  validateAssetSpec,
  validatePack,
  validateTileset,
  validateTiles,
  validateGeometry,
  validateMapSidecars,
  validateVfx,
  validateUniverse,
  validateLocale,
  validateDataTable,
  schemas,
  ISSUE_CODES,
};
