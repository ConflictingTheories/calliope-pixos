/**
 * @fileoverview Zero-eval AST tree-walking interpreter for PixoScript (Lua 5.3).
 *
 * Eliminates `new Function` / `AsyncFunction` completely so Studio, Console,
 * and Tauri desktop builds run under strict CSP without `'unsafe-eval'`.
 */
import type luaparse from 'luaparse';
import { Scope } from './Scope.js';
import { Table } from './Table.js';
import { LuaError } from './LuaError.js';
import { operators } from './operators.js';
import { LuaType, coerceToNumber } from './utils.js';

export interface SyncRuntime {
  call: (f: Function | Table, ...args: LuaType[]) => LuaType[];
  get: (t: Table | string, v: LuaType) => LuaType;
  tick: () => void;
}

export interface AsyncRuntime {
  call: (f: Function | Table, ...args: LuaType[]) => Promise<LuaType[]>;
  get: (t: Table | string, v: LuaType) => LuaType;
  tick: () => void;
}

type Signal =
  | { kind: 'return'; values: LuaType[] }
  | { kind: 'break' }
  | { kind: 'goto'; label: string }
  | null;

const UNI_OP_MAP: Record<string, (v: LuaType) => LuaType> = {
  not: operators.not,
  '-': operators.unm,
  '~': operators.bnot,
  '#': operators.len,
};

const BIN_OP_MAP: Record<string, (l: LuaType, r: LuaType) => LuaType> = {
  '+': operators.add,
  '-': operators.sub,
  '*': operators.mul,
  '%': operators.mod,
  '^': operators.pow,
  '/': operators.div,
  '//': operators.idiv,
  '&': operators.band,
  '|': operators.bor,
  '~': operators.bxor,
  '<<': operators.shl,
  '>>': operators.shr,
  '..': operators.concat,
  '~=': operators.neq,
  '==': operators.eq,
  '<': operators.lt,
  '<=': operators.le,
  '>': operators.gt,
  '>=': operators.ge,
};

function isCallNode(
  node: luaparse.Expression
): node is luaparse.CallExpression | luaparse.TableCallExpression | luaparse.StringCallExpression {
  return (
    node.type === 'CallExpression' ||
    node.type === 'TableCallExpression' ||
    node.type === 'StringCallExpression'
  );
}

function returnsMultiple(node: luaparse.Expression): boolean {
  return isCallNode(node) || node.type === 'VarargLiteral';
}

function decodeLuaStringRaw(raw: string): string {
  const longMatch = /^\[(=*)\[([\s\S]*)\]\1\]$/.exec(raw);
  if (longMatch) {
    return longMatch[2].replace(/^\r?\n/, '');
  }
  const inner = raw.length >= 2 ? raw.slice(1, -1) : raw;
  return inner.replace(
    /\\(\r?\n|x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|z[ \t\r\n\f\v]*|\d{1,3}|[\s\S])/g,
    (_, esc: string) => {
      if (esc === '\n' || esc === '\r\n') return '\n';
      if (esc.startsWith('x')) return String.fromCharCode(parseInt(esc.slice(1), 16));
      if (esc.startsWith('u{')) return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
      if (esc.startsWith('z')) return '';
      if (/^\d+$/.test(esc)) return String.fromCharCode(parseInt(esc, 10) & 0xff);
      switch (esc) {
        case 'a':
          return '\x07';
        case 'b':
          return '\b';
        case 'f':
          return '\f';
        case 'n':
          return '\n';
        case 'r':
          return '\r';
        case 't':
          return '\t';
        case 'v':
          return '\v';
        default:
          return esc;
      }
    }
  );
}

function evalStringLiteral(node: luaparse.StringLiteral): string {
  if (node.value !== null && node.value !== undefined) {
    return node.value.replace(
      /([^\\])?\\(\d{1,3})/g,
      (_, pre, dec) => `${pre || ''}${String.fromCharCode(dec)}`
    );
  }
  return decodeLuaStringRaw(node.raw || '');
}

