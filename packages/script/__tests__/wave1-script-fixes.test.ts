import { describe, test, expect } from 'vitest';
import { createEnv, LuaError } from '../src/index.js';

describe('Wave 1 PixoScript fixes', () => {
  test('tonumber rejects empty string, bare dot, plus, and minus', () => {
    const env = createEnv();
    expect(env.parse('return tonumber("")').exec()).toBeUndefined();
    expect(env.parse('return tonumber(".")').exec()).toBeUndefined();
    expect(env.parse('return tonumber("+")').exec()).toBeUndefined();
    expect(env.parse('return tonumber("-")').exec()).toBeUndefined();
    expect(env.parse('return tonumber("3.14")').exec()).toBeCloseTo(3.14);
    expect(env.parse('return tonumber(".5")').exec()).toBeCloseTo(0.5);
    expect(env.parse('return tonumber("2e3")').exec()).toBe(2000);
  });

  test('repeated execution uses compiled cache and preserves deterministic results', () => {
    const env = createEnv();
    const code = 'local s = 0; for i = 1, 10 do s = s + i end; return s';
    expect(env.parse(code).exec()).toBe(55);
    expect(env.parse(code).exec()).toBe(55);
  });

  test('async scripts enforce wall-clock burst timeout while allowing real await delays', async () => {
    const env = createEnv({ maxIterations: 10_000_000, maxExecutionMs: 80 });
    env._G.rawset('sleep', (ms: number) => new Promise(resolve => setTimeout(resolve, ms)));

    // Multiple real awaits longer than maxExecutionMs must succeed because burst timer resets after await
    const ok = await env
      .parseAsync(
        `
        sleep(50)
        sleep(50)
        return "ok"
      `
      )
      .exec();
    expect(ok).toBe('ok');

    // Pure synchronous infinite loop in async script must terminate
    await expect(env.parseAsync('while true do end').exec()).rejects.toThrow(LuaError);
  });

  test('Table.toObject strips prototype-pollution keys (__proto__, constructor, prototype)', () => {
    const env = createEnv();
    const tbl = env
      .parse(
        `
      local t = { safe = 42 }
      t["__proto__"] = { polluted = true }
      t["constructor"] = "bad"
      t["prototype"] = "bad"
      return t
    `
      )
      .exec() as { toObject: () => Record<string, unknown> };
    const obj = tbl.toObject();
    expect(obj.safe).toBe(42);
    expect(Object.prototype.hasOwnProperty.call(obj, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(obj, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(obj, 'prototype')).toBe(false);
    expect((obj as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
