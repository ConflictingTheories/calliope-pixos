// @vitest-environment node
import { describe, it, expect } from 'vitest';
import PixoScriptLibrary from '../../../../core-js/src/engine/scripting/PixoScriptLibrary.js';
import { PIXOS_API } from '../../shared/pixoscript-language.js';

describe('PixoScript runtime <-> Studio PIXOS_API parity', () => {
  it('registers every runtime pixos.* binding in Studio PIXOS_API for autocomplete and linting', () => {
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
    const runtimeFns = Object.keys(lib)
      .filter(k => typeof lib[k] === 'function' && !k.startsWith('_'))
      .sort();

    expect(runtimeFns.length).toBeGreaterThan(150);
    const missing = runtimeFns.filter(name => !PIXOS_API[`pixos.${name}`]);
    expect(missing).toEqual([]);
  });
});
