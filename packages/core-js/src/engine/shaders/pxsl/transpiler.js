/**
 * ═══════════════════════════════════════════════════════════════════════════
 *                    PXSL Transpiler - PixoSpritz Shader Language
 * ═══════════════════════════════════════════════════════════════════════════
 * Copyright (c) 2020-2025 Kyle Derby MacInnis
 *
 * Transpiles PXSL (.pxsl) files to WebGL GLSL shaders.
 * Supports both vertex and fragment shaders in a single file.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  PXSL_BUILTINS,
  PXSL_HEADERS,
  PXSL_TYPE_ALIASES,
  PXSL_INPUT_MAPPINGS,
  PXSL_UNIFORM_MAPPINGS,
} from './specification.js';

/**
 * Token types for the PXSL lexer
 */
const TokenType = {
  DIRECTIVE: 'DIRECTIVE', // @vertex, @fragment, @shader, @effect
  KEYWORD: 'KEYWORD', // input, output, uniform, const, let, main
  IDENTIFIER: 'IDENTIFIER', // Variable/function names
  TYPE: 'TYPE', // vec3, float, mat4, etc.
  NUMBER: 'NUMBER', // 1.0, 42, etc.
  STRING: 'STRING', // "shader_name"
  OPERATOR: 'OPERATOR', // =, +, -, *, /, etc.
  PUNCTUATION: 'PUNCTUATION', // :, {, }, (, ), etc.
  COMMENT: 'COMMENT', // // or /* */
  NEWLINE: 'NEWLINE',
  EOF: 'EOF',
};

/**
 * PXSL Lexer - Tokenizes PXSL source code
 */
class PXSLLexer {
  /**
   * Creates a new PXSLLexer instance.
   * @param {string} source - Source.
   */
  constructor(source) {
    this.source = source;
    this.pos = 0;
    this.line = 1;
    this.col = 1;
    this.tokens = [];
  }

  /**
   * Executes peek.
   * @param {number} [offset] - Offset.
   * @returns {*}
   */
  peek(offset = 0) {
    return this.source[this.pos + offset];
  }

  /**
   * Executes advance.
   * @returns {*}
   */
  advance() {
    const char = this.source[this.pos++];
    if (char === '\n') {
      this.line++;
      this.col = 1;
    } else {
      this.col++;
    }
    return char;
  }

  /**
   * Checks whether at end.
   * @returns {boolean}
   */
  isAtEnd() {
    return this.pos >= this.source.length;
  }

  /**
   * Checks whether alpha.
   * @param {*} char - Char.
   * @returns {boolean}
   */
  isAlpha(char) {
    return /[a-zA-Z_]/.test(char);
  }

  /**
   * Checks whether alpha numeric.
   * @param {*} char - Char.
   * @returns {boolean}
   */
  isAlphaNumeric(char) {
    return /[a-zA-Z0-9_]/.test(char);
  }

  /**
   * Checks whether digit.
   * @param {*} char - Char.
   * @returns {boolean}
   */
  isDigit(char) {
    return /[0-9]/.test(char);
  }

  /**
   * Checks whether whitespace.
   * @param {*} char - Char.
   * @returns {boolean}
   */
  isWhitespace(char) {
    return /[ \t\r]/.test(char);
  }

  /**
   * Executes skip whitespace.
   */
  skipWhitespace() {
    while (!this.isAtEnd() && this.isWhitespace(this.peek())) {
      this.advance();
    }
  }

  /**
   * Reads string.
   * @returns {{ type: any, value: string, line: any, col: any }}
   */
  readString() {
    const quote = this.advance(); // consume opening quote
    let value = '';
    while (!this.isAtEnd() && this.peek() !== quote) {
      if (this.peek() === '\\') {
        this.advance();
        value += this.advance();
      } else {
        value += this.advance();
      }
    }
    if (!this.isAtEnd()) this.advance(); // consume closing quote
    return { type: TokenType.STRING, value, line: this.line, col: this.col };
  }

