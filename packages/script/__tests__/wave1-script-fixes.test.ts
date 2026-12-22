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
});
