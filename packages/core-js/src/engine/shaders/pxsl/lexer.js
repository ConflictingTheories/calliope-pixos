/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { PXSL_TYPE_ALIASES } from './specification.js';

export const TokenType = {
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
export class PXSLLexer {
  /**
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
   * @param {number} [offset] - Offset.
   */
  peek(offset = 0) {
    return this.source[this.pos + offset];
  }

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