  /**
   * Reads number.
   * @returns {{ type: any, value: string, line: any, col: any }}
   */
  readNumber() {
    let value = '';
    const startCol = this.col;

    // Handle negative numbers
    if (this.peek() === '-') {
      value += this.advance();
    }

    while (!this.isAtEnd() && (this.isDigit(this.peek()) || this.peek() === '.')) {
      value += this.advance();
    }

    // Handle scientific notation
    if (this.peek() === 'e' || this.peek() === 'E') {
      value += this.advance();
      if (this.peek() === '+' || this.peek() === '-') {
        value += this.advance();
      }
      while (!this.isAtEnd() && this.isDigit(this.peek())) {
        value += this.advance();
      }
    }

    return { type: TokenType.NUMBER, value, line: this.line, col: startCol };
  }

  /**
   * Reads identifier.
   * @returns {{ type: any, value: string, line: any, col: any }}
   */
  readIdentifier() {
    let value = '';
    const startCol = this.col;

    while (!this.isAtEnd() && this.isAlphaNumeric(this.peek())) {
      value += this.advance();
    }

    // Check for keywords
    const keywords = [
      'input',
      'output',
      'uniform',
      'const',
      'let',
      'main',
      'if',
      'else',
      'for',
      'while',
      'return',
      'discard',
      'struct',
    ];
    const types = Object.keys(PXSL_TYPE_ALIASES);

    if (keywords.includes(value)) {
      return { type: TokenType.KEYWORD, value, line: this.line, col: startCol };
    } else if (types.includes(value)) {
      return { type: TokenType.TYPE, value, line: this.line, col: startCol };
    }

    return { type: TokenType.IDENTIFIER, value, line: this.line, col: startCol };
  }

  /**
   * Reads directive.
   * @returns {{ type: any, value: string, line: any, col: any }}
   */
  readDirective() {
    this.advance(); // consume @
    let value = '@';
    while (!this.isAtEnd() && this.isAlphaNumeric(this.peek())) {
      value += this.advance();
    }
    return { type: TokenType.DIRECTIVE, value, line: this.line, col: this.col };
  }

  /**
   * Reads line comment.
   * @returns {{ type: any, value: string, line: any, col: any }}
   */
  readLineComment() {
    let value = '';
    this.advance(); // consume first /
    this.advance(); // consume second /
    while (!this.isAtEnd() && this.peek() !== '\n') {
      value += this.advance();
    }
    return { type: TokenType.COMMENT, value: '//' + value, line: this.line, col: this.col };
  }

  /**
   * Reads block comment.
   * @returns {{ type: any, value: string, line: any, col: any }}
   */
  readBlockComment() {
    let value = '';
    this.advance(); // consume /
    this.advance(); // consume *
    while (!this.isAtEnd() && !(this.peek() === '*' && this.peek(1) === '/')) {
      value += this.advance();
    }
    if (!this.isAtEnd()) {
      this.advance(); // consume *
      this.advance(); // consume /
    }
    return { type: TokenType.COMMENT, value: '/*' + value + '*/', line: this.line, col: this.col };
  }