function buildLabelIndex(body: luaparse.Statement[]): Map<string, number> | null {
  let map: Map<string, number> | null = null;
  for (let i = 0; i < body.length; i += 1) {
    const stmt = body[i];
    if (stmt.type === 'LabelStatement') {
      if (!map) map = new Map();
      map.set(stmt.label.name, i);
    }
  }
  return map;
}

function setTarget(base: LuaType, key: LuaType, val: LuaType): void {
  if (!(base instanceof Table)) {
    throw new LuaError('attempt to index a non-table value');
  }
  base.set(key, val);
}

// ============================================================================
// SYNCHRONOUS AST EVALUATOR
// ============================================================================

function evalExprMultiSync(node: luaparse.Expression, scope: Scope, rt: SyncRuntime): LuaType[] {
  if (node.type === 'VarargLiteral') {
    return scope.getVarargs();
  }
  if (isCallNode(node)) {
    return evalCallSync(node, scope, rt);
  }
  return [evalExprSync(node, scope, rt)];
}

function evalExprListSync(nodes: luaparse.Expression[], scope: Scope, rt: SyncRuntime): LuaType[] {
  const out: LuaType[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (i === nodes.length - 1 && returnsMultiple(n)) {
      out.push(...evalExprMultiSync(n, scope, rt));
    } else {
      out.push(evalExprSync(n, scope, rt));
    }
  }
  return out;
}

function evalCallSync(
  node: luaparse.CallExpression | luaparse.TableCallExpression | luaparse.StringCallExpression,
  scope: Scope,
  rt: SyncRuntime
): LuaType[] {
  const args =
    node.type === 'CallExpression'
      ? evalExprListSync(node.arguments, scope, rt)
      : [
          evalExprSync(
            node.type === 'TableCallExpression' ? node.arguments : node.argument,
            scope,
            rt
          ),
        ];

  if (node.base.type === 'MemberExpression' && node.base.indexer === ':') {
    const selfVal = evalExprSync(node.base.base, scope, rt);
    const fn = rt.get(selfVal as Table | string, node.base.identifier.name) as Function | Table;
    return rt.call(fn, selfVal, ...args);
  }

  const fn = evalExprSync(node.base, scope, rt) as Function | Table;
  return rt.call(fn, ...args);
}

function makeFunctionSync(
  node: luaparse.FunctionDeclaration,
  closureScope: Scope,
  rt: SyncRuntime,
  hasSelf: boolean
): (...args: LuaType[]) => LuaType[] {
  return (...args: LuaType[]): LuaType[] => {
    const fnScope = closureScope.extend();
    let argIdx = 0;
    if (hasSelf) {
      fnScope.setLocal('self', args[argIdx]);
      argIdx += 1;
    }
    for (const param of node.parameters) {
      if (param.type === 'VarargLiteral') {
        fnScope.setVarargs(args.slice(argIdx));
      } else {
        fnScope.setLocal(param.name, args[argIdx]);
        argIdx += 1;
      }
    }
    const sig = execBlockSync(node.body, fnScope, rt);
    if (sig && sig.kind === 'return') return sig.values;
    return [];
  };
}

