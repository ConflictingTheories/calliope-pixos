// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import PixoScriptLibrary from '../../../../core-js/src/engine/scripting/PixoScriptLibrary.js';
import { PIXOS_API } from '../../shared/pixoscript-language.js';

function getRuntimeFunctionNames() {
  const fakeScript = {
    Table: class FakeTable {
      constructor(obj = {}) {
        this._entries = obj;
      }
    },
    utils: { ensureArray: v => (Array.isArray(v) ? v : []), coerceToNumber: Number },
  };
  const libTable = new PixoScriptLibrary(fakeScript).getLibrary({}, {});
  const lib = libTable._entries || libTable;
  return Object.keys(lib)
    .filter(k => typeof lib[k] === 'function' && !k.startsWith('_'))
    .sort();
}

describe('PixoScript runtime <-> Studio PIXOS_API <-> Docs parity', () => {
  it('registers every runtime pixos.* binding in Studio PIXOS_API for autocomplete and linting', () => {
    const runtimeFns = getRuntimeFunctionNames();
    expect(runtimeFns.length).toBeGreaterThan(150);
    const missing = runtimeFns.filter(name => !PIXOS_API[`pixos.${name}`]);
    expect(missing).toEqual([]);
  });

  it('has no phantom Studio PIXOS_API entries missing from the runtime library', () => {
    const runtimeSet = new Set(getRuntimeFunctionNames().map(name => `pixos.${name}`));
    const extraInStudio = Object.keys(PIXOS_API)
      .filter(key => key.startsWith('pixos.') && !runtimeSet.has(key))
      .sort();
    expect(extraInStudio).toEqual([]);
  });

  it('keeps docs/scripting/PIXOSCRIPT_REFERENCE.md in sync with Studio PIXOS_API', () => {
    const refPath = resolve(process.cwd(), 'docs/scripting/PIXOSCRIPT_REFERENCE.md');
    const markdown = readFileSync(refPath, 'utf8');
    const docMatches = new Set(
      Array.from(markdown.matchAll(/`(pixos\.[a-zA-Z0-9_]+)\(/g), m => m[1])
    );
    const studioKeys = Object.keys(PIXOS_API)
      .filter(key => key.startsWith('pixos.'))
      .sort();

    const missingInDocs = studioKeys.filter(key => !docMatches.has(key));
    const extraInDocs = Array.from(docMatches)
      .filter(key => !PIXOS_API[key])
      .sort();

    expect(missingInDocs).toEqual([]);
    expect(extraInDocs).toEqual([]);
  });
});