  /**
   * Executes tokenize.
   * @returns {*}
   */
  tokenize() {
    while (!this.isAtEnd()) {
      this.skipWhitespace();
      if (this.isAtEnd()) break;

      const char = this.peek();

      // Newline
      if (char === '\n') {
        this.tokens.push({ type: TokenType.NEWLINE, value: '\n', line: this.line, col: this.col });
        this.advance();
        continue;
      }

      // Comments
      if (char === '/' && this.peek(1) === '/') {
        this.tokens.push(this.readLineComment());
        continue;
      }
      if (char === '/' && this.peek(1) === '*') {
        this.tokens.push(this.readBlockComment());
        continue;
      }

      // Directives (@vertex, @fragment, etc.)
      if (char === '@') {
        this.tokens.push(this.readDirective());
        continue;
      }

      // Strings
      if (char === '"' || char === "'") {
        this.tokens.push(this.readString());
        continue;
      }

      // Numbers
      if (
        this.isDigit(char) ||
        (char === '-' && this.isDigit(this.peek(1))) ||
        (char === '.' && this.isDigit(this.peek(1)))
      ) {
        this.tokens.push(this.readNumber());
        continue;
      }

      // Identifiers and keywords
      if (this.isAlpha(char)) {
        this.tokens.push(this.readIdentifier());
        continue;
      }

      // Multi-character operators
      const twoChar = char + (this.peek(1) || '');
      const multiOps = ['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/='];
      if (multiOps.includes(twoChar)) {
        this.tokens.push({
          type: TokenType.OPERATOR,
          value: twoChar,
          line: this.line,
          col: this.col,
        });
        this.advance();
        this.advance();
        continue;
      }

      // Single-character operators
      const ops = '=+-*/<>!&|^~%';
      if (ops.includes(char)) {
        this.tokens.push({ type: TokenType.OPERATOR, value: char, line: this.line, col: this.col });
        this.advance();
        continue;
      }

      // Punctuation
      const punct = '{}[]():;,.';
      if (punct.includes(char)) {
        this.tokens.push({
          type: TokenType.PUNCTUATION,
          value: char,
          line: this.line,
          col: this.col,
        });
        this.advance();
        continue;
      }

      // Unknown character - skip it
      this.advance();
    }

    this.tokens.push({ type: TokenType.EOF, value: '', line: this.line, col: this.col });
    return this.tokens;
  }
}

/**
 * PXSL Parser - Parses tokens into an AST
 */
class PXSLParser {
  /**
   * Creates a new PXSLParser instance.
   * @param {Array} tokens - Tokens.
   */
  constructor(tokens) {
    this.tokens = tokens.filter(t => t.type !== TokenType.NEWLINE && t.type !== TokenType.COMMENT);
    this.pos = 0;
    this.ast = {
      shaderName: null,
      vertex: null,
      fragment: null,
      effects: [],
    };
  }

  /**
   * Executes peek.
   * @param {number} [offset] - Offset.
   * @returns {*}
   */
  peek(offset = 0) {
    return this.tokens[this.pos + offset];
  }

  /**
   * Executes advance.
   * @returns {*}
   */
  advance() {
    return this.tokens[this.pos++];
  }

  /**
   * Checks whether at end.
   * @returns {boolean}
   */
  isAtEnd() {
    return this.pos >= this.tokens.length || this.peek().type === TokenType.EOF;
  }

  /**
   * Executes expect.
   * @param {string} type - Type.
   * @param {*} [value] - Value.
   * @returns {*}
   */
  expect(type, value = null) {
    const token = this.peek();
    if (token.type !== type || (value !== null && token.value !== value)) {
      throw new Error(
        `PXSL Parse Error at line ${token.line}: Expected ${type}${value ? ` '${value}'` : ''}, got ${token.type} '${token.value}'`
      );
    }
    return this.advance();
  }

  /**
   * Executes match.
   * @param {string} type - Type.
   * @param {*} [value] - Value.
   * @returns {*|null}
   */
  match(type, value = null) {
    const token = this.peek();
    if (token.type === type && (value === null || token.value === value)) {
      return this.advance();
    }
    return null;
  }

  /**
   * Parses the input.
   * @returns {*}
   */
  parse() {
    while (!this.isAtEnd()) {
      const token = this.peek();

      if (token.type === TokenType.DIRECTIVE) {
        this.parseDirective();
      } else {
        // Skip unexpected tokens
        this.advance();
      }
    }

    return this.ast;
  }

  /**
   * Parses directive.
   */
  parseDirective() {
    const directive = this.advance();

    switch (directive.value) {
      case '@shader':
        this.ast.shaderName = this.expect(TokenType.STRING).value;
        break;

      case '@vertex':
        this.ast.vertex = this.parseShaderBlock('vertex');
        break;

      case '@fragment':
        this.ast.fragment = this.parseShaderBlock('fragment');
        break;

      case '@effect':
        this.ast.effects.push(this.parseEffectBlock());
        break;

      default:
        throw new Error(`Unknown directive: ${directive.value}`);
    }
  }

