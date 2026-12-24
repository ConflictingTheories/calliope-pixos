/**
 * @fileoverview Lua 5.3 AST-to-JavaScript transpiler for PixoScript.
 */
import luaparse from 'luaparse';

type Block =
  | luaparse.IfClause
  | luaparse.ElseifClause
  | luaparse.ElseClause
  | luaparse.WhileStatement
  | luaparse.DoStatement
  | luaparse.RepeatStatement
  | luaparse.FunctionDeclaration
  | luaparse.ForNumericStatement
  | luaparse.ForGenericStatement
  | luaparse.Chunk;

/**
 * Checks whether block.
 * @param {HTMLElement} node - Node.
 * @returns {boolean}
 */
const isBlock = (node: luaparse.Node): node is Block =>
  node.type === 'IfClause' ||
  node.type === 'ElseifClause' ||
  node.type === 'ElseClause' ||
  node.type === 'WhileStatement' ||
  node.type === 'DoStatement' ||
  node.type === 'RepeatStatement' ||
  node.type === 'FunctionDeclaration' ||
  node.type === 'ForNumericStatement' ||
  node.type === 'ForGenericStatement' ||
  node.type === 'Chunk';

class MemExpr extends String {
  public base: string | MemExpr;
  public property: string | MemExpr;

  /**
   * @param {string | MemExpr} base - Base.
   * @param {string | MemExpr} property - Property.
   */
  public constructor(base: string | MemExpr, property: string | MemExpr) {
    super();
    this.base = base;
    this.property = property;
  }

  /**
   * Gets the value.
   * @returns {string}
   */
  public get(): string {
    return `__lua.get(${this.base}, ${this.property})`;
  }

  /**
   * Sets the value.
   * @param {string | MemExpr} value - Value.
   * @returns {string}
   */
  public set(value: string | MemExpr): string {
    return `${this.base}.set(${this.property}, ${value})`;
  }

  /**
   * Sets fn.
   * @returns {string}
   */
  public setFn(): string {
    return `${this.base}.setFn(${this.property})`;
  }

  /**
   * Returns a string representation of this instance.
   * @returns {string}
   */
  public toString(): string {
    return this.get();
  }

  /**
   * @returns {string}
   */
  public valueOf(): string {
    return this.get();
  }
}

const UNI_OP_MAP = {
  not: 'not',
  '-': 'unm',
  '~': 'bnot',
  '#': 'len',
};

const BIN_OP_MAP = {
  '+': 'add',
  '-': 'sub',
  '*': 'mul',
  '%': 'mod',
  '^': 'pow',
  '/': 'div',
  '//': 'idiv',
  '&': 'band',
  '|': 'bor',
  '~': 'bxor',
  '<<': 'shl',
  '>>': 'shr',
  '..': 'concat',
  '~=': 'neq',
  '==': 'eq',
  '<': 'lt',
  '<=': 'le',
  '>': 'gt',
  '>=': 'ge',
};

let asyncMode = false;

/**
 * @param {HTMLElement} node - Node.
 * @returns {string|MemExpr}
 */
