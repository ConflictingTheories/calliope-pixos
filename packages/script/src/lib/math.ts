import { Table } from '../Table.js';
import { coerceArgToNumber, LuaType, coerceToNumber } from '../utils.js';

const maxinteger = Number.MAX_SAFE_INTEGER;
const mininteger = Number.MIN_SAFE_INTEGER;
const huge = Infinity;
const pi = Math.PI;

let randomSeed = 1;

/**
 * Gets random.
 * @returns {number}
 */
function getRandom(): number {
  randomSeed = (16807 * randomSeed) % 2147483647;
  return randomSeed / 2147483647;
}

/**
 * Handles abs.
 * @param {number} x - X.
 * @returns {number}
 */
function abs(x: LuaType): number {
  const X = coerceArgToNumber(x, 'abs', 1);
  return Math.abs(X);
}

/**
 * Handles acos.
 * @param {number} x - X.
 * @returns {number}
 */
function acos(x: LuaType): number {
  const X = coerceArgToNumber(x, 'acos', 1);
  return Math.acos(X);
}

/**
 * Handles asin.
 * @param {number} x - X.
 * @returns {number}
 */
function asin(x: LuaType): number {
  const X = coerceArgToNumber(x, 'asin', 1);
  return Math.asin(X);
}

/**
 * Handles atan.
 * @param {number} y - Y.
 * @param {number} x - X.
 * @returns {number}
 */
function atan(y: LuaType, x?: LuaType): number {
  const Y = coerceArgToNumber(y, 'atan', 1);
  const X = x === undefined ? 1 : coerceArgToNumber(x, 'atan', 2);
  return Math.atan2(Y, X);
}

/**
 * Handles atan2.
 * @param {number} y - Y.
 * @param {number} x - X.
 * @returns {number}
 */
function atan2(y: LuaType, x: LuaType): number {
  return atan(y, x);
}

/**
 * Handles ceil.
 * @param {number} x - X.
 * @returns {number}
 */
function ceil(x: LuaType): number {
  const X = coerceArgToNumber(x, 'ceil', 1);
  return Math.ceil(X);
}

/**
 * Handles cos.
 * @param {number} x - X.
 * @returns {number}
 */
function cos(x: LuaType): number {
  const X = coerceArgToNumber(x, 'cos', 1);
  return Math.cos(X);
}

/**
 * Handles cosh.
 * @param {number} x - X.
 * @returns {number}
 */
function cosh(x: LuaType): number {
  const X = coerceArgToNumber(x, 'cosh', 1);
  return (exp(X) + exp(-X)) / 2;
}

/**
 * Handles deg.
 * @param {number} x - X.
 * @returns {number}
 */
function deg(x: LuaType): number {
  const X = coerceArgToNumber(x, 'deg', 1);
  return (X * 180) / Math.PI;
}

/**
 * Handles exp.
 * @param {number} x - X.
 * @returns {number}
 */
function exp(x: LuaType): number {
  const X = coerceArgToNumber(x, 'exp', 1);
  return Math.exp(X);
}

/**
 * Handles floor.
 * @param {number} x - X.
 * @returns {number}
 */
function floor(x: LuaType): number {
  const X = coerceArgToNumber(x, 'floor', 1);
  return Math.floor(X);
}

/**
 * Handles fmod.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {number}
 */
function fmod(x: LuaType, y: LuaType): number {
  const X = coerceArgToNumber(x, 'fmod', 1);
  const Y = coerceArgToNumber(y, 'fmod', 2);
  return X % Y;
}

/**
 * Handles frexp.
 * @param {number} x - X.
 * @returns {number[]}
 */
function frexp(x: LuaType): number[] {
  let X = coerceArgToNumber(x, 'frexp', 1);

  if (X === 0) {
    return [0, 0];
  }

  const delta = X > 0 ? 1 : -1;
  X *= delta;

  const exponent = Math.floor(Math.log(X) / Math.log(2)) + 1;
  const mantissa = X / Math.pow(2, exponent);

  return [mantissa * delta, exponent];
}

/**
 * Handles ldexp.
 * @param {LuaType} m - M.
 * @param {Event} e - E.
 * @returns {number}
 */
function ldexp(m: LuaType, e: LuaType): number {
  const M = coerceArgToNumber(m, 'ldexp', 1);
  const E = coerceArgToNumber(e, 'ldexp', 2);
  return M * Math.pow(2, E);
}

/**
 * Logs the value.
 * @param {number} x - X.
 * @param {LuaType} base - Base.
 * @returns {number}
 */
function log(x: LuaType, base?: LuaType): number {
  const X = coerceArgToNumber(x, 'log', 1);
  if (base === undefined) {
    return Math.log(X);
  } else {
    const B = coerceArgToNumber(base, 'log', 2);
    return Math.log(X) / Math.log(B);
  }
}

/**
 * Handles log10.
 * @param {number} x - X.
 * @returns {number}
 */
function log10(x: LuaType): number {
  const X = coerceArgToNumber(x, 'log10', 1);
  // v5.2: warn ('math.log10 is deprecated. Use math.log with 10 as its second argument instead.');
  return Math.log(X) / Math.log(10);
}

/**
 * Handles max.
 * @param {...*} args - Args.
 * @returns {number}
 */
function max(...args: LuaType[]): number {
  const ARGS = args.map((n, i) => coerceArgToNumber(n, 'max', i + 1));
  return Math.max(...ARGS);
}

/**
 * Handles min.
 * @param {...*} args - Args.
 * @returns {number}
 */