  /**
   * Parses shader block.
   * @param {string} type - Type.
   * @returns {Record<string, any>}
   */
  parseShaderBlock(type) {
    const block = {
      type,
      inputs: [],
      outputs: [],
      uniforms: [],
      constants: [],
      locals: [],
      mainBody: '',
      functions: [],
    };

    // Parse declarations until we hit main or another directive
    while (!this.isAtEnd()) {
      const token = this.peek();

      if (token.type === TokenType.DIRECTIVE) {
        break; // New section starting
      }

      if (token.type === TokenType.KEYWORD) {
        switch (token.value) {
          case 'input':
            block.inputs.push(this.parseVariableDecl('input'));
            break;
          case 'output':
            block.outputs.push(this.parseVariableDecl('output'));
            break;
          case 'uniform':
            block.uniforms.push(this.parseVariableDecl('uniform'));
            break;
          case 'const':
            block.constants.push(this.parseConstDecl());
            break;
          case 'let':
            block.locals.push(this.parseVariableDecl('local'));
            break;
          case 'main':
            block.mainBody = this.parseMainBlock();
            break;
          default:
            this.advance();
        }
      } else {
        this.advance();
      }
    }

    return block;
  }

  /**
   * Executes expect identifier name.
   * @returns {*}
   */
  expectIdentifierName() {
    const token = this.peek();
    // Allow semantic type aliases (e.g. `normal`, `color`, `texture`) as variable names
    if (token.type === TokenType.IDENTIFIER || token.type === TokenType.TYPE) {
      return this.advance();
    }
    throw new Error(
      `PXSL Parse Error at line ${token.line}: Expected IDENTIFIER, got ${token.type} '${token.value}'`
    );
  }

  /**
   * Parses variable decl.
   * @param {string} kind - Kind.
   * @returns {Record<string, any>}
   */
  parseVariableDecl(kind) {
    this.advance(); // consume keyword (input/output/uniform/let)
    const name = this.expectIdentifierName().value;
    this.expect(TokenType.PUNCTUATION, ':');
    const typeToken = this.advance();
    const type = typeToken.value;

    // Check for array notation
    let arraySize = null;
    if (this.match(TokenType.PUNCTUATION, '[')) {
      arraySize = this.expect(TokenType.NUMBER).value;
      this.expect(TokenType.PUNCTUATION, ']');
    }

    // Check for default value
    let defaultValue = null;
    if (this.match(TokenType.OPERATOR, '=')) {
      defaultValue = this.parseExpression();
    }

    return { kind, name, type, arraySize, defaultValue };
  }

  /**
   * Parses const decl.
   * @returns {{ name: any, value: any }}
   */
  parseConstDecl() {
    this.advance(); // consume 'const'
    const name = this.expectIdentifierName().value;
    this.expect(TokenType.OPERATOR, '=');
    const value = this.parseExpression();
    return { name, value };
  }

