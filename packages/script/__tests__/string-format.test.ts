import { createEnv } from '../src/index.js';

describe('string.format (native, printj-free)', () => {
  const exec = (code: string) => createEnv().parse(code).exec();

  test('formats integers, signs, zero-padding, and alignment', () => {
    expect(exec('return string.format("%d %i %u", 42, -7, 10)')).toBe('42 -7 10');
    expect(exec('return string.format("%05d|%-5d|%+d|% d", 42, 42, 7, 7)')).toBe(
      '00042|42   |+7| 7'
    );
    expect(exec('return string.format("%x|%#X|%o|%#o", 255, 255, 64, 64)')).toBe(
      'ff|0XFF|100|0100'
    );
  });

  test('formats floats, scientific notation, and %g', () => {
    expect(exec('return string.format("%.2f|%8.2f", 3.14159, 3.14)')).toBe('3.14|    3.14');
    expect(exec('return string.format("%e|%E", 1234.5, 1234.5)')).toBe('1.234500e+03|1.234500E+03');
    expect(exec('return string.format("%g|%G|%g", 1.5, 0.00001, 1234567)')).toBe(
      '1.5|1E-05|1.23457e+06'
    );
  });

  test('formats strings, chars, quoted literals, and escaped %%', () => {
    expect(
      exec('return string.format("%c %s %.3s %6s %-6s", 65, "hi", "abcdef", "ok", "ok")')
    ).toBe('A hi abc     ok ok    ');
    expect(exec('return string.format("%q 100%%", "a\\"b\\nc")')).toBe('"a\\"b\\\nc" 100%');
  });
});
