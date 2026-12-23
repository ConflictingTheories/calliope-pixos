/**
 * @fileoverview Lua `string` standard library implementation for PixoScript.
 */
const FORMAT_PATTERN = /%%|%([-+ #0]*)?(\d*)?(?:\.(\d*))?(.)/g;
import { Table } from '../Table.js';
import { LuaError } from '../LuaError.js';
import {
  tostring,
  posrelat,
  coerceArgToNumber,
  coerceArgToString,
  hasOwnProperty,
  LuaType,
} from '../utils.js';

const ROSETTA_STONE: Record<string, string> = {
  '([^a-zA-Z0-9%(])-': '$1*?',
  '([^%])-([^a-zA-Z0-9?])': '$1*?$2',
  '([^%])\\.': '$1[\\s\\S]',
  '(.)-$': '$1*?',
  '%a': '[a-zA-Z]',
  '%A': '[^a-zA-Z]',
  '%c': '[\x00-\x1f]',
  '%C': '[^\x00-\x1f]',
  '%d': '\\d',
  '%D': '[^\\d]',
  '%l': '[a-z]',
  '%L': '[^a-z]',
  '%p': '[.,"\'?!;:#$%&()*+-/<>=@\\[\\]\\\\^_{}|~]',
  '%P': '[^.,"\'?!;:#$%&()*+-/<>=@\\[\\]\\\\^_{}|~]',
  '%s': '[ \\t\\n\\f\\v\\r]',
  '%S': '[^ \t\n\f\v\r]',
  '%u': '[A-Z]',
  '%U': '[^A-Z]',
  '%w': '[a-zA-Z0-9]',
  '%W': '[^a-zA-Z0-9]',
  '%x': '[a-fA-F0-9]',
  '%X': '[^a-fA-F0-9]',
  '%([^a-zA-Z])': '\\$1',
};

/**
 * @param {string} pattern - Pattern.
 * @returns {string}
 */
function translatePattern(pattern: string): string {
  // Note: balanced character matching (%bxy) is not currently implemented.

  // Replace single backslash with double backslashes
  let tPattern = pattern.replace(/\\/g, '\\\\');

  for (const i in ROSETTA_STONE) {
    if (hasOwnProperty(ROSETTA_STONE, i)) {
      tPattern = tPattern.replace(new RegExp(i, 'g'), ROSETTA_STONE[i]);
    }
  }

  let nestingLevel = 0;

  for (let i = 0, l = tPattern.length; i < l; i++) {
    if (i && tPattern.substr(i - 1, 1) === '\\') {
      continue;
    }

    // Remove nested square brackets caused by substitutions
    const character = tPattern.substr(i, 1);

    if (character === '[' || character === ']') {
      if (character === ']') {
        nestingLevel -= 1;
      }

      if (nestingLevel > 0) {
        tPattern = tPattern.substr(0, i) + tPattern.substr(i + 1);
        i -= 1;
        l -= 1;
      }

      if (character === '[') {
        nestingLevel += 1;
      }
    }
  }

  return tPattern;
}

/**
 * Returns the internal numeric codes of the characters s[i], s[i+1], ..., s[j].
 * The default value for i is 1; the default value for j is i.
 * These indices are corrected following the same rules of function string.sub.
 *
 * Numeric codes are not necessarily portable across platforms.
 * @param {LuaType} s - S.
 * @param {number} i - I.
 * @param {number} j - J.
 * @returns {number[]}
 */
function byte(s: LuaType, i?: LuaType, j?: LuaType): number[] {
  const S = coerceArgToString(s, 'byte', 1);
  const rawI = i === undefined ? 1 : coerceArgToNumber(i, 'byte', 2);
  const rawJ = j === undefined ? rawI : coerceArgToNumber(j, 'byte', 3);
  let start = posrelat(rawI, S.length);
  let end = posrelat(rawJ, S.length);
  if (start < 1) start = 1;
  if (end > S.length) end = S.length;
  if (start > end) return [];

  return S.substring(start - 1, end)
    .split('')
    .map(c => c.charCodeAt(0));
}

/**
 * Receives zero or more integers. Returns a string with length equal to the number of arguments,
 * in which each character has the internal numeric code equal to its corresponding argument.
 *
 * Numeric codes are not necessarily portable across platforms.
 * @param {...*} bytes - Bytes.
 * @returns {string}
 */
function char(...bytes: LuaType[]): string {
  return bytes
    .map((b, i) => {
      const B = coerceArgToNumber(b, 'char', i);
      return String.fromCharCode(B);
    })
    .join('');
}

/**
 * Looks for the first match of pattern (see §6.4.1) in the string s. If it finds a match, then find returns
 * the indices of s where this occurrence starts and ends; otherwise, it returns nil.
 * A third, optional numeric argument init specifies where to start the search; its default value is 1 and can be negative.
 * A value of true as a fourth, optional argument plain turns off the pattern matching facilities,
 * so the function does a plain "find substring" operation, with no characters in pattern being considered magic.
 * Note that if plain is given, then init must be given as well.
 *
 * If the pattern has captures, then in a successful match the captured values are also returned, after the two indices.
 * @param {LuaType} s - S.
 * @param {LuaType} pattern - Pattern.
 * @param {LuaType} init - Init.
 * @param {LuaType} plain - Plain.
 * @returns {(number | string)[]}
 */
function find(s: LuaType, pattern: LuaType, init: LuaType, plain: LuaType): (number | string)[] {
  const S = coerceArgToString(s, 'find', 1);
  const P = coerceArgToString(pattern, 'find', 2);
  const INIT = init === undefined ? 1 : coerceArgToNumber(init, 'find', 3);
  const PLAIN = Boolean(plain);

  // Regex
  if (!PLAIN) {
    const regex = new RegExp(translatePattern(P));
    const index = S.substr(INIT - 1).search(regex);

    if (index < 0) return;

    const match = S.substr(INIT - 1).match(regex);
    const result = [index + INIT, index + INIT + match[0].length - 1];

    match.shift();
    return [...result, ...match];
  }

  // Plain
  const index = S.indexOf(P, INIT - 1);
  return index === -1 ? undefined : [index + 1, index + P.length];
}

/**
 * Pure TypeScript implementation of C printf-style formatting for Lua `string.format`.
 */
function formatSpecifier(
  flags: string,
  widthStr: string,
  precStr: string | undefined,
  modifier: string,
  value: LuaType,
  argIndex: number
): string {
  const leftAlign = flags.includes('-');
  const plusSign = flags.includes('+');
  const spaceSign = flags.includes(' ');
  const altForm = flags.includes('#');
  const zeroPadFlag = flags.includes('0') && !leftAlign;
  const width = widthStr ? parseInt(widthStr, 10) : 0;
  const hasPrec = precStr !== undefined;
  const precision = hasPrec ? parseInt(precStr, 10) : undefined;

  const applyWidth = (body: string, prefix = '', allowZeroPad = false): string => {
    const totalLen = prefix.length + body.length;
    if (totalLen >= width) return prefix + body;
    const padLen = width - totalLen;
    if (leftAlign) return prefix + body + ' '.repeat(padLen);
    if (allowZeroPad) return prefix + '0'.repeat(padLen) + body;
    return ' '.repeat(padLen) + prefix + body;
  };

  if (modifier === 'c') {
    const n = coerceArgToNumber(value, 'format', argIndex);
    const ch = String.fromCharCode(Math.trunc(n) & 0xff);
    return applyWidth(ch, '', false);
  }

  if (modifier === 's') {
    let str = tostring(value);
    if (precision !== undefined) str = str.slice(0, precision);
    return applyWidth(str, '', false);
  }

  if (modifier === 'q') {
    const raw = coerceArgToString(value, 'format', argIndex);
    const escaped = raw
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\\n')
      .replace(/\r/g, '\\r')
      .replace(/\0/g, '\\000');
    return `"${escaped}"`;
  }

  const num = coerceArgToNumber(value, 'format', argIndex);

  if (!Number.isFinite(num)) {
    const isUpper = modifier === 'E' || modifier === 'G' || modifier === 'A';
    const token = Number.isNaN(num) ? (isUpper ? 'NAN' : 'nan') : isUpper ? 'INF' : 'inf';
    const sign = Number.isNaN(num) ? '' : num < 0 ? '-' : plusSign ? '+' : spaceSign ? ' ' : '';
    return applyWidth(token, sign, false);
  }

  if (modifier === 'd' || modifier === 'i') {
    const intVal = Math.trunc(num);
    const sign = intVal < 0 ? '-' : plusSign ? '+' : spaceSign ? ' ' : '';
    let digits = Math.abs(intVal).toString(10);
    if (hasPrec && precision === 0 && intVal === 0) {
      digits = '';
    } else if (precision !== undefined && digits.length < precision) {
      digits = '0'.repeat(precision - digits.length) + digits;
    }
    return applyWidth(digits, sign, zeroPadFlag && !hasPrec);
  }

  if (modifier === 'u') {
    const uVal = Math.trunc(num) >>> 0;
    let digits = uVal.toString(10);
    if (hasPrec && precision === 0 && uVal === 0) {
      digits = '';
    } else if (precision !== undefined && digits.length < precision) {
      digits = '0'.repeat(precision - digits.length) + digits;
    }
    return applyWidth(digits, '', zeroPadFlag && !hasPrec);
  }

  if (modifier === 'o' || modifier === 'x' || modifier === 'X') {
    const uVal = Math.trunc(num) >>> 0;
    const base = modifier === 'o' ? 8 : 16;
    let digits = uVal.toString(base);
    if (modifier === 'X') digits = digits.toUpperCase();
    if (hasPrec && precision === 0 && uVal === 0) {
      digits = '';
    } else if (precision !== undefined && digits.length < precision) {
      digits = '0'.repeat(precision - digits.length) + digits;
    }
    let prefix = '';
    if (altForm && uVal !== 0) {
      if (modifier === 'o' && !digits.startsWith('0')) prefix = '0';
      else if (modifier === 'x') prefix = '0x';
      else if (modifier === 'X') prefix = '0X';
    }
    return applyWidth(digits, prefix, zeroPadFlag && !hasPrec);
  }

  const sign = num < 0 || Object.is(num, -0) ? '-' : plusSign ? '+' : spaceSign ? ' ' : '';
  const absNum = Math.abs(num);

  if (modifier === 'f') {
    const p = precision ?? 6;
    let body = absNum.toFixed(p);
    if (altForm && p === 0 && !body.includes('.')) body += '.';
    return applyWidth(body, sign, zeroPadFlag);
  }

  if (modifier === 'e' || modifier === 'E') {
    const p = precision ?? 6;
    let body = absNum.toExponential(p);
    body = body.replace(/e([+-])(\d)$/, 'e$10$2');
    if (altForm && p === 0 && !body.includes('.')) {
      body = body.replace('e', '.e');
    }
    if (modifier === 'E') body = body.toUpperCase();
    return applyWidth(body, sign, zeroPadFlag);
  }

  if (modifier === 'g' || modifier === 'G') {
    const p = Math.max(1, precision ?? 6);
    let exp = absNum === 0 ? 0 : Math.floor(Math.log10(absNum));
    let body: string;
    if (exp < -4 || exp >= p) {
      body = absNum.toExponential(p - 1);
      if (!altForm) {
        body = body.replace(/(\.\d*?)0+(e)/, '$1$2').replace(/\.(e)/, '$1');
      }
      body = body.replace(/e([+-])(\d)$/, 'e$10$2');
    } else {
      const fracDigits = Math.max(0, p - (exp + 1));
      body = absNum.toFixed(fracDigits);
      if (!altForm && body.includes('.')) {
        body = body.replace(/0+$/, '').replace(/\.$/, '');
      }
    }
    if (altForm && !body.includes('.') && !body.includes('e')) body += '.';
    if (modifier === 'G') body = body.toUpperCase();
    return applyWidth(body, sign, zeroPadFlag);
  }

  // Hex float (%a / %A)
  if (absNum === 0) {
    const body = modifier === 'A' ? '0X0P+0' : '0x0p+0';
    return applyWidth(body, sign, zeroPadFlag);
  }
  const exp2 = Math.floor(Math.log2(absNum));
  const mant = absNum / Math.pow(2, exp2);
  let hexMant = mant.toString(16);
  if (precision !== undefined) {
    const dotIdx = hexMant.indexOf('.');
    const frac = dotIdx >= 0 ? hexMant.slice(dotIdx + 1) : '';
    hexMant =
      hexMant.slice(0, dotIdx >= 0 ? dotIdx : hexMant.length) +
      '.' +
      frac.padEnd(precision, '0').slice(0, precision);
    if (precision === 0 && !altForm) hexMant = hexMant.slice(0, -1);
  }
  const expSign = exp2 >= 0 ? '+' : '-';
  let hexBody = `0x${hexMant}p${expSign}${Math.abs(exp2)}`;
  if (modifier === 'A') hexBody = hexBody.toUpperCase();
  return applyWidth(hexBody, sign, zeroPadFlag);
}

/**
 * Returns a formatted version of its variable number of arguments following the
 * description given in its first argument (C `printf`-style format string).
 * @param {string} formatstring - Formatstring.
 * @param {...*} args - Args.
 * @returns {string}
 */
function format(formatstring: string, ...args: LuaType[]): string {
  let i = -1;
  return formatstring.replace(FORMAT_PATTERN, (spec, flags = '', width, precision, modifier) => {
    if (spec === '%%') return '%';
    if (!modifier.match(/[AEGXacdefgioqsux]/)) {
      throw new LuaError(`invalid option '%${spec}' to 'format'`);
    }
    if (flags && flags.length > 5) {
      throw new LuaError(`invalid format (repeated flags)`);
    }
    if (width && width.length > 2) {
      throw new LuaError(`invalid format (width too long)`);
    }
    if (precision && precision.length > 2) {
      throw new LuaError(`invalid format (precision too long)`);
    }

    i += 1;
    const arg = args[i];
    if (arg === undefined) {
      throw new LuaError(`bad argument #${i} to 'format' (no value)`);
    }
    return formatSpecifier(flags, width, precision, modifier, arg, i);
  });
}

/**
 * Returns an iterator function that, each time it is called, returns the next captures from pattern (see §6.4.1)
 * over the string s. If pattern specifies no captures, then the whole match is produced in each call.
 * @param {LuaType} s - S.
 * @param {LuaType} pattern - Pattern.
 * @returns {Function}
 */
function gmatch(s: LuaType, pattern: LuaType): () => string[] {
  const S = coerceArgToString(s, 'gmatch', 1);
  const P = translatePattern(coerceArgToString(pattern, 'gmatch', 2));

  const reg = new RegExp(P, 'g');
  const matches = S.match(reg);

  return () => {
    const match = matches.shift();
    if (match === undefined) return [];

    const groups = new RegExp(P).exec(match);
    groups.shift();
    return groups.length ? groups : [match];
  };
}

/**
 * Returns a copy of s in which all (or the first n, if given) occurrences of the pattern (see §6.4.1)
 * have been replaced by a replacement string specified by repl, which can be a string, a table, or a function.
 * gsub also returns, as its second value, the total number of matches that occurred.
 * The name gsub comes from Global SUBstitution.
 *
 * If repl is a string, then its value is used for replacement. The character % works as an escape character:
 * any sequence in repl of the form %d, with d between 1 and 9, stands for the value of the d-th captured substring.
 * The sequence %0 stands for the whole match. The sequence %% stands for a single %.
 *
 * If repl is a table, then the table is queried for every match, using the first capture as the key.
 *
 * If repl is a function, then this function is called every time a match occurs,
 * with all captured substrings passed as arguments, in order.
 *
 * In any case, if the pattern specifies no captures, then it behaves as if the whole pattern was inside a capture.
 *
 * If the value returned by the table query or by the function call is a string or a number,
 * then it is used as the replacement string; otherwise, if it is false or nil, then there is no replacement
 * (that is, the original match is kept in the string).
 * @param {LuaType} s - S.
 * @param {LuaType} pattern - Pattern.
 * @param {LuaType} repl - Repl.
 * @param {number} n - N.
 * @returns {[string, number]}
 */
function gsub(s: LuaType, pattern: LuaType, repl: LuaType, n?: LuaType): [string, number] {
  let S = coerceArgToString(s, 'gsub', 1);
  const N = n === undefined ? Infinity : coerceArgToNumber(n, 'gsub', 3);
  const P = translatePattern(coerceArgToString(pattern, 'gsub', 2));

  const REPL = ((): ((strs: string[]) => string) => {
    if (typeof repl === 'function')
      return strs => {
        const ret = repl(strs[0])[0];
        return ret === undefined ? strs[0] : ret;
      };

    if (repl instanceof Table) return strs => repl.get(strs[0]).toString();

    return strs => `${repl}`.replace(/%([0-9])/g, (_, i) => strs[i]);
  })();

  let result = '';
  let count = 0;
  let match;
  let lastMatch;
  while (count < N && S && (match = S.match(P))) {
    let prefix: string;
    if (match[0].length > 0) {
      prefix = S.slice(0, match.index);
    } else if (lastMatch === undefined) {
      prefix = '';
    } else {
      prefix = S.slice(0, 1);
    }

    lastMatch = match[0];
    result += `${prefix}${REPL(match)}`;
    S = S.substr(`${prefix}${lastMatch}`.length);

    count += 1;
  }

  return [`${result}${S}`, count];
}

/**
 * Receives a string and returns its length. The empty string "" has length 0.
 * Embedded zeros are counted, so "a\000bc\000" has length 5.
 * @param {LuaType} s - S.
 * @returns {number}
 */
function len(s: LuaType): number {
  const str = coerceArgToString(s, 'len', 1);
  return str.length;
}

/**
 * Receives a string and returns a copy of this string with all uppercase letters changed to lowercase.
 * All other characters are left unchanged.
 * The definition of what an uppercase letter is depends on the current locale.
 * @param {LuaType} s - S.
 * @returns {string}
 */
function lower(s: LuaType): string {
  const str = coerceArgToString(s, 'lower', 1);
  return str.toLowerCase();
}

/**
 * Looks for the first match of pattern (see §6.4.1) in the string s.
 * If it finds one, then match returns the captures from the pattern; otherwise it returns nil.
 * If pattern specifies no captures, then the whole match is returned.
 * A third, optional numeric argument init specifies where to start the search; its default value is 1 and can be negative.
 * @param {LuaType} s - S.
 * @param {LuaType} pattern - Pattern.
 * @param {number} [init] - Init.
 * @returns {string | RegExpMatchArray | undefined}
 */
function match(
  s: LuaType,
  pattern: LuaType,
  init: LuaType = 1
): string | RegExpMatchArray | undefined {
  let str = coerceArgToString(s, 'match', 1);
  const patt = coerceArgToString(pattern, 'match', 2);
  const rawIni = coerceArgToNumber(init, 'match', 3);
  let start = posrelat(rawIni, str.length);
  if (start < 1) start = 1;
  if (start > str.length + 1) return undefined;

  str = str.slice(start - 1);
  const matches = str.match(new RegExp(translatePattern(patt)));

  if (!matches) {
    return undefined;
  } else if (!matches[1]) {
    return matches[0];
  }

  matches.shift();
  return matches;
}

/**
 * Returns a string that is the concatenation of n copies of the string s separated by the string sep.
 * The default value for sep is the empty string (that is, no separator).
 * Returns the empty string if n is not positive.
 * @param {LuaType} s - S.
 * @param {number} n - N.
 * @param {LuaType} sep - Sep.
 * @returns {string}
 */
function rep(s: LuaType, n: LuaType, sep?: LuaType): string {
  const str = coerceArgToString(s, 'rep', 1);
  const num = Math.floor(coerceArgToNumber(n, 'rep', 2));
  const SEP = sep === undefined ? '' : coerceArgToString(sep, 'rep', 3);
  if (num <= 0) return '';
  return Array(num).fill(str).join(SEP);
}

/**
 * Returns a string that is the string s reversed.
 * @param {LuaType} s - S.
 * @returns {string}
 */
function reverse(s: LuaType): string {
  const str = coerceArgToString(s, 'reverse', 1);
  return str.split('').reverse().join('');
}

/**
 * Returns the substring of s that starts at i and continues until j; i and j can be negative.
 * If j is absent, then it is assumed to be equal to -1 (which is the same as the string length).
 * In particular, the call string.sub(s,1,j) returns a prefix of s with length j, and string.sub(s, -i)
 * (for a positive j) returns a suffix of s with length i.
 *
 * If, after the translation of negative indices, i is less than 1, it is corrected to 1. If j is greater than
 * the string length, it is corrected to that length. If, after these corrections, i is greater than j,
 * the function returns the empty string.
 * @param {LuaType} s - S.
 * @param {number} [i] - I.
 * @param {number} [j] - J.
 * @returns {string}
 */
function sub(s: LuaType, i: LuaType = 1, j: LuaType = -1): string {
  const S = coerceArgToString(s, 'sub', 1);
  let start = posrelat(coerceArgToNumber(i, 'sub', 2), S.length);
  let end = posrelat(coerceArgToNumber(j, 'sub', 3), S.length);

  if (start < 1) start = 1;
  if (end > S.length) end = S.length;

  if (start <= end) return S.substr(start - 1, end - start + 1);
  return '';
}

/**
 * Receives a string and returns a copy of this string with all lowercase letters changed to uppercase.
 * All other characters are left unchanged.
 * The definition of what a lowercase letter is depends on the current locale.
 * @param {LuaType} s - S.
 * @returns {string}
 */
function upper(s: LuaType): string {
  const S = coerceArgToString(s, 'upper', 1);
  return S.toUpperCase();
}

const libString = new Table({
  byte,
  char,
  find,
  format,
  gmatch,
  gsub,
  len,
  lower,
  match,
  rep,
  reverse,
  sub,
  upper,
});

const metatable = new Table({ __index: libString });

export { libString, metatable };