  /**
   * Parses main block.
   * @returns {string}
   */
  parseMainBlock() {
    this.advance(); // consume 'main'
    this.expect(TokenType.PUNCTUATION, '{');

    const lines = [];
    let currentLine = '';
    let lastLineNo = null;
    let braceDepth = 1;

    while (!this.isAtEnd() && braceDepth > 0) {
      const token = this.advance();
      if (lastLineNo !== null && token.line !== lastLineNo) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
      }
      lastLineNo = token.line;

      if (token.type === TokenType.PUNCTUATION && token.value === '{') {
        braceDepth++;
        currentLine += '{ ';
      } else if (token.type === TokenType.PUNCTUATION && token.value === '}') {
        braceDepth--;
        if (braceDepth > 0) currentLine += '} ';
      } else {
        currentLine += token.value + ' ';
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    return lines.join('\n');
  }

  /**
   * Parses expression.
   * @returns {string}
   */
  parseExpression() {
    // Simple expression parser - collects tokens until we hit a statement terminator
    let expr = '';
    let parenDepth = 0;
    let braceDepth = 0;

    while (!this.isAtEnd()) {
      const token = this.peek();

      if (token.type === TokenType.PUNCTUATION) {
        if (token.value === '(') parenDepth++;
        else if (token.value === ')') parenDepth--;
        else if (token.value === '{') braceDepth++;
        else if (token.value === '}') braceDepth--;
      }

      // End of expression
      if (parenDepth === 0 && braceDepth === 0) {
        if (token.type === TokenType.KEYWORD || token.type === TokenType.DIRECTIVE) {
          break;
        }
      }

      if (parenDepth < 0 || braceDepth < 0) {
        break;
      }

      expr += this.advance().value + ' ';
    }

    return expr.trim();
  }

  /**
   * Parses effect block.
   * @returns {{ name: any, properties: Record<string, any> }}
   */
  parseEffectBlock() {
    const name = this.expect(TokenType.STRING).value;
    this.expect(TokenType.PUNCTUATION, '{');

    const properties = {};
    let braceDepth = 1;

    while (!this.isAtEnd() && braceDepth > 0) {
      const token = this.peek();

      if (token.type === TokenType.PUNCTUATION && token.value === '}') {
        braceDepth--;
        this.advance();
        continue;
      }

      if (token.type === TokenType.IDENTIFIER) {
        const propName = this.advance().value;
        this.expect(TokenType.PUNCTUATION, ':');
        properties[propName] = this.parseExpression();
      } else {
        this.advance();
      }
    }

    return { name, properties };
  }
}

/**
 * PXSL Code Generator - Generates GLSL from AST
 */
class PXSLCodeGenerator {
  /**
   * Creates a new PXSLCodeGenerator instance.
   * @param {*} ast - AST.
   */
  constructor(ast) {
    this.ast = ast;
    this.usedBuiltins = new Set();
  }

  /**
   * Executes generate.
   * @returns {{ name: any, vs: null, fs: null }}
   */
  generate() {
    const result = {
      name: this.ast.shaderName,
      vs: null,
      fs: null,
    };

    if (this.ast.vertex) {
      result.vs = this.generateShader(this.ast.vertex, 'vertex');
    }

    if (this.ast.fragment) {
      result.fs = this.generateShader(this.ast.fragment, 'fragment');
    }

    return result;
  }

  /**
   * Executes generate shader.
   * @param {boolean} block - Block.
   * @param {string} type - Type.
   * @returns {string}
   */
  generateShader(block, type) {
    const lines = [];
    this.usedBuiltins.clear();

    // Add precision header
    lines.push(PXSL_HEADERS[type]);

    // Scan main body for builtin function usage
    this.scanForBuiltins(block.mainBody);

    // Add used builtins first (for dependencies like noise -> fbm)
    const builtinCode = this.generateBuiltins();
    if (builtinCode) {
      lines.push('// PXSL Built-in Functions');
      lines.push(builtinCode);
      lines.push('');
    }

    // Generate constants
    for (const c of block.constants) {
      lines.push(`const float ${c.name} = ${c.value};`);
    }
    if (block.constants.length > 0) lines.push('');

    // Generate inputs (attributes for vertex, varyings for fragment)
    for (const input of block.inputs) {
      const glslType = PXSL_TYPE_ALIASES[input.type] || input.type;
      const glslName = PXSL_INPUT_MAPPINGS[input.name] || input.name;

      if (type === 'vertex') {
        // Vertex shader inputs are attributes
        lines.push(`attribute ${glslType} ${glslName};`);
      } else {
        // Fragment shader inputs are varyings (received from vertex)
        lines.push(`varying ${glslType} ${input.name};`);
      }
    }
    if (block.inputs.length > 0) lines.push('');

    // Generate outputs (varyings for vertex, nothing special for fragment)
    for (const output of block.outputs) {
      const glslType = PXSL_TYPE_ALIASES[output.type] || output.type;

      if (type === 'vertex') {
        // Vertex outputs become varyings
        lines.push(`varying ${glslType} ${output.name};`);
      }
      // Fragment outputs use gl_FragColor directly
    }
    if (block.outputs.length > 0) lines.push('');

    // Generate uniforms
    for (const uniform of block.uniforms) {
      const glslType = PXSL_TYPE_ALIASES[uniform.type] || uniform.type;
      const glslName =
        PXSL_UNIFORM_MAPPINGS[uniform.name] ||
        `u${uniform.name.charAt(0).toUpperCase()}${uniform.name.slice(1)}`;
      const arrayPart = uniform.arraySize ? `[${uniform.arraySize}]` : '';
      lines.push(`uniform ${glslType} ${glslName}${arrayPart};`);
    }
    if (block.uniforms.length > 0) lines.push('');

    // Generate local variables
    for (const local of block.locals) {
      const glslType = PXSL_TYPE_ALIASES[local.type] || local.type;
      const init = local.defaultValue ? ` = ${local.defaultValue}` : '';
      lines.push(`${glslType} ${local.name}${init};`);
    }

    // Generate main function
    lines.push('void main(void) {');
    lines.push(this.transformMainBody(block.mainBody, block, type));
    lines.push('}');

    return lines.join('\n');
  }

