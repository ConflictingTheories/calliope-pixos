/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – PixoScript Language Definition
 * Monaco Editor language definition for PixoScript (.pxs files).
 * API signatures, docs, and categories are sourced directly from
 * `packages/specs/scripting/pixoscript-api.json` so completions, hover docs,
 * and Markdown reference docs never drift.
 */

import pixoscriptApiSpec from 'pixospritz-specs/scripting/pixoscript-api.json';

/**
 * PixoScript API documentation for autocompletion and hover docs.
 */
export const PIXOS_API = pixoscriptApiSpec.api;

/**
 * Register the PixoScript language with Monaco Editor
 * @param {typeof import('monaco-editor')} monaco - Monaco editor instance
 */
export function registerPixoScriptLanguage(monaco) {
  // Check if already registered
  const languages = monaco.languages.getLanguages();
  if (languages.some(lang => lang.id === 'pixoscript')) {
    return;
  }

  // Register the language
  monaco.languages.register({
    id: 'pixoscript',
    extensions: ['.pxs', '.lua'],
    aliases: ['PixoScript', 'pixoscript', 'PXS', 'Lua'],
  });

  // Define tokenizer rules (Lua-based with PixoScript extensions)
  monaco.languages.setMonarchTokensProvider('pixoscript', {
    defaultToken: '',
    tokenPostfix: '.pxs',

    keywords: [
      'and',
      'break',
      'do',
      'else',
      'elseif',
      'end',
      'false',
      'for',
      'function',
      'goto',
      'if',
      'in',
      'local',
      'nil',
      'not',
      'or',
      'repeat',
      'return',
      'then',
      'true',
      'until',
      'while',
    ],

    builtins: [
      'assert',
      'collectgarbage',
      'dofile',
      'error',
      'getfenv',
      'getmetatable',
      'ipairs',
      'load',
      'loadfile',
      'loadstring',
      'module',
      'next',
      'pairs',
      'pcall',
      'print',
      'rawequal',
      'rawget',
      'rawset',
      'require',
      'select',
      'setfenv',
      'setmetatable',
      'tonumber',
      'tostring',
      'type',
      'unpack',
      'xpcall',
      'coroutine',
      'debug',
      'io',
      'math',
      'os',
      'package',
      'string',
      'table',
      'self',
      '_G',
      '_this',
      'zone',
      'subject',
    ],

    // PixoScript API functions
    pixosApi: Object.keys(PIXOS_API),

    brackets: [
      { open: '{', close: '}', token: 'delimiter.curly' },
      { open: '[', close: ']', token: 'delimiter.bracket' },
      { open: '(', close: ')', token: 'delimiter.parenthesis' },
    ],

    operators: [
      '+',
      '-',
      '*',
      '/',
      '%',
      '^',
      '#',
      '==',
      '~=',
      '<=',
      '>=',
      '<',
      '>',
      '=',
      'and',
      'or',
      'not',
      '..',
      '.',
      ':',
    ],

    symbols: /[=><!~?:&|+\-*/^%#.]+/,

    tokenizer: {
      root: [
        // Comments
        [/--\[=*\[/, 'comment', '@multiLineComment'],
        [/--.*$/, 'comment'],

        // Strings
        [/\[=*\[/, 'string', '@multiLineString'],
        [/"/, 'string', '@doubleQuoteString'],
        [/'/, 'string', '@singleQuoteString'],

        // PixoScript API calls (including nested namespaces like pixos.ui.*)
        [
          /pixos\.\w+(?:\.\w+)?/,
          {
            cases: {
              '@pixosApi': 'keyword.pixos',
              '@default': 'variable.pixos',
            },
          },
        ],

        // Numbers
        [/0[xX][0-9a-fA-F]+/, 'number.hex'],
        [/\d+(\.\d+)?([eE][-+]?\d+)?/, 'number'],

        // Identifiers and keywords
        [
          /[a-zA-Z_]\w*/,
          {
            cases: {
              '@keywords': 'keyword',
              '@builtins': 'type.builtin',
              '@default': 'identifier',
            },
          },
        ],

        // Operators
        [
          /@symbols/,
          {
            cases: {
              '@operators': 'operator',
              '@default': '',
            },
          },
        ],

        // Delimiters
        [/[{}()[\]]/, '@brackets'],
        [/[,;]/, 'delimiter'],

        // Whitespace
        [/\s+/, 'white'],
      ],

      multiLineComment: [
        [/\]=*\]/, 'comment', '@pop'],
        [/[^\]]+/, 'comment'],
        [/\]/, 'comment'],
      ],

      multiLineString: [
        [/\]=*\]/, 'string', '@pop'],
        [/[^\]]+/, 'string'],
        [/\]/, 'string'],
      ],

      doubleQuoteString: [
        [/[^\\"]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop'],
      ],

      singleQuoteString: [
        [/[^\\']+/, 'string'],
        [/\\./, 'string.escape'],
        [/'/, 'string', '@pop'],
      ],
    },
  });

  // Register completion provider
  monaco.languages.registerCompletionItemProvider('pixoscript', {
    triggerCharacters: ['.'],
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position);
      const linePrefix = model.getValueInRange({
        startLineNumber: position.lineNumber,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: word.startColumn,
      });
      const hasPixosUiPrefix = /\bpixos\.ui\.$/.test(linePrefix);
      const hasPixosPrefix = !hasPixosUiPrefix && /\bpixos\.$/.test(linePrefix);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const suggestions = [];

      // Add PixoScript API suggestions
      for (const [name, doc] of Object.entries(PIXOS_API)) {
        if (hasPixosUiPrefix && !name.startsWith('pixos.ui.')) continue;
        const insertText = hasPixosUiPrefix
          ? name.replace(/^pixos\.ui\./, '')
          : hasPixosPrefix
            ? name.replace(/^pixos\./, '')
            : name;
        suggestions.push({
          label: name,
          kind: monaco.languages.CompletionItemKind.Function,
          insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: {
            value: `**${doc.signature}**\n\n${doc.description}\n\n${doc.example ? '```lua\n' + doc.example + '\n```' : ''}`,
          },
          range,
        });
      }

      // Add Lua keywords (skip when completing after "pixos." or "pixos.ui.")
      if (!hasPixosPrefix && !hasPixosUiPrefix) {
        const keywords = [
          'local',
          'function',
          'end',
          'if',
          'then',
          'else',
          'elseif',
          'for',
          'while',
          'do',
          'repeat',
          'until',
          'return',
          'break',
          'and',
          'or',
          'not',
          'true',
          'false',
          'nil',
          'in',
        ];
        keywords.forEach(kw => {
          suggestions.push({
            label: kw,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: kw,
            range,
          });
        });
      }

      return { suggestions };
    },
  });

  // Register hover provider
  monaco.languages.registerHoverProvider('pixoscript', {
    provideHover: (model, position) => {
      const word = model.getWordAtPosition(position);
      if (!word) return null;

      // Inspect the exact pixos.<method> token at the hovered column rather
      // than matching the first pixos.* occurrence on the line.
      const lineContent = model.getLineContent(position.lineNumber);
      const beforeWord = lineContent.slice(0, word.startColumn - 1);
      const apiName = /\bpixos\.ui\.$/.test(beforeWord)
        ? `pixos.ui.${word.word}`
        : /\bpixos\.$/.test(beforeWord)
          ? `pixos.${word.word}`
          : null;
      if (apiName && PIXOS_API[apiName]) {
        const doc = PIXOS_API[apiName];
        return {
          range: new monaco.Range(
            position.lineNumber,
            word.startColumn,
            position.lineNumber,
            word.endColumn
          ),
          contents: [
            { value: `**${doc.signature}**` },
            { value: doc.description },
            ...(doc.params
              ? [{ value: '**Parameters:**\n' + doc.params.map(p => `- ${p}`).join('\n') }]
              : []),
            ...(doc.returns ? [{ value: `**Returns:** ${doc.returns}` }] : []),
            ...(doc.example ? [{ value: '**Example:**\n```lua\n' + doc.example + '\n```' }] : []),
          ],
        };
      }

      return null;
    },
  });

  // Define theme for PixoScript
  monaco.editor.defineTheme('pixoscript-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'C586C0' },
      { token: 'keyword.pixos', foreground: '4EC9B0', fontStyle: 'bold' },
      { token: 'variable.pixos', foreground: '9CDCFE' },
      { token: 'type.builtin', foreground: '4FC1FF' },
      { token: 'string', foreground: 'CE9178' },
      { token: 'string.escape', foreground: 'D7BA7D' },
      { token: 'number', foreground: 'B5CEA8' },
      { token: 'number.hex', foreground: 'B5CEA8' },
      { token: 'operator', foreground: 'D4D4D4' },
      { token: 'identifier', foreground: '9CDCFE' },
      { token: 'delimiter', foreground: 'D4D4D4' },
    ],
    colors: {
      'editor.background': '#0a0f1a',
      'editor.foreground': '#e6eef8',
    },
  });
}

export default registerPixoScriptLanguage;