const generate = (node: luaparse.Node): string | MemExpr => {
  switch (node.type) {
    case 'LabelStatement': {
      return `case '${node.label.name}': label = undefined`;
    }

    case 'BreakStatement': {
      return 'break';
    }

    case 'GotoStatement': {
      return `label = '${node.label.name}'; continue`;
    }

    case 'ReturnStatement': {
      const args = parseExpressions(node.arguments);
      return `return ${args}`;
    }

    case 'IfStatement': {
      const clauses = node.clauses.map(clause => generate(clause));
      return clauses.join(' else ');
    }

    case 'IfClause':
    case 'ElseifClause': {
      const condition = expression(node.condition);
      const body = parseBody(node);
      return `if (__lua.bool(${condition})) {\n${body}\n}`;
    }

    case 'ElseClause': {
      const body = parseBody(node);
      return `{\n${body}\n}`;
    }

    case 'WhileStatement': {
      const condition = expression(node.condition);
      const body = parseBody(node);
      return `while (__lua.bool(${condition})) {\n__lua.tick();\n${body}\n}`;
    }

    case 'DoStatement': {
      const body = parseBody(node);
      return `\n${body}\n`;
    }

    case 'RepeatStatement': {
      const condition = expression(node.condition);
      const body = parseBody(node);
      return `do {\n__lua.tick();\n${body}\n} while (!__lua.bool(${condition}))`;
    }

    case 'LocalStatement': {
      return parseAssignments(node);
    }

    case 'AssignmentStatement': {
      return parseAssignments(node);
    }

    case 'CallStatement': {
      return generate(node.expression);
    }

    case 'FunctionDeclaration': {
      const getFuncDef = (params: string[]): string => {
        const paramStr = ['let vars', 'let vals', 'let label', ...params].join(';\n');
        const body = parseBody(node, paramStr);
        const argsStr = params.length === 0 ? '' : '...args';
        const returnStr =
          node.body.findIndex(node => node.type === 'ReturnStatement') === -1 ? '\nreturn []' : '';
        const fnPrefix = asyncMode ? 'async ' : '';
        return `${fnPrefix}(${argsStr}) => {\n${body}${returnStr}\n}`;
      };

      const params = node.parameters.map(param => {
        if (param.type === 'VarargLiteral') {
          return `$${nodeToScope.get(param)}.setVarargs(args)`;
        }
        return `$${nodeToScope.get(param)}.setLocal('${param.name}', args.shift())`;
      });

      // anonymous function
      if (node.identifier === null) return getFuncDef(params);

      if (node.identifier.type === 'Identifier') {
        const scope = nodeToScope.get(node.identifier);
        const setStr = node.isLocal ? 'setLocal' : 'set';
        return `$${scope}.${setStr}('${node.identifier.name}', ${getFuncDef(params)})`;
      }

      const identifier = generate(node.identifier) as MemExpr;
      if (node.identifier.indexer === ':') {
        params.unshift(`$${nodeToScope.get(node)}.setLocal('self', args.shift())`);
      }
      return identifier.set(getFuncDef(params));
    }

    case 'ForNumericStatement': {
      const varName = node.variable.name;
      const start = expression(node.start);
      const end = expression(node.end);
      const step = node.step === null ? 1 : expression(node.step);
      const init = `let __for_v = ${start}, __for_end = ${end}, __for_step = ${step}`;
      const cond = `__for_step > 0 ? __for_v <= __for_end : __for_v >= __for_end`;
      const after = `__for_v += __for_step`;
      const varInit = `$${nodeToScope.get(node.variable)}.setLocal('${varName}', __for_v);`;
      const body = parseBody(node, varInit);

      return `for (${init}; ${cond}; ${after}) {\n__lua.tick();\n${body}\n}`;
    }

    case 'ForGenericStatement': {
      const iterators = parseExpressions(node.iterators);

      const variables = node.variables
        .map((variable, index) => {
          return `$${nodeToScope.get(variable)}.setLocal('${variable.name}', res[${index}])`;
        })
        .join(';\n');

      const body = parseBody(node, variables);

      const callExpr = asyncMode ? 'await __lua.call' : '__lua.call';
      return `for (let [iterator, table, next] = ${iterators}, res = ${callExpr}(iterator, table, next); res[0] !== undefined; res = ${callExpr}(iterator, table, res[0])) {\n__lua.tick();\n${body}\n}`;
    }

    case 'Chunk': {
      const body = parseBody(node);
      return `'use strict';\nconst $0 = __lua.globalScope;\nlet vars;\nlet vals;\nlet label;\n\n${body}`;
    }

    case 'Identifier': {
      return `$${nodeToScope.get(node)}.get('${node.name}')`;
    }

    case 'StringLiteral': {
      const decodeLuaStringRaw = (raw: string): string => {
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
      };

      const text =
        node.value !== null && node.value !== undefined
          ? node.value.replace(
              /([^\\])?\\(\d{1,3})/g,
              (_, pre, dec) => `${pre || ''}${String.fromCharCode(dec)}`
            )
          : decodeLuaStringRaw(node.raw || '');

      const S = text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

      return `\`${S}\``;
    }

    case 'NumericLiteral': {
      return node.value.toString();
    }

    case 'BooleanLiteral': {
      return node.value ? 'true' : 'false';
    }

    case 'NilLiteral': {
      return 'undefined';
    }

    case 'VarargLiteral': {
      return `$${nodeToScope.get(node)}.getVarargs()`;
    }

    case 'TableConstructorExpression': {
      if (node.fields.length === 0) return 'new __lua.Table()';

      const fields = node.fields
        .map((field, index, arr) => {
          if (field.type === 'TableKey') {
            return `t.rawset(${expression(field.key)}, ${expression(field.value)})`;
          }

          if (field.type === 'TableKeyString') {
            return `t.rawset('${field.key.name}', ${expression(field.value)})`;
          }

          if (field.type === 'TableValue') {
            if (index === arr.length - 1 && ExpressionReturnsArray(field.value)) {
              return `t.insert(...${generate(field.value)})`;
            }
            return `t.insert(${expression(field.value)})`;
          }
        })
        .join(';\n');

      return asyncMode
        ? `(await __lua.buildTable(async t => {\n${fields}\n}))`
        : `new __lua.Table(t => {\n${fields}\n})`;
    }

    case 'UnaryExpression': {
      const operator = UNI_OP_MAP[node.operator];
      const argument = expression(node.argument);

      if (!operator) {
        throw new Error(`Unhandled unary operator: ${node.operator}`);
      }

      return `__lua.${operator}(${argument})`;
    }

    case 'BinaryExpression': {
      const left = expression(node.left);
      const right = expression(node.right);
      const operator = BIN_OP_MAP[node.operator];

      if (!operator) {
        throw new Error(`Unhandled binary operator: ${node.operator}`);
      }

      return `__lua.${operator}(${left}, ${right})`;
    }

    case 'LogicalExpression': {
      const left = expression(node.left);
      const right = expression(node.right);
      const operator = node.operator;

      if (operator === 'and') {
        return asyncMode
          ? `(await (async (__l) => __lua.bool(__l) ? (${right}) : __l)(${left}))`
          : `((__l) => __lua.bool(__l) ? (${right}) : __l)(${left})`;
      }
      if (operator === 'or') {
        return asyncMode
          ? `(await (async (__l) => __lua.bool(__l) ? __l : (${right}))(${left}))`
          : `((__l) => __lua.bool(__l) ? __l : (${right}))(${left})`;
      }
      throw new Error(`Unhandled logical operator: ${node.operator}`);
    }
    case 'MemberExpression': {
      const base = expression(node.base);
      return new MemExpr(base, `'${node.identifier.name}'`);
    }

    case 'IndexExpression': {
      const base = expression(node.base);
      const index = expression(node.index);
      return new MemExpr(base, index);
    }

    case 'CallExpression':
    case 'TableCallExpression':
    case 'StringCallExpression': {
      const functionName = expression(node.base);
      const args =
        node.type === 'CallExpression'
          ? parseExpressionList(node.arguments).join(', ')
          : expression(node.type === 'TableCallExpression' ? node.arguments : node.argument);

      const callPrefix = asyncMode ? 'await __lua.call' : '__lua.call';
      if (
        functionName instanceof MemExpr &&
        node.base.type === 'MemberExpression' &&
        node.base.indexer === ':'
      ) {
        const baseExpr = expression(node.base.base);
        const methodName = node.base.identifier.name;
        const extraArgs = args ? `, ${args}` : '';
        return asyncMode
          ? `(await (async (__self) => ${callPrefix}(__lua.get(__self, '${methodName}'), __self${extraArgs}))(${baseExpr}))`
          : `((__self) => ${callPrefix}(__lua.get(__self, '${methodName}'), __self${extraArgs}))(${baseExpr})`;
      }

      return `${callPrefix}(${functionName}, ${args})`;
    }

    default:
      throw new Error(`No generator found for: ${node.type}`);
  }
};