  /**
   * Executes scan for builtins.
   * @param {string} code - Code.
   */
  scanForBuiltins(code) {
    // List of PXSL builtin function names
    const builtinNames = Object.keys(PXSL_BUILTINS);

    for (const name of builtinNames) {
      // Check if function is called in the code
      const regex = new RegExp(`\\b${name}\\s*\\(`, 'g');
      if (regex.test(code)) {
        this.usedBuiltins.add(name);

        // Track transitive builtin dependencies
        if (name === 'fbm') {
          this.usedBuiltins.add('noise');
        }
        if (name === 'dither') {
          this.usedBuiltins.add('bayer4');
        }
      }
    }
  }

  /**
   * Executes generate builtins.
   * @returns {string}
   */
  generateBuiltins() {
    const code = [];

    // Order matters for dependencies (noise before fbm, bayer4 before dither)
    const priority = ['noise', 'fbm', 'bayer4', 'dither'];
    const ordered = [
      ...priority,
      ...Array.from(this.usedBuiltins).filter(n => !priority.includes(n)),
    ];

    for (const name of ordered) {
      if (this.usedBuiltins.has(name) && PXSL_BUILTINS[name]) {
        code.push(PXSL_BUILTINS[name]);
      }
    }

    return code.join('\n\n');
  }

  /**
   * Executes strip outer parens.
   * @param {*} expr - Expr.
   * @returns {string}
   */
  _stripOuterParens(expr) {
    let s = String(expr || '').trim();
    while (s.startsWith('(') && s.endsWith(')')) {
      let depth = 0;
      let balanced = true;
      for (let i = 0; i < s.length - 1; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')') depth--;
        if (depth === 0) {
          balanced = false;
          break;
        }
      }
      if (!balanced) break;
      s = s.slice(1, -1).trim();
    }
    return s;
  }

