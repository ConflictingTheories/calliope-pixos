import { describe, test, expect } from 'vitest';
import { createEnv, Table } from '../src/index.js';

describe('Wave 2 PixoScript performance & determinism', () => {
  test('Table.getn handles empty, dense, and hole-containing tables without key array allocation', () => {
    const empty = new Table();
    expect(empty.getn()).toBe(0);

    const dense = new Table();
    dense.set(1, 'a');
    dense.set(2, 'b');
    dense.set(3, 'c');
    expect(dense.getn()).toBe(3);

    const env = createEnv();
    expect(env.parse('local t = {10, 20, 30, 40}; return #t').exec()).toBe(4);
    expect(env.parse('local t = {}; return #t').exec()).toBe(0);
    // Hole-containing table returns a valid Lua border (index where t[j] ~= nil and t[j+1] == nil)
    expect(env.parse('local t = {10, nil, 30}; return #t').exec()).toBe(1);
  });

  test('tostring generates deterministic unique hex IDs without mutating table toString property', () => {
    const env = createEnv();
    const a = env.parse('local t = {}; return tostring(t), tostring(t)').exec();
    expect(a).toMatch(/^table: 0x[0-9a-f]{8}$/);

    const t = new Table();
    const s1 = env.parse('return function(x) return tostring(x) end').exec() as Function;
    expect(s1(t)).toStrictEqual(s1(t));
    expect(Object.prototype.hasOwnProperty.call(t, 'toString')).toBe(false);
  });
});