function min(...args: LuaType[]): number {
  const ARGS = args.map((n, i) => coerceArgToNumber(n, 'min', i + 1));
  return Math.min(...ARGS);
}

/**
 * Handles modf.
 * @param {number} x - X.
 * @returns {number[]}
 */
function modf(x: LuaType): number[] {
  const X = coerceArgToNumber(x, 'modf', 1);
  const intValue = Math.floor(X);
  const mantissa = X - intValue;
  return [intValue, mantissa];
}

/**
 * Handles pow.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {number}
 */
function pow(x: LuaType, y: LuaType): number {
  const X = coerceArgToNumber(x, 'pow', 1);
  const Y = coerceArgToNumber(y, 'pow', 2);
  return Math.pow(X, Y);
}

/**
 * Handles rad.
 * @param {number} x - X.
 * @returns {number}
 */
function rad(x: LuaType): number {
  const X = coerceArgToNumber(x, 'rad', 1);
  return (Math.PI / 180) * X;
}

/**
 * Handles random.
 * @param {number} min - Min.
 * @param {number} max - Max.
 * @returns {number}
 */
function random(min?: LuaType, max?: LuaType): number {
  if (min === undefined && max === undefined) return getRandom();
  const firstArg = coerceArgToNumber(min, 'random', 1);
  const MIN = max !== undefined ? firstArg : 1;
  const MAX = max !== undefined ? coerceArgToNumber(max, 'random', 2) : firstArg;

  if (MIN > MAX) throw new Error("bad argument #2 to 'random' (interval is empty)");
  return Math.floor(getRandom() * (MAX - MIN + 1) + MIN);
}

/**
 * Handles randomseed.
 * @param {number} x - X.
 */
function randomseed(x: LuaType): void {
  randomSeed = coerceArgToNumber(x, 'randomseed', 1);
}

/**
 * Handles sin.
 * @param {number} x - X.
 * @returns {number}
 */
function sin(x: LuaType): number {
  const X = coerceArgToNumber(x, 'sin', 1);
  return Math.sin(X);
}

/**
 * Handles sinh.
 * @param {number} x - X.
 * @returns {number}
 */
function sinh(x: LuaType): number {
  const X = coerceArgToNumber(x, 'sinh', 1);
  return (exp(X) - exp(-X)) / 2;
}

/**
 * Handles sqrt.
 * @param {number} x - X.
 * @returns {number}
 */
function sqrt(x: LuaType): number {
  const X = coerceArgToNumber(x, 'sqrt', 1);
  return Math.sqrt(X);
}

/**
 * Handles tan.
 * @param {number} x - X.
 * @returns {number}
 */
function tan(x: LuaType): number {
  const X = coerceArgToNumber(x, 'tan', 1);
  return Math.tan(X);
}

/**
 * Handles tanh.
 * @param {number} x - X.
 * @returns {number}
 */
function tanh(x: LuaType): number {
  const X = coerceArgToNumber(x, 'tanh', 1);
  return (exp(X) - exp(-X)) / (exp(X) + exp(-X));
}

/**
 * Handles tointeger.
 * @param {number} x - X.
 * @returns {number}
 */
function tointeger(x: LuaType): number {
  const X = coerceToNumber(x);
  if (X === undefined) return undefined;
  return Math.floor(X);
}

/**
 * Handles type.
 * @param {number} x - X.
 * @returns {string}
 */
function type(x: LuaType): string {
  const X = coerceToNumber(x);
  if (X === undefined) return undefined;
  if (tointeger(X) === X) return 'integer';
  return 'float';
}

/**
 * Handles ult.
 * @param {LuaType} m - M.
 * @param {number} n - N.
 * @returns {boolean}
 */
function ult(m: LuaType, n: LuaType): boolean {
  const M = coerceArgToNumber(m, 'ult', 1);
  const N = coerceArgToNumber(n, 'ult', 2);

  const toUnsigned = (n: number): number => n >>> 0;
  return toUnsigned(M) < toUnsigned(N);
}

/**
 * Creates lib math.
 * @returns {Table}
 */
function createLibMath(): Table {
  let envSeed = 1;

  const envGetRandom = (): number => {
    envSeed = (16807 * envSeed) % 2147483647;
    return envSeed / 2147483647;
  };

  const envRandom = (min?: LuaType, max?: LuaType): number => {
    if (min === undefined && max === undefined) return envGetRandom();
    const firstArg = coerceArgToNumber(min, 'random', 1);
    const MIN = max !== undefined ? firstArg : 1;
    const MAX = max !== undefined ? coerceArgToNumber(max, 'random', 2) : firstArg;

    if (MIN > MAX) throw new Error("bad argument #2 to 'random' (interval is empty)");
    return Math.floor(envGetRandom() * (MAX - MIN + 1) + MIN);
  };

  const envRandomseed = (x: LuaType): void => {
    envSeed = coerceArgToNumber(x, 'randomseed', 1) || 1;
  };

  return new Table({
    abs,
    acos,
    asin,
    atan,
    atan2,
    ceil,
    cos,
    cosh,
    deg,
    exp,
    floor,
    fmod,
    frexp,
    huge,
    ldexp,
    log,
    log10,
    max,
    min,
    maxinteger,
    mininteger,
    modf,
    pi,
    pow,
    rad,
    random: envRandom,
    randomseed: envRandomseed,
    sin,
    sinh,
    sqrt,
    tan,
    tanh,
    tointeger,
    type,
    ult,
  });
}

const libMath = createLibMath();

export { libMath, createLibMath };