function evalExprSync(node: luaparse.Expression, scope: Scope, rt: SyncRuntime): LuaType {
  switch (node.type) {
    case 'Identifier':
      return scope.get(node.name);
    case 'StringLiteral':
      return evalStringLiteral(node);
    case 'NumericLiteral':
      return node.value;
    case 'BooleanLiteral':
      return node.value;
    case 'NilLiteral':
      return undefined;
    case 'VarargLiteral':
      return scope.getVarargs()[0];
    case 'FunctionDeclaration':
      return makeFunctionSync(node, scope, rt, false);
    case 'TableConstructorExpression': {
      const t = new Table();
      const fields = node.fields;
      for (let i = 0; i < fields.length; i += 1) {
        const field = fields[i];
        if (field.type === 'TableKey') {
          t.rawset(evalExprSync(field.key, scope, rt), evalExprSync(field.value, scope, rt));
        } else if (field.type === 'TableKeyString') {
          t.rawset(field.key.name, evalExprSync(field.value, scope, rt));
        } else if (field.type === 'TableValue') {
          if (i === fields.length - 1 && returnsMultiple(field.value)) {
            t.insert(...evalExprMultiSync(field.value, scope, rt));
          } else {
            t.insert(evalExprSync(field.value, scope, rt));
          }
        }
      }
      return t;
    }
    case 'UnaryExpression': {
      const op = UNI_OP_MAP[node.operator];
      if (!op) throw new LuaError(`Unhandled unary operator: ${node.operator}`);
      return op(evalExprSync(node.argument, scope, rt));
    }
    case 'BinaryExpression': {
      const op = BIN_OP_MAP[node.operator];
      if (!op) throw new LuaError(`Unhandled binary operator: ${node.operator}`);
      const left = evalExprSync(node.left, scope, rt);
      const right = evalExprSync(node.right, scope, rt);
      return op(left, right);
    }
    case 'LogicalExpression': {
      const left = evalExprSync(node.left, scope, rt);
      if (node.operator === 'and') {
        return operators.bool(left) ? evalExprSync(node.right, scope, rt) : left;
      }
      if (node.operator === 'or') {
        return operators.bool(left) ? left : evalExprSync(node.right, scope, rt);
      }
      throw new LuaError(`Unhandled logical operator: ${node.operator}`);
    }
    case 'MemberExpression': {
      const base = evalExprSync(node.base, scope, rt);
      return rt.get(base as Table | string, node.identifier.name);
    }
    case 'IndexExpression': {
      const base = evalExprSync(node.base, scope, rt);
      const index = evalExprSync(node.index, scope, rt);
      return rt.get(base as Table | string, index);
    }
    case 'CallExpression':
    case 'TableCallExpression':
    case 'StringCallExpression':
      return evalCallSync(node, scope, rt)[0];
    default:
      throw new LuaError(`Unhandled expression type: ${(node as luaparse.Node).type}`);
  }
}