/**
 * Parses body.
 * @param {HTMLElement} node - Node.
 * @param {string} [header] - Header.
 * @returns {string}
 */
const parseBody = (node: Block, header = ''): string => {
  const scope = nodeToScope.get(node);
  const scopeDef =
    scope === undefined ? '' : `const $${scope} = $${scopeToParentScope.get(scope)}.extend();`;

  const body = node.body.map(statement => generate(statement)).join(';\n');
  const headerDef = header ? `${header};` : '';
  const bodyDef = body ? `${body};` : '';

  const goto = nodeToGoto.get(node);
  if (goto === undefined) return `${scopeDef}\n${headerDef}\n${bodyDef}`;

  const gotoHeader = `L${goto}: do { switch(label) { case undefined:`;
  const gotoParent = gotoToParentGoto.get(goto);
  const def = gotoParent === undefined ? '' : `break; default: continue L${gotoParent}\n`;
  const footer = `${def}} } while (label)`;

  return `${scopeDef}\n${gotoHeader}\n${headerDef}\n${bodyDef}\n${footer}`;
};

/**
 * @param {HTMLElement} node - Node.
 * @returns {string}
 */
const expression = (node: luaparse.Expression): string | MemExpr => {
  const v = generate(node);
  if (ExpressionReturnsArray(node)) return asyncMode ? `(${v})[0]` : `${v}[0]`;
  return v;
};