  /**
   * Splits top level.
   * @param {*} expr - Expr.
   * @param {Function} matcher - Matcher.
   * @returns {Array}
   */
  _splitTopLevel(expr, matcher) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
      else if (depth === 0 && matcher(ch, i, expr)) {
        parts.push(expr.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(expr.slice(start).trim());
    return parts.filter(Boolean);
  }

  /**
   * Executes promote type.
   * @param {*} types - Types.
   * @returns {string}
   */
  _promoteType(types) {
    const rank = {
      float: 1,
      int: 1,
      bool: 1,
      vec2: 2,
      vec3: 3,
      vec4: 4,
      mat2: 5,
      mat3: 6,
      mat4: 7,
    };
    let best = 'float';
    let bestRank = 0;
    for (const t of types) {
      if (!t) continue;
      const r = rank[t] || 0;
      if (r > bestRank) {
        best = t;
        bestRank = r;
      }
    }
    return best;
  }

  /**
   * Executes infer local type.
   * @param {*} expression - Expression.
   * @param {*} valueTypes - Value types.
   * @returns {string}
   */
  _inferLocalType(expression, valueTypes) {
    const expr = this._stripOuterParens(expression);
    if (!expr) return 'float';

    // Split top-level additive/multiplicative expressions (ignoring unary +/-)
    const addParts = this._splitTopLevel(expr, (ch, i, s) => {
      if (ch !== '+' && ch !== '-') return false;
      if (i === 0) return false;
      const prev = s.slice(0, i).trim();
      return prev.length > 0 && !/[+\-*/(,=<>!&|]$/.test(prev);
    });
    if (addParts.length > 1) {
      return this._promoteType(addParts.map(p => this._inferLocalType(p, valueTypes)));
    }

    const mulParts = this._splitTopLevel(expr, ch => ch === '*' || ch === '/');
    if (mulParts.length > 1) {
      const types = mulParts.map(p => this._inferLocalType(p, valueTypes));
      // matN * vecN -> vecN
      if (types.includes('mat4') && types.includes('vec4')) return 'vec4';
      if (types.includes('mat3') && types.includes('vec3')) return 'vec3';
      if (types.includes('mat2') && types.includes('vec2')) return 'vec2';
      return this._promoteType(types);
    }

    // Check trailing swizzle on a full expression or call (e.g. `sample(tex, uv).rgb`, `vUV.x`)
    const swizzleMatch = expr.match(/\.\s*([xyzwrgba]{1,4})$/);
    if (swizzleMatch) {
      const len = swizzleMatch[1].length;
      if (len === 1) return 'float';
      if (len === 2) return 'vec2';
      if (len === 3) return 'vec3';
      if (len === 4) return 'vec4';
    }

    // Outermost function call or type constructor
    const callMatch = expr.match(/^([A-Za-z_]\w*)\s*\(([\s\S]*)\)$/);
    if (callMatch) {
      const fn = callMatch[1].replace(/^pxsl_/, '');
      const argsStr = callMatch[2];

      // Explicit GLSL type constructors
      if (/^(?:float|int|bool|vec2|vec3|vec4|mat2|mat3|mat4)$/.test(fn)) {
        return fn;
      }

      // Scalar-returning PXSL builtins & GLSL functions
      if (
        /^(?:diffuse|specular|fresnel|remap|pulse|noise|fbm|linearizeDepth|bayer4|dither|sunDisc|stars|heightFog|edgeFade|length|distance|dot|step|smoothstep)$/.test(
          fn
        )
      ) {
        return 'float';
      }

      // Fixed-vector-returning PXSL builtins & GLSL functions
      if (/^(?:pixelate|rotateUV|scaleUV|waveUV|snapPixel)$/.test(fn)) return 'vec2';
      if (/^(?:saturate|contrast|tint|quantize|skyGradient|cross)$/.test(fn)) return 'vec3';
      if (/^(?:sample|texture2D|texture|outline|pixelOutline|composite)$/.test(fn)) return 'vec4';

      // Component-wise / type-preserving functions: infer from first argument
      const args = this._splitTopLevel(argsStr, ch => ch === ',');
      if (args.length > 0) {
        return this._inferLocalType(args[0], valueTypes);
      }
      return 'float';
    }

    // Bare numeric literal
    if (/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(expr)) {
      return 'float';
    }

    // Bare identifier
    if (/^[A-Za-z_]\w*$/.test(expr)) {
      return valueTypes.get(expr) || 'float';
    }

    // Fallback: inspect identifiers for any known vector type
    const identifiers = expr.match(/[A-Za-z_]\w*/g) || [];
    return (
      identifiers.map(name => valueTypes.get(name)).find(t => t && t.startsWith('vec')) || 'float'
    );
  }

  /**
   * Transforms main body.
   * @param {*} body - Body.
   * @param {boolean} block - Block.
   * @param {string} type - Type.
   * @returns {string}
   */
  transformMainBody(body, block, type) {
    const valueTypes = new Map();
    for (const d of [...block.inputs, ...block.outputs, ...block.uniforms, ...block.locals]) {
      valueTypes.set(d.name, PXSL_TYPE_ALIASES[d.type] || d.type);
    }

    // Rewrite `let name [: type] = expr` statements inside main() into valid GLSL declarations
    const rawLines = body.split('\n');
    const normalizedLines = [];
    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      const typedLocal = trimmed.match(/^let\s+(\w+)\s*:\s*(\w+)\s*=\s*(.*?);?$/);
      if (typedLocal) {
        const [, name, rawType, expr] = typedLocal;
        const glslType = PXSL_TYPE_ALIASES[rawType] || rawType;
        valueTypes.set(name, glslType);
        normalizedLines.push(`${glslType} ${name} = ${expr.trim()};`);
        continue;
      }
      const inferredLocal = trimmed.match(/^let\s+(\w+)\s*=\s*(.*?);?$/);
      if (inferredLocal) {
        const [, name, expr] = inferredLocal;
        const glslType = this._inferLocalType(expr, valueTypes);
        valueTypes.set(name, glslType);
        normalizedLines.push(`${glslType} ${name} = ${expr.trim()};`);
        continue;
      }
      if (!/[{};]$/.test(trimmed) && !/^(?:if|else|for|while)\b/.test(trimmed)) {
        normalizedLines.push(`${trimmed};`);
      } else {
        normalizedLines.push(trimmed);
      }
    }

    let code = normalizedLines.join('\n');

    // Replace PXSL input names with GLSL names
    for (const input of block.inputs) {
      if (type === 'vertex') {
        const glslName = PXSL_INPUT_MAPPINGS[input.name] || input.name;
        if (glslName !== input.name) {
          code = code.replace(new RegExp(`\\b${input.name}\\b`, 'g'), glslName);
        }
      }
    }

    // Replace uniform names with GLSL conventions
    for (const uniform of block.uniforms) {
      const glslName =
        PXSL_UNIFORM_MAPPINGS[uniform.name] ||
        `u${uniform.name.charAt(0).toUpperCase()}${uniform.name.slice(1)}`;
      if (glslName !== uniform.name) {
        code = code.replace(new RegExp(`\\b${uniform.name}\\b`, 'g'), glslName);
      }
    }

    // Replace PXSL function calls with pxsl_ prefixed versions
    for (const name of this.usedBuiltins) {
      code = code.replace(new RegExp(`\\b${name}\\s*\\(`, 'g'), `pxsl_${name}(`);
    }

    // Handle fragment output (fragColor -> gl_FragColor)
    if (type === 'fragment') {
      for (const output of block.outputs) {
        if (
          output.name.toLowerCase().includes('color') ||
          output.name.toLowerCase().includes('frag')
        ) {
          code = code.replace(new RegExp(`\\b${output.name}\\b`, 'g'), 'gl_FragColor');
        }
      }
    }

    // Replace 'sample' with 'texture2D' if not already a builtin
    if (!this.usedBuiltins.has('sample')) {
      code = code.replace(/\bsample\s*\(/g, 'texture2D(');
    }

    // Clean up extra spacing around member access dots (e.g. `vUv . x` -> `vUv.x`)
    code = code.replace(/\s+\.\s+/g, '.');

    // Indent each line
    return code
      .split('\n')
      .map(line => '  ' + line.trim())
      .join('\n');
  }
}

/**
 * Main PXSL Transpiler class
 */
export class PXSLTranspiler {
  /**
   * Transpile PXSL source code to GLSL
   * @param {string} source - PXSL source code
   * @returns {{ name: string, vs: string, fs: string }} - Compiled shaders
   */
  static transpile(source) {
    // Lexer
    const lexer = new PXSLLexer(source);
    const tokens = lexer.tokenize();

    // Parser
    const parser = new PXSLParser(tokens);
    const ast = parser.parse();

    // Code Generator
    const generator = new PXSLCodeGenerator(ast);
    return generator.generate();
  }

  /**
   * Check if source appears to be PXSL (contains directives)
   * @param {string} source - Shader source code
   * @returns {boolean}
   */
  static isPXSL(source) {
    return /@(vertex|fragment|shader|effect)\b/.test(source);
  }

  /**
   * Validate PXSL syntax without generating code
   * @param {string} source - PXSL source code
   * @returns {{ valid: boolean, errors: string[] }}
   */
  static validate(source) {
    const errors = [];

    try {
      const lexer = new PXSLLexer(source);
      const tokens = lexer.tokenize();
      const parser = new PXSLParser(tokens);
      parser.parse();
    } catch (e) {
      errors.push(e.message);
    }

    return { valid: errors.length === 0, errors };
  }
}

export default PXSLTranspiler;