function execStmtSync(stmt: luaparse.Statement, scope: Scope, rt: SyncRuntime): Signal {
  switch (stmt.type) {
    case 'LabelStatement':
      return null;
    case 'BreakStatement':
      return { kind: 'break' };
    case 'GotoStatement':
      return { kind: 'goto', label: stmt.label.name };
    case 'ReturnStatement':
      return { kind: 'return', values: evalExprListSync(stmt.arguments, scope, rt) };
    case 'CallStatement':
      evalCallSync(stmt.expression, scope, rt);
      return null;
    case 'DoStatement':
      return execBlockSync(stmt.body, scope.extend(), rt);
    case 'IfStatement': {
      for (const clause of stmt.clauses) {
        if (clause.type === 'ElseClause') {
          return execBlockSync(clause.body, scope.extend(), rt);
        }
        if (operators.bool(evalExprSync(clause.condition, scope, rt))) {
          return execBlockSync(clause.body, scope.extend(), rt);
        }
      }
      return null;
    }
    case 'WhileStatement': {
      while (operators.bool(evalExprSync(stmt.condition, scope, rt))) {
        rt.tick();
        const sig = execBlockSync(stmt.body, scope.extend(), rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
      }
      return null;
    }
    case 'RepeatStatement': {
      for (;;) {
        rt.tick();
        const inner = scope.extend();
        const sig = execBlockSync(stmt.body, inner, rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
        if (operators.bool(evalExprSync(stmt.condition, inner, rt))) break;
      }
      return null;
    }
    case 'ForNumericStatement': {
      const start = coerceToNumber(
        evalExprSync(stmt.start, scope, rt),
        "'for' initial value must be a number"
      );
      const end = coerceToNumber(evalExprSync(stmt.end, scope, rt), "'for' limit must be a number");
      const step =
        stmt.step === null
          ? 1
          : coerceToNumber(evalExprSync(stmt.step, scope, rt), "'for' step must be a number");
      const varName = stmt.variable.name;
      for (let v = start; step > 0 ? v <= end : v >= end; v += step) {
        rt.tick();
        const iterScope = scope.extend();
        iterScope.setLocal(varName, v);
        const sig = execBlockSync(stmt.body, iterScope, rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
      }
      return null;
    }
    case 'ForGenericStatement': {
      const [iterator, state, init] = evalExprListSync(stmt.iterators, scope, rt);
      let control = init;
      for (;;) {
        const res = rt.call(iterator as Function | Table, state, control);
        if (res[0] === undefined) break;
        control = res[0];
        rt.tick();
        const iterScope = scope.extend();
        for (let i = 0; i < stmt.variables.length; i += 1) {
          iterScope.setLocal(stmt.variables[i].name, res[i]);
        }
        const sig = execBlockSync(stmt.body, iterScope, rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
      }
      return null;
    }
    case 'LocalStatement': {
      const vals = evalExprListSync(stmt.init, scope, rt);
      for (let i = 0; i < stmt.variables.length; i += 1) {
        scope.setLocal(stmt.variables[i].name, vals[i]);
      }
      return null;
    }
    case 'AssignmentStatement': {
      // Evaluate LHS targets first, then RHS values, then assign (Lua 5.3 semantics)
      const targets: Array<
        { kind: 'id'; name: string } | { kind: 'table'; base: LuaType; key: LuaType }
      > = stmt.variables.map(v => {
        if (v.type === 'Identifier') {
          return { kind: 'id', name: v.name };
        }
        if (v.type === 'MemberExpression') {
          return { kind: 'table', base: evalExprSync(v.base, scope, rt), key: v.identifier.name };
        }
        if (v.type === 'IndexExpression') {
          return {
            kind: 'table',
            base: evalExprSync(v.base, scope, rt),
            key: evalExprSync(v.index, scope, rt),
          };
        }
        throw new LuaError(`Invalid assignment target: ${(v as luaparse.Node).type}`);
      });
      const vals = evalExprListSync(stmt.init, scope, rt);
      for (let i = 0; i < targets.length; i += 1) {
        const t = targets[i];
        if (t.kind === 'id') {
          scope.set(t.name, vals[i]);
        } else {
          setTarget(t.base, t.key, vals[i]);
        }
      }
      return null;
    }
    case 'FunctionDeclaration': {
      if (stmt.identifier === null) return null;
      if (stmt.identifier.type === 'Identifier') {
        if (stmt.isLocal) {
          // Define local first so recursive local functions see themselves
          scope.setLocal(stmt.identifier.name, undefined);
          scope.setLocal(stmt.identifier.name, makeFunctionSync(stmt, scope, rt, false));
        } else {
          scope.set(stmt.identifier.name, makeFunctionSync(stmt, scope, rt, false));
        }
        return null;
      }
      const isMethod = stmt.identifier.indexer === ':';
      const base = evalExprSync(stmt.identifier.base, scope, rt);
      const key = stmt.identifier.identifier.name;
      setTarget(base, key, makeFunctionSync(stmt, scope, rt, isMethod));
      return null;
    }
    default:
      throw new LuaError(`Unhandled statement type: ${(stmt as luaparse.Node).type}`);
  }
}

function execBlockSync(body: luaparse.Statement[], scope: Scope, rt: SyncRuntime): Signal {
  const labels = buildLabelIndex(body);
  for (let i = 0; i < body.length; i += 1) {
    const sig = execStmtSync(body[i], scope, rt);
    if (!sig) continue;
    if (sig.kind === 'goto' && labels && labels.has(sig.label)) {
      rt.tick();
      i = labels.get(sig.label)!;
      continue;
    }
    return sig;
  }
  return null;
}

export function evalChunkSync(ast: luaparse.Chunk, globalScope: Scope, rt: SyncRuntime): LuaType[] {
  const sig = execBlockSync(ast.body, globalScope, rt);
  if (sig && sig.kind === 'return') return sig.values;
  return [undefined];
}

// ============================================================================
// ASYNCHRONOUS AST EVALUATOR (coroutine / Promise-yielding host bindings)
// ============================================================================

async function evalExprMultiAsync(
  node: luaparse.Expression,
  scope: Scope,
  rt: AsyncRuntime
): Promise<LuaType[]> {
  if (node.type === 'VarargLiteral') {
    return scope.getVarargs();
  }
  if (isCallNode(node)) {
    return evalCallAsync(node, scope, rt);
  }
  return [await evalExprAsync(node, scope, rt)];
}

async function evalExprListAsync(
  nodes: luaparse.Expression[],
  scope: Scope,
  rt: AsyncRuntime
): Promise<LuaType[]> {
  const out: LuaType[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (i === nodes.length - 1 && returnsMultiple(n)) {
      out.push(...(await evalExprMultiAsync(n, scope, rt)));
    } else {
      out.push(await evalExprAsync(n, scope, rt));
    }
  }
  return out;
}

async function evalCallAsync(
  node: luaparse.CallExpression | luaparse.TableCallExpression | luaparse.StringCallExpression,
  scope: Scope,
  rt: AsyncRuntime
): Promise<LuaType[]> {
  const args =
    node.type === 'CallExpression'
      ? await evalExprListAsync(node.arguments, scope, rt)
      : [
          await evalExprAsync(
            node.type === 'TableCallExpression' ? node.arguments : node.argument,
            scope,
            rt
          ),
        ];

  if (node.base.type === 'MemberExpression' && node.base.indexer === ':') {
    const selfVal = await evalExprAsync(node.base.base, scope, rt);
    const fn = rt.get(selfVal as Table | string, node.base.identifier.name) as Function | Table;
    return rt.call(fn, selfVal, ...args);
  }

  const fn = (await evalExprAsync(node.base, scope, rt)) as Function | Table;
  return rt.call(fn, ...args);
}

function makeFunctionAsync(
  node: luaparse.FunctionDeclaration,
  closureScope: Scope,
  rt: AsyncRuntime,
  hasSelf: boolean
): (...args: LuaType[]) => Promise<LuaType[]> {
  return async (...args: LuaType[]): Promise<LuaType[]> => {
    const fnScope = closureScope.extend();
    let argIdx = 0;
    if (hasSelf) {
      fnScope.setLocal('self', args[argIdx]);
      argIdx += 1;
    }
    for (const param of node.parameters) {
      if (param.type === 'VarargLiteral') {
        fnScope.setVarargs(args.slice(argIdx));
      } else {
        fnScope.setLocal(param.name, args[argIdx]);
        argIdx += 1;
      }
    }
    const sig = await execBlockAsync(node.body, fnScope, rt);
    if (sig && sig.kind === 'return') return sig.values;
    return [];
  };
}

async function evalExprAsync(
  node: luaparse.Expression,
  scope: Scope,
  rt: AsyncRuntime
): Promise<LuaType> {
  switch (node.type) {
    case 'Identifier':
      return scope.get(node.name);
    case 'StringLiteral':
      return evalStringLiteral(node);
    case 'NumericLiteral':
      return node.value;
    case 'BooleanLiteral':
      return node.value;
    case 'NilLiteral':
      return undefined;
    case 'VarargLiteral':
      return scope.getVarargs()[0];
    case 'FunctionDeclaration':
      return makeFunctionAsync(node, scope, rt, false);
    case 'TableConstructorExpression': {
      const t = new Table();
      const fields = node.fields;
      for (let i = 0; i < fields.length; i += 1) {
        const field = fields[i];
        if (field.type === 'TableKey') {
          const k = await evalExprAsync(field.key, scope, rt);
          const v = await evalExprAsync(field.value, scope, rt);
          t.rawset(k, v);
        } else if (field.type === 'TableKeyString') {
          t.rawset(field.key.name, await evalExprAsync(field.value, scope, rt));
        } else if (field.type === 'TableValue') {
          if (i === fields.length - 1 && returnsMultiple(field.value)) {
            t.insert(...(await evalExprMultiAsync(field.value, scope, rt)));
          } else {
            t.insert(await evalExprAsync(field.value, scope, rt));
          }
        }
      }
      return t;
    }
    case 'UnaryExpression': {
      const op = UNI_OP_MAP[node.operator];
      if (!op) throw new LuaError(`Unhandled unary operator: ${node.operator}`);
      return op(await evalExprAsync(node.argument, scope, rt));
    }
    case 'BinaryExpression': {
      const op = BIN_OP_MAP[node.operator];
      if (!op) throw new LuaError(`Unhandled binary operator: ${node.operator}`);
      const left = await evalExprAsync(node.left, scope, rt);
      const right = await evalExprAsync(node.right, scope, rt);
      return op(left, right);
    }
    case 'LogicalExpression': {
      const left = await evalExprAsync(node.left, scope, rt);
      if (node.operator === 'and') {
        return operators.bool(left) ? evalExprAsync(node.right, scope, rt) : left;
      }
      if (node.operator === 'or') {
        return operators.bool(left) ? left : evalExprAsync(node.right, scope, rt);
      }
      throw new LuaError(`Unhandled logical operator: ${node.operator}`);
    }
    case 'MemberExpression': {
      const base = await evalExprAsync(node.base, scope, rt);
      return rt.get(base as Table | string, node.identifier.name);
    }
    case 'IndexExpression': {
      const base = await evalExprAsync(node.base, scope, rt);
      const index = await evalExprAsync(node.index, scope, rt);
      return rt.get(base as Table | string, index);
    }
    case 'CallExpression':
    case 'TableCallExpression':
    case 'StringCallExpression':
      return (await evalCallAsync(node, scope, rt))[0];
    default:
      throw new LuaError(`Unhandled expression type: ${(node as luaparse.Node).type}`);
  }
}

async function execStmtAsync(
  stmt: luaparse.Statement,
  scope: Scope,
  rt: AsyncRuntime
): Promise<Signal> {
  switch (stmt.type) {
    case 'LabelStatement':
      return null;
    case 'BreakStatement':
      return { kind: 'break' };
    case 'GotoStatement':
      return { kind: 'goto', label: stmt.label.name };
    case 'ReturnStatement':
      return { kind: 'return', values: await evalExprListAsync(stmt.arguments, scope, rt) };
    case 'CallStatement':
      await evalCallAsync(stmt.expression, scope, rt);
      return null;
    case 'DoStatement':
      return execBlockAsync(stmt.body, scope.extend(), rt);
    case 'IfStatement': {
      for (const clause of stmt.clauses) {
        if (clause.type === 'ElseClause') {
          return execBlockAsync(clause.body, scope.extend(), rt);
        }
        if (operators.bool(await evalExprAsync(clause.condition, scope, rt))) {
          return execBlockAsync(clause.body, scope.extend(), rt);
        }
      }
      return null;
    }
    case 'WhileStatement': {
      while (operators.bool(await evalExprAsync(stmt.condition, scope, rt))) {
        rt.tick();
        const sig = await execBlockAsync(stmt.body, scope.extend(), rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
      }
      return null;
    }
    case 'RepeatStatement': {
      for (;;) {
        rt.tick();
        const inner = scope.extend();
        const sig = await execBlockAsync(stmt.body, inner, rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
        if (operators.bool(await evalExprAsync(stmt.condition, inner, rt))) break;
      }
      return null;
    }
    case 'ForNumericStatement': {
      const start = coerceToNumber(
        await evalExprAsync(stmt.start, scope, rt),
        "'for' initial value must be a number"
      );
      const end = coerceToNumber(
        await evalExprAsync(stmt.end, scope, rt),
        "'for' limit must be a number"
      );
      const step =
        stmt.step === null
          ? 1
          : coerceToNumber(
              await evalExprAsync(stmt.step, scope, rt),
              "'for' step must be a number"
            );
      const varName = stmt.variable.name;
      for (let v = start; step > 0 ? v <= end : v >= end; v += step) {
        rt.tick();
        const iterScope = scope.extend();
        iterScope.setLocal(varName, v);
        const sig = await execBlockAsync(stmt.body, iterScope, rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
      }
      return null;
    }
    case 'ForGenericStatement': {
      const [iterator, state, init] = await evalExprListAsync(stmt.iterators, scope, rt);
      let control = init;
      for (;;) {
        const res = await rt.call(iterator as Function | Table, state, control);
        if (res[0] === undefined) break;
        control = res[0];
        rt.tick();
        const iterScope = scope.extend();
        for (let i = 0; i < stmt.variables.length; i += 1) {
          iterScope.setLocal(stmt.variables[i].name, res[i]);
        }
        const sig = await execBlockAsync(stmt.body, iterScope, rt);
        if (sig) {
          if (sig.kind === 'break') break;
          return sig;
        }
      }
      return null;
    }
    case 'LocalStatement': {
      const vals = await evalExprListAsync(stmt.init, scope, rt);
      for (let i = 0; i < stmt.variables.length; i += 1) {
        scope.setLocal(stmt.variables[i].name, vals[i]);
      }
      return null;
    }
    case 'AssignmentStatement': {
      const targets: Array<
        { kind: 'id'; name: string } | { kind: 'table'; base: LuaType; key: LuaType }
      > = [];
      for (const v of stmt.variables) {
        if (v.type === 'Identifier') {
          targets.push({ kind: 'id', name: v.name });
        } else if (v.type === 'MemberExpression') {
          targets.push({
            kind: 'table',
            base: await evalExprAsync(v.base, scope, rt),
            key: v.identifier.name,
          });
        } else if (v.type === 'IndexExpression') {
          targets.push({
            kind: 'table',
            base: await evalExprAsync(v.base, scope, rt),
            key: await evalExprAsync(v.index, scope, rt),
          });
        } else {
          throw new LuaError(`Invalid assignment target: ${(v as luaparse.Node).type}`);
        }
      }
      const vals = await evalExprListAsync(stmt.init, scope, rt);
      for (let i = 0; i < targets.length; i += 1) {
        const t = targets[i];
        if (t.kind === 'id') {
          scope.set(t.name, vals[i]);
        } else {
          setTarget(t.base, t.key, vals[i]);
        }
      }
      return null;
    }
    case 'FunctionDeclaration': {
      if (stmt.identifier === null) return null;
      if (stmt.identifier.type === 'Identifier') {
        if (stmt.isLocal) {
          scope.setLocal(stmt.identifier.name, undefined);
          scope.setLocal(stmt.identifier.name, makeFunctionAsync(stmt, scope, rt, false));
        } else {
          scope.set(stmt.identifier.name, makeFunctionAsync(stmt, scope, rt, false));
        }
        return null;
      }
      const isMethod = stmt.identifier.indexer === ':';
      const base = await evalExprAsync(stmt.identifier.base, scope, rt);
      const key = stmt.identifier.identifier.name;
      setTarget(base, key, makeFunctionAsync(stmt, scope, rt, isMethod));
      return null;
    }
    default:
      throw new LuaError(`Unhandled statement type: ${(stmt as luaparse.Node).type}`);
  }
}

async function execBlockAsync(
  body: luaparse.Statement[],
  scope: Scope,
  rt: AsyncRuntime
): Promise<Signal> {
  const labels = buildLabelIndex(body);
  for (let i = 0; i < body.length; i += 1) {
    const sig = await execStmtAsync(body[i], scope, rt);
    if (!sig) continue;
    if (sig.kind === 'goto' && labels && labels.has(sig.label)) {
      rt.tick();
      i = labels.get(sig.label)!;
      continue;
    }
    return sig;
  }
  return null;
}

export async function evalChunkAsync(
  ast: luaparse.Chunk,
  globalScope: Scope,
  rt: AsyncRuntime
): Promise<LuaType[]> {
  const sig = await execBlockAsync(ast.body, globalScope, rt);
  if (sig && sig.kind === 'return') return sig.values;
  return [undefined];
}