/**
 * Parses expressions.
 * @param {luaparse.Expression[]} expressions - Expressions.
 * @returns {string}
 */
const parseExpressions = (expressions: luaparse.Expression[]): string | MemExpr => {
  // return the `array` directly instead of `[...array]`
  if (expressions.length === 1 && ExpressionReturnsArray(expressions[0])) {
    return generate(expressions[0]);
  }

  return `[${parseExpressionList(expressions).join(', ')}]`;
};

/**
 * Parses expression list.
 * @param {luaparse.Expression[]} expressions - Expressions.
 * @returns {(string | MemExpr)[]}
 */
const parseExpressionList = (expressions: luaparse.Expression[]): (string | MemExpr)[] => {
  return expressions.map((node, index, arr) => {
    const value = generate(node);
    if (ExpressionReturnsArray(node)) {
      if (index === arr.length - 1) return asyncMode ? `...(${value})` : `...${value}`;
      return asyncMode ? `(${value})[0]` : `${value}[0]`;
    }
    return value;
  });
};

/**
 * Parses assignments.
 * @param {HTMLElement} node - Node.
 * @returns {string}
 */
const parseAssignments = (node: luaparse.LocalStatement | luaparse.AssignmentStatement): string => {
  const lines: (string | MemExpr)[] = [];
  const valFns: string[] = [];

  const useTempVar =
    node.variables.length > 1 && node.init.length > 0 && !node.init.every(isLiteral);

  for (let i = 0; i < node.variables.length; i++) {
    const K = node.variables[i];
    const V = node.init[i];

    let initStr: string | MemExpr;
    if (useTempVar) {
      initStr = `vars[${i}]`;
    } else if (V === undefined) {
      initStr = 'undefined';
    } else {
      initStr = expression(V);
    }

    if (K.type === 'Identifier') {
      const setStr = node.type === 'LocalStatement' ? 'setLocal' : 'set';
      lines.push(`$${nodeToScope.get(K)}.${setStr}('${K.name}', ${initStr})`);
    } else {
      const name = generate(K) as MemExpr;

      if (useTempVar) {
        lines.push(`vals[${valFns.length}](${initStr})`);
        valFns.push(name.setFn());
      } else {
        lines.push(name.set(initStr));
      }
    }
  }

  // push remaining CallExpressions
  for (let i = node.variables.length; i < node.init.length; i++) {
    const init = node.init[i];
    if (isCallExpression(init)) {
      lines.push(generate(init));
    }
  }

  if (useTempVar) {
    lines.unshift(`vars = ${parseExpressions(node.init)}`);
    if (valFns.length > 0) {
      lines.unshift(`vals = [${valFns.join(', ')}]`);
    }
  }

  return lines.join(';\n');
};

/**
 * Checks whether call expression.
 * @param {HTMLElement} node - Node.
 * @returns {boolean}
 */
const isCallExpression = (
  node: luaparse.Expression
): node is
  | luaparse.CallExpression
  | luaparse.StringCallExpression
  | luaparse.TableCallExpression => {
  return (
    node.type === 'CallExpression' ||
    node.type === 'StringCallExpression' ||
    node.type === 'TableCallExpression'
  );
};

/**
 * @param {HTMLElement} node - Node.
 * @returns {boolean}
 */
const ExpressionReturnsArray = (node: luaparse.Expression): boolean => {
  return isCallExpression(node) || node.type === 'VarargLiteral';
};

/**
 * Checks whether literal.
 * @param {HTMLElement} node - Node.
 * @returns {boolean}
 */
const isLiteral = (node: luaparse.Expression): boolean => {
  return (
    node.type === 'StringLiteral' ||
    node.type === 'NumericLiteral' ||
    node.type === 'BooleanLiteral' ||
    node.type === 'NilLiteral' ||
    node.type === 'TableConstructorExpression'
  );
};

/**
 * Checks goto.
 * @param {luaparse.Chunk} ast - AST.
 */
