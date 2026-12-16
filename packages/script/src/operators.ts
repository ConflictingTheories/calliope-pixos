import { MetaMethods, Table } from './Table.js';
import { coerceToNumber, coerceToString, LuaType, coerceToBoolean } from './utils.js';
import { LuaError } from './LuaError.js';

/**
 * Handles binary arithmetic.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @param {string} metaMethodName - Meta method name.
 * @param {Function} callback - Callback.
 * @returns {R}
 */
const binaryArithmetic = <R extends boolean | number>(
  left: LuaType,
  right: LuaType,
  metaMethodName: MetaMethods,
  callback: (l: number, r: number) => R
): R => {
  const mm =
    (left instanceof Table && left.getMetaMethod(metaMethodName)) ||
    (right instanceof Table && right.getMetaMethod(metaMethodName));
  if (mm) return mm(left, right)[0];

  const L = coerceToNumber(left, 'attempt to perform arithmetic on a %type value');
  const R = coerceToNumber(right, 'attempt to perform arithmetic on a %type value');
  return callback(L, R);
};

/**
 * Handles binary boolean arithmetic.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @param {string} metaMethodName - Meta method name.
 * @param {Function} callback - Callback.
 * @returns {boolean}
 */
const binaryBooleanArithmetic = (
  left: LuaType,
  right: LuaType,
  metaMethodName: MetaMethods,
  callback: (l: LuaType, r: LuaType) => boolean
): boolean => {
  if (
    (typeof left === 'string' && typeof right === 'string') ||
    (typeof left === 'number' && typeof right === 'number')
  ) {
    return callback(left, right);
  }
  return binaryArithmetic<boolean>(left, right, metaMethodName, callback);
};

/**
 * extra.
 * @param {LuaType} value - Value.
 * @returns {boolean}
 */
const bool = (value: LuaType): boolean => coerceToBoolean(value);

/**
 * logical.
 * @param {LuaType} l - L.
 * @param {number} r - R.
 * @returns {LuaType}
 */
const and = (l: LuaType, r: LuaType): LuaType => (coerceToBoolean(l) ? r : l);
/**
 * Handles or.
 * @param {LuaType} l - L.
 * @param {number} r - R.
 * @returns {LuaType}
 */
const or = (l: LuaType, r: LuaType): LuaType => (coerceToBoolean(l) ? l : r);

/**
 * unary.
 * @param {LuaType} value - Value.
 * @returns {boolean}
 */
const not = (value: LuaType): boolean => !bool(value);

/**
 * Handles unm.
 * @param {LuaType} value - Value.
 * @returns {number}
 */
const unm = (value: LuaType): number => {
  const mm = value instanceof Table && value.getMetaMethod('__unm');
  if (mm) return mm(value)[0];

  return -1 * coerceToNumber(value, 'attempt to perform arithmetic on a %type value');
};

/**
 * Handles bnot.
 * @param {LuaType} value - Value.
 * @returns {number}
 */
const bnot = (value: LuaType): number => {
  const mm = value instanceof Table && value.getMetaMethod('__bnot');
  if (mm) return mm(value)[0];

  return ~coerceToNumber(value, 'attempt to perform arithmetic on a %type value');
};

/**
 * Handles len.
 * @param {LuaType} value - Value.
 * @returns {number}
 */
const len = (value: LuaType): number => {
  if (value instanceof Table) {
    const mm = value.getMetaMethod('__len');
    if (mm) return mm(value)[0];

    return value.getn();
  }

  if (typeof value === 'string') return value.length;

  throw new LuaError('attempt to get length of an unsupported value');

  // if (typeof value === 'object') {
  //     let length = 0
  //     for (const key in value) {
  //         if (hasOwnProperty(value, key)) {
  //             length += 1
  //         }
  //     }
  //     return length
  // }
};

/**
 * binary.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const add = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__add', (l, r) => l + r);

/**
 * Handles sub.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const sub = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__sub', (l, r) => l - r);

/**
 * Handles mul.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const mul = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__mul', (l, r) => l * r);

/**
 * Handles mod.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const mod = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__mod', (l, r) => {
    if (r === 0 || r === -Infinity || r === Infinity || isNaN(l) || isNaN(r)) return NaN;

    const absR = Math.abs(r);
    let result = Math.abs(l) % absR;

    if (l * r < 0) result = absR - result;
    if (r < 0) result *= -1;

    return result;
  });

/**
 * Handles pow.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const pow = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__pow', Math.pow);

/**
 * Handles div.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const div = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__div', (l, r) => {
    if (r === undefined) throw new LuaError('attempt to perform arithmetic on a nil value');
    return l / r;
  });

/**
 * Handles idiv.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const idiv = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__idiv', (l, r) => {
    if (r === undefined) throw new LuaError('attempt to perform arithmetic on a nil value');
    return Math.floor(l / r);
  });

/**
 * Handles band.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const band = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__band', (l, r) => l & r);

/**
 * Handles bor.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const bor = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__bor', (l, r) => l | r);

/**
 * Handles bxor.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const bxor = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__bxor', (l, r) => l ^ r);

/**
 * Handles shl.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const shl = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__shl', (l, r) => l << r);

/**
 * Handles shr.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {number}
 */
const shr = (left: LuaType, right: LuaType): number =>
  binaryArithmetic(left, right, '__shr', (l, r) => l >> r);

/**
 * Handles concat.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {string}
 */
const concat = (left: LuaType, right: LuaType): string => {
  const mm =
    (left instanceof Table && left.getMetaMethod('__concat')) ||
    (right instanceof Table && right.getMetaMethod('__concat'));
  if (mm) return mm(left, right)[0];

  const L = coerceToString(left, 'attempt to concatenate a %type value');
  const R = coerceToString(right, 'attempt to concatenate a %type value');
  return `${L}${R}`;
};

/**
 * Handles neq.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {boolean}
 */
const neq = (left: LuaType, right: LuaType): boolean => !eq(left, right);

/**
 * Handles eq.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {boolean}
 */
const eq = (left: LuaType, right: LuaType): boolean => {
  const mm =
    right !== left &&
    left instanceof Table &&
    right instanceof Table &&
    left.metatable === right.metatable &&
    left.getMetaMethod('__eq');

  if (mm) return !!mm(left, right)[0];

  return left === right;
};

/**
 * Handles lt.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {boolean}
 */
const lt = (left: LuaType, right: LuaType): boolean =>
  binaryBooleanArithmetic(left, right, '__lt', (l, r) => l < r);

/**
 * Handles le.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {boolean}
 */
const le = (left: LuaType, right: LuaType): boolean =>
  binaryBooleanArithmetic(left, right, '__le', (l, r) => l <= r);

/**
 * Handles gt.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {boolean}
 */
const gt = (left: LuaType, right: LuaType): boolean => !le(left, right);

/**
 * Handles ge.
 * @param {LuaType} left - Left.
 * @param {LuaType} right - Right.
 * @returns {boolean}
 */
const ge = (left: LuaType, right: LuaType): boolean => !lt(left, right);

const operators = {
  bool,
  and,
  or,
  not,
  unm,
  bnot,
  len,
  add,
  sub,
  mul,
  mod,
  pow,
  div,
  idiv,
  band,
  bor,
  bxor,
  shl,
  shr,
  concat,
  neq,
  eq,
  lt,
  le,
  gt,
  ge,
};

export { operators };
