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
 * Live registry of installed `.pxpack` plugin libraries & `scripts/lib/*.pxs` exports
 * powering dynamic `pixos.lib.<ns>.*` Monaco completions and hover docs.
 * @type {Record<string, { signature: string, description: string, category?: string, params?: string[] }>}
 */
let DYNAMIC_PACK_API = {};

/**
 * Updates Monaco's live `pixos.lib.*` completion & hover registry from mounted packs/libs.
 * @param {Array<{ id?: string, namespace: string, name?: string, description?: string, exports?: Array<{ name: string, params?: string[], doc?: string }> }>} packs
 */
export function setDynamicPackApi(packs = []) {
  const next = {};
  for (const pack of Array.isArray(packs) ? packs : []) {
    const ns = String(pack?.namespace || '').trim();
    if (!ns) continue;
    next[`pixos.lib.${ns}`] = {
      signature: `lib.${ns}`,
      description:
        pack.description || `Mounted library namespace from ${pack.name || pack.id || ns}.`,
      category: 'Pack Library',
    };
    for (const exp of Array.isArray(pack.exports) ? pack.exports : []) {
      if (!exp?.name) continue;
      const paramsList = Array.isArray(exp.params) ? exp.params : [];
      next[`pixos.lib.${ns}.${exp.name}`] = {
        signature: `lib.${ns}.${exp.name}(${paramsList.join(', ')})`,
        description: exp.doc || `Exported function from ${pack.name || ns}.`,
        params: paramsList,
        category: `Pack: ${pack.name || ns}`,
      };
    }
  }
  DYNAMIC_PACK_API = next;
}

/**
 * Returns the current dynamic `pixos.lib.*` API map.
 */
export function getDynamicPackApi() {
  return DYNAMIC_PACK_API;
}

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
      const libNsMatch = linePrefix.match(/\bpixos\.lib\.([a-zA-Z_][a-zA-Z0-9_]*)\.$/);
      const hasPixosLibPrefix = !libNsMatch && /\bpixos\.lib\.$/.test(linePrefix);
      const nestedNsMatch =
        !libNsMatch && !hasPixosLibPrefix ? linePrefix.match(/\bpixos\.(ui|db|hooks)\.$/) : null;
      const nestedNs = nestedNsMatch ? nestedNsMatch[1] : null;
      const hasPixosPrefix =
        !libNsMatch && !hasPixosLibPrefix && !nestedNs && /\bpixos\.$/.test(linePrefix);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const suggestions = [];
      const combinedApi = { ...PIXOS_API, ...DYNAMIC_PACK_API };

      // Add PixoScript & dynamic pack library API suggestions
      for (const [name, doc] of Object.entries(combinedApi)) {
        if (libNsMatch) {
          const expected = `pixos.lib.${libNsMatch[1]}.`;
          if (!name.startsWith(expected)) continue;
        } else if (hasPixosLibPrefix) {
          if (!name.startsWith('pixos.lib.')) continue;
          if (name.slice('pixos.lib.'.length).includes('.')) continue;
        } else if (nestedNs) {
          if (!name.startsWith(`pixos.${nestedNs}.`)) continue;
        }
        const insertText = libNsMatch
          ? name.slice(`pixos.lib.${libNsMatch[1]}.`.length)
          : hasPixosLibPrefix
            ? name.slice('pixos.lib.'.length)
            : nestedNs
              ? name.slice(`pixos.${nestedNs}.`.length)
              : hasPixosPrefix
                ? name.replace(/^pixos\./, '')
                : name;
        suggestions.push({
          label: name,
          kind: hasPixosLibPrefix
            ? monaco.languages.CompletionItemKind.Module
            : monaco.languages.CompletionItemKind.Function,
          insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: {
            value: `**${doc.signature}**\n\n${doc.description}\n\n${doc.example ? '```lua\n' + doc.example + '\n```' : ''}`,
          },
          range,
        });
      }

      // Add Lua keywords (skip when completing after any "pixos." namespace)
      if (!hasPixosPrefix && !nestedNs && !hasPixosLibPrefix && !libNsMatch) {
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
      const libFnMatch = beforeWord.match(/\bpixos\.lib\.([a-zA-Z_][a-zA-Z0-9_]*)\.$/);
      const nestedHoverMatch = beforeWord.match(/\bpixos\.(ui|db|hooks|lib)\.$/);
      const apiName = libFnMatch
        ? `pixos.lib.${libFnMatch[1]}.${word.word}`
        : nestedHoverMatch
          ? `pixos.${nestedHoverMatch[1]}.${word.word}`
          : /\bpixos\.$/.test(beforeWord)
            ? `pixos.${word.word}`
            : null;
      const doc = apiName ? PIXOS_API[apiName] || DYNAMIC_PACK_API[apiName] : null;
      if (doc) {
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