const checkGoto = (ast: luaparse.Chunk): void => {
  const gotoInfo: {
    type: 'local' | 'label' | 'goto';
    name: string;
    scope: number;
    last?: boolean;
  }[] = [];

  let gotoScope = 0;
  const gotoScopeMap = new Map<number, number>();
  const getNextGotoScope = (() => {
    let id = 0;
    return () => {
      id += 1;
      return id;
    };
  })();

  const check = (node: luaparse.Node): void => {
    if (isBlock(node)) {
      createGotoScope();

      for (let i = 0; i < node.body.length; i++) {
        const n = node.body[i];
        switch (n.type) {
          case 'LocalStatement': {
            gotoInfo.push({
              type: 'local',
              name: n.variables[0].name,
              scope: gotoScope,
            });
            break;
          }
          case 'LabelStatement': {
            if (
              gotoInfo.find(
                node =>
                  node.type === 'label' && node.name === n.label.name && node.scope === gotoScope
              )
            ) {
              throw new Error(`label '${n.label.name}' already defined`);
            }

            gotoInfo.push({
              type: 'label',
              name: n.label.name,
              scope: gotoScope,
              last:
                node.type !== 'RepeatStatement' &&
                node.body.slice(i).every(n => n.type === 'LabelStatement'),
            });
            break;
          }
          case 'GotoStatement': {
            gotoInfo.push({
              type: 'goto',
              name: n.label.name,
              scope: gotoScope,
            });
            break;
          }
          case 'IfStatement': {
            n.clauses.forEach(n => check(n));
            break;
          }
          default: {
            check(n);
          }
        }
      }

      destroyGotoScope();
    }
  };
  check(ast);

  /**
   * Creates goto scope.
   */
  function createGotoScope(): void {
    const parent = gotoScope;
    gotoScope = getNextGotoScope();
    gotoScopeMap.set(gotoScope, parent);
  }
  function destroyGotoScope(): void {
    gotoScope = gotoScopeMap.get(gotoScope);
  }

  for (let i = 0; i < gotoInfo.length; i++) {
    const goto = gotoInfo[i];

    if (goto.type === 'goto') {
      const label = gotoInfo
        .filter(
          node => node.type === 'label' && node.name === goto.name && node.scope <= goto.scope
        )
        .sort((a, b) => Math.abs(goto.scope - a.scope) - Math.abs(goto.scope - b.scope))[0];

      if (!label) {
        throw new Error(`no visible label '${goto.name}' for <goto>`);
      }

      const labelI = gotoInfo.findIndex(n => n === label);

      if (labelI > i) {
        const locals = gotoInfo
          .slice(i, labelI)
          .filter(node => node.type === 'local' && node.scope === label.scope);

        if (!label.last && locals.length > 0) {
          throw new Error(`<goto ${goto.name}> jumps into the scope of local '${locals[0].name}'`);
        }
      }
    }
  }
};

/**
 * @param {HTMLElement} node - Node.
 * @param {(node: luaparse.Node, prevScope: number, prevGoto: number) => void} visitProp - Visit prop.
 * @param {number} nextScope - Next scope.
 * @param {boolean} isNewScope - Is new scope.
 * @param {number} nextGoto - Next goto.
 */
const visitNode = (
  node: luaparse.Node,
  visitProp: (node: luaparse.Node, prevScope: number, prevGoto: number) => void,
  nextScope: number,
  isNewScope: boolean,
  nextGoto: number
): void => {
  const VP = (node: luaparse.Node | luaparse.Node[], partOfBlock = true): void => {
    if (!node) return;

    const S = partOfBlock === false && isNewScope ? scopeToParentScope.get(nextScope) : nextScope;
    if (Array.isArray(node)) {
      node.forEach(n => visitProp(n, S, nextGoto));
    } else {
      visitProp(node, S, nextGoto);
    }
  };

  switch (node.type) {
    case 'LocalStatement':
    case 'AssignmentStatement':
      VP(node.variables);
      VP(node.init);
      break;
    case 'UnaryExpression':
      VP(node.argument);
      break;
    case 'BinaryExpression':
    case 'LogicalExpression':
      VP(node.left);
      VP(node.right);
      break;
    case 'FunctionDeclaration':
      VP(node.identifier, false);
      VP(node.parameters);
      VP(node.body);
      break;
    case 'ForGenericStatement':
      VP(node.variables);
      VP(node.iterators, false);
      VP(node.body);
      break;
    case 'IfClause':
    case 'ElseifClause':
    case 'WhileStatement':
    case 'RepeatStatement':
      VP(node.condition, false);
    /* fall through */
    case 'Chunk':
    case 'ElseClause':
    case 'DoStatement':
      VP(node.body);
      // VK(node.globals)
      // VK(node.comments)
      break;
    case 'ForNumericStatement':
      VP(node.variable);
      VP(node.start, false);
      VP(node.end, false);
      VP(node.step, false);
      VP(node.body);
      break;
    case 'ReturnStatement':
      VP(node.arguments);
      break;
    case 'IfStatement':
      VP(node.clauses);
      break;
    case 'MemberExpression':
      VP(node.base);
      VP(node.identifier);
      break;
    case 'IndexExpression':
      VP(node.base);
      VP(node.index);
      break;
    case 'LabelStatement':
      VP(node.label);
      break;
    case 'CallStatement':
      VP(node.expression);
      break;
    case 'GotoStatement':
      VP(node.label);
      break;
    case 'TableConstructorExpression':
      VP(node.fields);
      break;
    case 'TableKey':
    case 'TableKeyString':
      VP(node.key);
    /* fall through */
    case 'TableValue':
      VP(node.value);
      break;
    case 'CallExpression':
      VP(node.base);
      VP(node.arguments);
      break;
    case 'TableCallExpression':
      VP(node.base);
      VP(node.arguments);
      break;
    case 'StringCallExpression':
      VP(node.base);
      VP(node.argument);
      break;
  }
};

