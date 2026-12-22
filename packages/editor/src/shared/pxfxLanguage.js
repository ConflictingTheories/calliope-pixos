/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Monaco language definition for PixoFX (.pxfx) — Pixel VFX Assembly Sub-DSL.
 */

const DIRECTIVES = [
  'FX',
  'NAME',
  'CATEGORY',
  'DURATION',
  'SEED',
  'LOOP',
  'SPACE',
  'PALETTE',
  'PHASE',
];
const OPCODES = [
  'PIXEL',
  'RECT',
  'CIRCLE',
  'FLASH',
  'RING',
  'LINE',
  'BEAM',
  'ARC',
  'SLASH',
  'BURST',
  'SPARK',
  'WAVE',
  'FRACTAL',
  'SMOKE',
  'DITHER',
  'FIREBALL',
  'RAYS',
  'SIGIL',
  'COLUMN',
  'CUTS',
  'METEOR',
  'VORTEX',
  'SPIKES',
  'FLAME',
  'STREAKS',
  'GHOSTS',
  'BOLT',
  'TENDRILS',
  'CALL',
];
const LAYERS = [
  'front',
  'back',
  'both',
  'screen',
  'world',
  'linear',
  'out',
  'in',
  'io',
  'branch',
  'bolt',
  'crystal',
  'koch',
];

/**
 * Registers the `pxfx` Monaco language idempotently.
 * @param {typeof import('monaco-editor')} monaco
 */
export function registerPXFXLanguage(monaco) {
  if (!monaco?.languages?.getLanguages) return;
  if (monaco.languages.getLanguages().some(lang => lang.id === 'pxfx')) return;

  monaco.languages.register({
    id: 'pxfx',
    extensions: ['.pxfx'],
    aliases: ['PixoFX', 'pxfx'],
    mimetypes: ['text/x-pxfx'],
  });

  monaco.languages.setMonarchTokensProvider('pxfx', {
    defaultToken: '',
    tokenPostfix: '.pxfx',
    directives: DIRECTIVES,
    opcodes: OPCODES,
    layers: LAYERS,
    tokenizer: {
      root: [
        [/;.*$/, 'comment'],
        [/\/\/.*$/, 'comment'],
        [/#[0-9a-fA-F]{3,6}\b/, 'string.value'],
        [/"[^"]*"/, 'string'],
        [/'[^']*'/, 'string'],
        [/-?\d+(?:\.\d+)?\.\.-?\d+(?:\.\d+)?/, 'number.float'],
        [/-?\d+(?:\.\d+)?/, 'number'],
        [/[a-zA-Z_]\w*(?==)/, 'variable.parameter'],
        [
          /[a-zA-Z_]\w*/,
          {
            cases: {
              '@directives': 'keyword.directive',
              '@opcodes': 'keyword.command',
              '@layers': 'type',
              '@default': 'identifier',
            },
          },
        ],
        [/=/, 'operator'],
        [/\s+/, 'white'],
      ],
    },
  });

  monaco.languages.registerCompletionItemProvider('pxfx', {
    provideCompletionItems: () => {
      const suggestions = [
        ...DIRECTIVES.map(d => ({
          label: d,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: d === 'PHASE' ? 'PHASE 0.00 1.00 front' : `${d} `,
          documentation: `PixoFX header/block directive: ${d}`,
        })),
        ...OPCODES.map(op => ({
          label: op,
          kind: monaco.languages.CompletionItemKind.Function,
          insertText: `${op} `,
          documentation: `PixoFX native pixel primitive opcode: ${op}`,
        })),
      ];
      return { suggestions };
    },
  });
}

export default registerPXFXLanguage;
