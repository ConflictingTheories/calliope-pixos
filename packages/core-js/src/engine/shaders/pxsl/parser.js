/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { TokenType } from './lexer.js';

export class PXSLParser {
  /**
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
   * @param {number} [offset] - Offset.
   */
  peek(offset = 0) {
    return this.tokens[this.pos + offset];
  }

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
   * @param {string} type - Type.
   * @param {*} [value] - Value.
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
