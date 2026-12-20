/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Vector } from '@Engine/utils/math/vector.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { debug } from './debugLogger.js';

/**
 * Recursively merges `src` over `target` so child fields override parent fields
 * while preserving nested plain-object keys.
 * @param {Record<string, any>} target
 * @param {Record<string, any>} src
 * @returns {Record<string, any>}
 */
export function mergeChildOverParent(target, src) {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return target;
  const out = { ...target };
  for (const key of Object.keys(src)) {
    const val = src[key];
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      out[key] &&
      typeof out[key] === 'object' &&
      !Array.isArray(out[key])
    ) {
      out[key] = mergeChildOverParent(out[key], val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Normalizes an `extends` declaration (string or string[]) into a clean list of parent identifiers.
 * @param {string | string[] | null | undefined} value
 * @returns {string[]}
 */
export function normalizeExtendsList(value) {
  if (!value) return [];
  const raw = Array.isArray(value) ? value : [value];
  return raw.map(item => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
}

/**
 * Recursively resolves `extends` chains with cycle detection and per-key provenance tracking.
 * Child keys always override parent keys; earlier parents are overridden by later parents.
 * @param {Record<string, any>} config
 * @param {(parentName: string) => Promise<Record<string, any> | null>} loader
 * @param {{ sourceName?: string, visited?: Set<string> }} [options]
 * @returns {Promise<{
 *   resolved: Record<string, any>,
 *   provenance: Record<string, { source: string, overridden: boolean }>,
 *   cycles: string[],
 *   missing: string[],
 * }>}
 */
export async function resolveExtendsWithProvenance(config, loader, options = {}) {
  const sourceName = options.sourceName || 'local';
  const visited = options.visited ? new Set(options.visited) : new Set();
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { resolved: config || {}, provenance: {}, cycles: [], missing: [] };
  }

  const parents = normalizeExtendsList(config.extends);
  const cycles = [];
  const missing = [];
  let baseResolved = {};
  const provenance = {};

  for (const parentName of parents) {
    if (visited.has(parentName)) {
      cycles.push(parentName);
      continue;
    }
    const nextVisited = new Set(visited);
    nextVisited.add(parentName);

    let parentJson = null;
    try {
      parentJson = await loader(parentName);
    } catch {
      parentJson = null;
    }
    if (!parentJson || typeof parentJson !== 'object') {
      missing.push(parentName);
      continue;
    }

    const parentResult = await resolveExtendsWithProvenance(parentJson, loader, {
      sourceName: parentName,
      visited: nextVisited,
    });
    cycles.push(...parentResult.cycles);
    missing.push(...parentResult.missing);

    baseResolved = mergeChildOverParent(baseResolved, parentResult.resolved);
    for (const [key, info] of Object.entries(parentResult.provenance)) {
      provenance[key] = {
        source: info.source,
        overridden: key in provenance ? true : info.overridden,
      };
    }
  }

  const localClean = { ...config };
  delete localClean.extends;

  const resolved = mergeChildOverParent(baseResolved, localClean);
  for (const key of Object.keys(localClean)) {
    provenance[key] = {
      source: sourceName,
      overridden: key in provenance,
    };
  }

  return { resolved, provenance, cycles, missing };
}

/**
 * Recursively resolves `json.extends` parent files from a ZIP archive and merges them
 * in declaration order with child properties taking precedence.
 * Supports multi-level `extends` chains, string or array `extends`, and cycle protection.
 * @param {Record<string, any>} json
 * @param {any} zip
 * @param {(name: string) => string} buildPath
 * @returns {Promise<Record<string, any>>}
 */
export async function resolveExtendsFromZip(json, zip, buildPath) {
  if (!json?.extends) return json;
  const { resolved, cycles, missing } = await resolveExtendsWithProvenance(
    json,
    async file => {
      const entry = zip?.file?.(buildPath(file));
      if (!entry) return null;
      return JSON.parse(await entry.async('string'));
    },
    { sourceName: 'local' }
  );
  if (cycles.length > 0) {
    debug('ExtendsMerge', 'Skipped circular extends references:', cycles);
  }
  if (missing.length > 0) {
    debug('ExtendsMerge', 'Missing extends parent files:', missing);
  }
  return { ...resolved, extends: null };
}

/**
 * Parses sprite `hotspotOffset` and `drawOffset` fields into `Vector` instances
 * with defensive defaults when omitted in minimal v2 sprite definitions.
 * @param {Record<string, any>} json
 * @returns {{ hotspotOffset: Vector, drawOffset: Vector | Record<string, Vector> }}
 */
export function parseSpriteOffsets(json) {
  const hotspotOffset = Array.isArray(json.hotspotOffset)
    ? new Vector(...json.hotspotOffset)
    : new Vector(0.5, 0.5, 0);

  let drawOffset = {};
  if (Array.isArray(json.drawOffset)) {
    drawOffset = new Vector(...json.drawOffset);
  } else if (json.drawOffset && typeof json.drawOffset === 'object') {
    for (const key of Object.keys(json.drawOffset)) {
      const val = json.drawOffset[key];
      drawOffset[key] = Array.isArray(val) ? new Vector(...val) : new Vector(0, 0, 0);
    }
  }

  return { hotspotOffset, drawOffset };
}

/**
 * Loads and runs a PixoScript trigger from `triggers/<name>.pxs` or `scripts/<name>.pxs`
 * inside a cartridge ZIP archive.
 * @param {any} engine
 * @param {any} zip
 * @param {string} triggerName
 * @param {Record<string, any>} scope
 * @param {string} [logTag='DynamicSprite']
 * @returns {Promise<any>}
 */
export async function runZipTriggerScript(
  engine,
  zip,
  triggerName,
  scope,
  logTag = 'DynamicSprite'
) {
  try {
    debug(logTag, 'running trigger', triggerName);
    let file = zip.file(`triggers/${triggerName}.pxs`);
    if (!file) file = zip.file(`scripts/${triggerName}.pxs`);
    if (!file) throw new Error('No Lua Script Found');

    const luaScript = await file.async('string');
    debug(logTag, 'trigger lua statement', luaScript);

    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.setScope(scope);
    interpreter.initLibrary();

    return await interpreter.run(luaScript);
  } catch (e) {
    debug(logTag, 'no lua script found', e.message);
    return undefined;
  }
}
