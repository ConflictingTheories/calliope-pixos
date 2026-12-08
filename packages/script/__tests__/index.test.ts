import { createEnv } from '../src/index.js';

describe('PixoScript', () => {
  test('createEnv returns environment with parse method', () => {
    const env = createEnv();
    expect(typeof env.parse).toBe('function');
    expect(typeof env.parseFile).toBe('function');
    expect(typeof env.loadLib).toBe('function');
  });

  test('parse and execute simple script', () => {
    const env = createEnv();
    const script = 'return 42';
    const parsed = env.parse(script);
    expect(typeof parsed.exec).toBe('function');
    const result = parsed.exec();
    expect(result).toBe(42);
  });

  test('parse and execute arithmetic', () => {
    const env = createEnv();
    const script = 'return 2 + 3 * 4';
    const result = env.parse(script).exec();
    expect(result).toBe(14);
  });

  test('parse and execute string concatenation', () => {
    const env = createEnv();
    const script = 'return "hello" .. " " .. "world"';
    const result = env.parse(script).exec();
    expect(result).toBe('hello world');
  });

  test('parse and execute function call', () => {
    const env = createEnv();
    const script = `
      function add(a, b)
        return a + b
      end
      return add(5, 3)
    `;
    const result = env.parse(script).exec();
    expect(result).toBe(8);
  });

  test('parse and execute table access', () => {
    const env = createEnv();
    const script = `
      local t = {x = 10, y = 20}
      return t.x + t.y
    `;
    const result = env.parse(script).exec();
    expect(result).toBe(30);
  });

  test('parse and execute conditional', () => {
    const env = createEnv();
    const script = `
      if 5 > 3 then
        return "greater"
      else
        return "less"
      end
    `;
    const result = env.parse(script).exec();
    expect(result).toBe('greater');
  });

  test('preserves UTF-8 characters and literal template tokens across repeated parses', () => {
    const env = createEnv();
    const script1 = 'return "Path clear — onward ✓"';
    const script2 = 'return "cost: ${100}"';
    const script3 = 'local x = 7\nreturn x * 2';

    expect(env.parse(script1).exec()).toBe('Path clear — onward ✓');
    expect(env.parse(script2).exec()).toBe('cost: ${100}');
    expect(env.parse(script3).exec()).toBe(14);
  });

  test('short-circuits and/or, blocks prototype leaks, and iterates false/0 in ipairs', () => {
    const env = createEnv();
    const res = env
      .parse(
        `
      local obj = nil
      local a = (obj and obj.x) or "safe"
      local protoLeak = constructor
      local items = { false, 0, "", "ok" }
      local count = 0
      for i, v in ipairs(items) do
        count = count + 1
      end
      local sum = 0
      for step = 1, 4 do
        sum = sum + step
      end
      local whileRan = 0
      local n = 0
      while n do
        whileRan = whileRan + 1
        break
      end
      local t = { 3, 1, 2 }
      table.sort(t, function(x, y) return x < y end)
      local ts = os.time({ year = 2025, month = 1, day = 1, hour = 0, min = 0, sec = 0 })
      return a .. ":" .. tostring(protoLeak) .. ":" .. count .. ":" .. sum .. ":" .. whileRan .. ":" .. t[1] .. ":" .. (ts > 1700000000 and ts < 2000000000 and "ok" or "bad")
    `
      )
      .exec();
    expect(res).toBe('safe:nil:4:10:1:1:ok');
  });

  test('single-evaluates : method receiver and handles scalar JS returns in pcall', () => {
    const env = createEnv();
    const res = env
      .parse(
        `
      local calls = 0
      local obj = { v = 42 }
      function obj:getV()
        return self.v
      end
      local function getObj()
        calls = calls + 1
        return obj
      end
      local got = getObj():getV()
      local ok, val = pcall(function() return 7 end)
      return calls .. ":" .. got .. ":" .. tostring(ok) .. ":" .. val
    `
      )
      .exec();
    expect(res).toBe('1:42:true:7');
  });
});
