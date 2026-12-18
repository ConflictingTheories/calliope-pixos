// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import PixoScriptLibrary from '../../../../../core-js/src/engine/scripting/PixoScriptLibrary.js';
import { PIXOS_API } from '../../../shared/pixoscriptLanguage.js';
import { lintPixoScript } from '../pixoscriptLint.js';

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
  const names = [];
  for (const k of Object.keys(lib)) {
    if (k.startsWith('_')) continue;
    const val = lib[k];
    if (typeof val === 'function') {
      names.push(k);
    } else if (val && typeof val === 'object' && val._entries) {
      for (const sub of Object.keys(val._entries)) {
        if (!sub.startsWith('_') && typeof val._entries[sub] === 'function') {
          names.push(`${k}.${sub}`);
        }
      }
    }
  }
  return names.sort();
}

describe('PixoScript runtime <-> Studio PIXOS_API <-> Docs parity', () => {
  it('registers every runtime pixos.* and nested namespace binding in Studio PIXOS_API', () => {
    const runtimeFns = getRuntimeFunctionNames();
    expect(runtimeFns.length).toBeGreaterThan(160);
    expect(runtimeFns).toContain('ui.meter');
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
      Array.from(markdown.matchAll(/`(pixos\.[a-zA-Z0-9_.]+)\(/g), m => m[1])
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

  it('lints nested pixos.ui.* calls without false positives while catching unknown methods', () => {
    const valid = lintPixoScript(
      'local ui = pixos.ui\npixos.ui.meter("hp", { value = 80, max = 100 })\npixos.ui.toast("Saved!")'
    );
    expect(valid).toEqual([]);

    const invalid = lintPixoScript('pixos.ui.does_not_exist("x")');
    expect(invalid).toHaveLength(1);
    expect(invalid[0].code).toBe('pxs/unknown-api');
    expect(invalid[0].message).toContain('pixos.ui.does_not_exist');
  });
});