const scopeToParentScope = new Map<number, number>();
const nodeToScope = new Map<luaparse.Node, number>();

const gotoToParentGoto = new Map<number, number>();
const nodeToGoto = new Map<luaparse.Node, number>();

/**
 * Sets extra info.
 * @param {luaparse.Chunk} ast - AST.
 */
const setExtraInfo = (ast: luaparse.Chunk): void => {
  let scopeID = 0;
  let gotoID = 0;

  const visitProp = (node: luaparse.Node, prevScope: number, prevGoto: number): void => {
    let nextScope = prevScope;
    let nextGoto = prevGoto;

    if (isBlock(node)) {
      // set scope info
      if (
        node.body.findIndex(
          n => n.type === 'LocalStatement' || (n.type === 'FunctionDeclaration' && n.isLocal)
        ) !== -1 ||
        (node.type === 'FunctionDeclaration' &&
          (node.parameters.length > 0 ||
            (node.identifier && node.identifier.type === 'MemberExpression'))) ||
        node.type === 'ForNumericStatement' ||
        node.type === 'ForGenericStatement'
      ) {
        scopeID += 1;
        nextScope = scopeID;

        nodeToScope.set(node, scopeID);
        scopeToParentScope.set(scopeID, prevScope);
      }

      // set goto info
      if (
        node.body.findIndex(s => s.type === 'LabelStatement' || s.type === 'GotoStatement') !== -1
      ) {
        nextGoto = gotoID;

        nodeToGoto.set(node, gotoID);
        if (node.type !== 'Chunk' && node.type !== 'FunctionDeclaration') {
          gotoToParentGoto.set(gotoID, prevGoto);
        }

        gotoID += 1;
      }
    }

    // set scope info
    else if (node.type === 'Identifier' || node.type === 'VarargLiteral') {
      nodeToScope.set(node, prevScope);
    }

    visitNode(node, visitProp, nextScope, prevScope !== nextScope, nextGoto);
  };

  visitProp(ast, scopeID, gotoID);
};

/**
 * Parse Lua 5.3 / PixoScript source code into a validated `luaparse.Chunk` AST
 * (for direct zero-eval interpretation without `new Function`).
 *
 * @param data Raw Lua/PixoScript source string.
 * @returns Validated Lua 5.3 AST chunk.
 */
const parseAst = (data: string): luaparse.Chunk => {
  const ast = luaparse.parse(data.replace(/^#.*/, ''), {
    scope: false,
    comments: false,
    luaVersion: '5.3',
    encodingMode: 'none',
  });
  checkGoto(ast);
  return ast;
};

/**
 * Parse Lua 5.3 / PixoScript source code and transpile it into executable JavaScript.
 *
 * @param data Raw Lua/PixoScript source string.
 * @param opts Parser options (`async: true` emits `await`-capable calls for coroutines).
 * @returns Transpiled JavaScript source string.
 */
const parse = (data: string, opts: { async?: boolean } = {}): string => {
  scopeToParentScope.clear();
  nodeToScope.clear();
  gotoToParentGoto.clear();
  nodeToGoto.clear();
  asyncMode = Boolean(opts.async);

  try {
    const ast = parseAst(data);
    setExtraInfo(ast);
    return generate(ast).toString();
  } finally {
    scopeToParentScope.clear();
    nodeToScope.clear();
    gotoToParentGoto.clear();
    nodeToGoto.clear();
    asyncMode = false;
  }
};

export { parse, parseAst };
