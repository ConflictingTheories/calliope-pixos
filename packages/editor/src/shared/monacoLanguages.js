/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Unified Monaco Languages & Themes
 * Single source of truth for registering all custom Monaco languages
 * (PixoScript, SpritzCut, PXSL, GLSL), resolving file paths/extensions
 * to Monaco language IDs, and defining unified Forge Dark & Studio Light
 * themes so multiple mounted Monaco instances never clobber each other.
 */

import { registerPixoScriptLanguage } from './pixoscriptLanguage.js';
import { registerSpritzCutLanguage } from './spritzcutLanguage.js';
import { registerPXSLLanguage } from './pxslLanguage.js';
import { registerPXFXLanguage } from './pxfxLanguage.js';

export const MONACO_DARK_THEME = 'pixos-dark';
export const MONACO_LIGHT_THEME = 'pixos-light';

/**
 * Resolve the active unified Monaco theme name for Forge Dark / Studio Light.
 *
 * @param {'dark'|'light'} mode
 * @returns {string}
 */
export function getMonacoTheme(mode) {
  return mode === 'light' ? MONACO_LIGHT_THEME : MONACO_DARK_THEME;
}

/**
 * Extension / alias to Monaco language ID table.
 * @type {Record<string, string>}
 */
const LANGUAGE_MAP = {
  pxs: 'pixoscript',
  pixoscript: 'pixoscript',
  lua: 'pixoscript',
  pxc: 'spritzcut',
  spritzcut: 'spritzcut',
  pxsl: 'pxsl',
  pxfx: 'pxfx',
  pixofx: 'pxfx',
  glsl: 'glsl',
  vert: 'glsl',
  frag: 'glsl',
  md: 'markdown',
  markdown: 'markdown',
  json: 'json',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  typescript: 'typescript',
  css: 'css',
  html: 'html',
  htm: 'html',
  xml: 'xml',
  svg: 'xml',
  yml: 'yaml',
  yaml: 'yaml',
  txt: 'plaintext',
  text: 'plaintext',
  csv: 'plaintext',
  plaintext: 'plaintext',
};

/**
 * Resolve a file path, extension, or language alias to a valid Monaco language ID.
 *
 * @param {string} [langOrPath]
 * @param {string} [fallbackPath]
 * @returns {string}
 */
export function resolveMonacoLanguage(langOrPath, fallbackPath = '') {
  const tryResolve = raw => {
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) return null;
    if (LANGUAGE_MAP[trimmed]) return LANGUAGE_MAP[trimmed];
    const dotIdx = trimmed.lastIndexOf('.');
    if (dotIdx >= 0 && dotIdx < trimmed.length - 1) {
      const ext = trimmed.slice(dotIdx + 1);
      if (LANGUAGE_MAP[ext]) return LANGUAGE_MAP[ext];
    }
    return null;
  };

  // If the explicit lang is generic ('plaintext') and a more specific path is known,
  // prefer the path's language so files opened via openRaw still get highlighting.
  const fromPath = tryResolve(fallbackPath);
  const fromLang = tryResolve(langOrPath);
  if (fromLang && fromLang !== 'plaintext') return fromLang;
  if (fromPath) return fromPath;
  if (fromLang) return fromLang;
  return 'plaintext';
}

/**
 * Register a Monarch tokenizer for GLSL (.glsl, .vert, .frag) idempotently.
 *
 * @param {typeof import('monaco-editor')} monaco
 */
export function registerGLSLLanguage(monaco) {
  if (!monaco?.languages?.getLanguages) return;
  if (monaco.languages.getLanguages().some(lang => lang.id === 'glsl')) return;

  monaco.languages.register({
    id: 'glsl',
    extensions: ['.glsl', '.vert', '.frag'],
    aliases: ['GLSL', 'glsl', 'OpenGL Shading Language'],
    mimetypes: ['text/x-glsl'],
  });

  monaco.languages.setMonarchTokensProvider('glsl', {
    defaultToken: '',
    tokenPostfix: '.glsl',

    keywords: [
      'attribute',
      'const',
      'uniform',
      'varying',
      'layout',
      'centroid',
      'flat',
      'smooth',
      'noperspective',
      'break',
      'continue',
      'do',
      'for',
      'while',
      'switch',
      'case',
      'default',
      'if',
      'else',
      'in',
      'out',
      'inout',
      'invariant',
      'discard',
      'return',
      'struct',
      'precision',
      'highp',
      'mediump',
      'lowp',
      'true',
      'false',
    ],

    types: [
      'void',
      'bool',
      'int',
      'uint',
      'float',
      'double',
      'vec2',
      'vec3',
      'vec4',
      'ivec2',
      'ivec3',
      'ivec4',
      'uvec2',
      'uvec3',
      'uvec4',
      'bvec2',
      'bvec3',
      'bvec4',
      'mat2',
      'mat3',
      'mat4',
      'mat2x2',
      'mat2x3',
      'mat2x4',
      'mat3x2',
      'mat3x3',
      'mat3x4',
      'mat4x2',
      'mat4x3',
      'mat4x4',
      'sampler2D',
      'sampler3D',
      'samplerCube',
      'sampler2DShadow',
      'samplerCubeShadow',
      'sampler2DArray',
    ],

    builtins: [
      'gl_Position',
      'gl_PointSize',
      'gl_FragCoord',
      'gl_FrontFacing',
      'gl_PointCoord',
      'gl_FragColor',
      'gl_FragData',
      'gl_FragDepth',
      'gl_VertexID',
      'gl_InstanceID',
      'radians',
      'degrees',
      'sin',
      'cos',
      'tan',
      'asin',
      'acos',
      'atan',
      'pow',
      'exp',
      'log',
      'exp2',
      'log2',
      'sqrt',
      'inversesqrt',
      'abs',
      'sign',
      'floor',
      'ceil',
      'fract',
      'mod',
      'min',
      'max',
      'clamp',
      'mix',
      'step',
      'smoothstep',
      'length',
      'distance',
      'dot',
      'cross',
      'normalize',
      'faceforward',
      'reflect',
      'refract',
      'texture',
      'texture2D',
      'textureCube',
      'texelFetch',
      'dFdx',
      'dFdy',
      'fwidth',
    ],

    operators: [
      '=',
      '>',
      '<',
      '!',
      '~',
      '?',
      ':',
      '==',
      '<=',
      '>=',
      '!=',
      '&&',
      '||',
      '++',
      '--',
      '+',
      '-',
      '*',
      '/',
      '&',
      '|',
      '^',
      '%',
      '<<',
      '>>',
      '+=',
      '-=',
      '*=',
      '/=',
    ],

    symbols: /[=><!~?:&|+\-*/^%]+/,

    tokenizer: {
      root: [
        [/#\s*\w+.*$/, 'keyword.directive'],
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [
          /[a-zA-Z_]\w*/,
          {
            cases: {
              '@keywords': 'keyword',
              '@types': 'type',
              '@builtins': 'type.builtin',
              '@default': 'identifier',
            },
          },
        ],
        [/\d*\.\d+([eE][-+]?\d+)?[fF]?/, 'number.float'],
        [/0[xX][0-9a-fA-F]+[uU]?/, 'number.hex'],
        [/\d+[uUfF]?/, 'number'],
        [/[{}()[\]]/, '@brackets'],
        [
          /@symbols/,
          {
            cases: {
              '@operators': 'operator',
              '@default': '',
            },
          },
        ],
        [/[;,.]/, 'delimiter'],
        [/\s+/, 'white'],
      ],
      comment: [
        [/[^/*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/[/*]/, 'comment'],
      ],
    },
  });
}

let themesRegistered = false;

/**
 * Define unified Forge Dark (`pixos-dark`) and Studio Light (`pixos-light`)
 * Monaco themes containing token rules for all supported languages.
 *
 * @param {typeof import('monaco-editor')} monaco
 */
export function registerMonacoThemes(monaco) {
  if (!monaco?.editor?.defineTheme || themesRegistered) return;
  themesRegistered = true;

  monaco.editor.defineTheme(MONACO_DARK_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6E8A6E', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'C586C0' },
      { token: 'keyword.pixos', foreground: '4ECDC4', fontStyle: 'bold' },
      { token: 'keyword.directive', foreground: 'FF6B9D', fontStyle: 'bold' },
      { token: 'keyword.command', foreground: '569CD6', fontStyle: 'bold' },
      { token: 'keyword.control', foreground: 'DCDCAA' },
      { token: 'keyword.cutin', foreground: 'FF79C6', fontStyle: 'bold' },
      { token: 'variable.pixos', foreground: '9CDCFE' },
      { token: 'variable.speaker', foreground: '4ECDC4', fontStyle: 'bold' },
      { token: 'variable.speaker.cutin', foreground: 'FF79C6', fontStyle: 'bold' },
      { token: 'variable.parameter', foreground: '9CDCFE' },
      { token: 'type', foreground: 'A78BFA' },
      { token: 'type.builtin', foreground: '4FC1FF' },
      { token: 'type.command', foreground: '4FC1FF' },
      { token: 'constant.expression', foreground: 'CE9178' },
      { token: 'string', foreground: 'CE9178' },
      { token: 'string.quote', foreground: 'CE9178' },
      { token: 'string.escape', foreground: 'D7BA7D' },
      { token: 'string.path', foreground: 'D7BA7D' },
      { token: 'string.value', foreground: 'CE9178' },
      { token: 'number', foreground: 'FBBF24' },
      { token: 'number.float', foreground: 'FBBF24' },
      { token: 'number.hex', foreground: 'B5CEA8' },
      { token: 'operator', foreground: 'D4D4D4' },
      { token: 'operator.chain', foreground: 'DCDCAA', fontStyle: 'bold' },
      { token: 'operator.parallel', foreground: 'FF79C6', fontStyle: 'bold' },
      { token: 'identifier', foreground: 'E6EEF8' },
      { token: 'delimiter', foreground: 'CBD5E1' },
      { token: 'delimiter.bracket', foreground: 'FBBF24' },
    ],
    colors: {
      'editor.background': '#0a0f1a',
      'editor.foreground': '#e6eef8',
      'editorLineNumber.foreground': '#64748b',
      'editorLineNumber.activeForeground': '#e6eef8',
      'editor.lineHighlightBackground': '#141c2f',
    },
  });

  monaco.editor.defineTheme(MONACO_LIGHT_THEME, {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '4B7A47', fontStyle: 'italic' },
      { token: 'keyword', foreground: '7C3AED' },
      { token: 'keyword.pixos', foreground: '0D9488', fontStyle: 'bold' },
      { token: 'keyword.directive', foreground: 'BE185D', fontStyle: 'bold' },
      { token: 'keyword.command', foreground: '1D4ED8', fontStyle: 'bold' },
      { token: 'keyword.control', foreground: 'B45309' },
      { token: 'keyword.cutin', foreground: 'BE185D', fontStyle: 'bold' },
      { token: 'variable.pixos', foreground: '0369A1' },
      { token: 'variable.speaker', foreground: '0D9488', fontStyle: 'bold' },
      { token: 'variable.speaker.cutin', foreground: 'BE185D', fontStyle: 'bold' },
      { token: 'variable.parameter', foreground: '0369A1' },
      { token: 'type', foreground: '6D28D9' },
      { token: 'type.builtin', foreground: '0284C7' },
      { token: 'type.command', foreground: '0284C7' },
      { token: 'constant.expression', foreground: 'B45309' },
      { token: 'string', foreground: 'A31515' },
      { token: 'string.quote', foreground: 'A31515' },
      { token: 'string.escape', foreground: '92400E' },
      { token: 'string.path', foreground: '92400E' },
      { token: 'string.value', foreground: 'A31515' },
      { token: 'number', foreground: '047857' },
      { token: 'number.float', foreground: '047857' },
      { token: 'number.hex', foreground: '047857' },
      { token: 'operator', foreground: '334155' },
      { token: 'operator.chain', foreground: 'B45309', fontStyle: 'bold' },
      { token: 'operator.parallel', foreground: 'BE185D', fontStyle: 'bold' },
      { token: 'identifier', foreground: '1E293B' },
      { token: 'delimiter', foreground: '475569' },
      { token: 'delimiter.bracket', foreground: 'B45309' },
    ],
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#14141c',
      'editorLineNumber.foreground': '#64748b',
      'editorLineNumber.activeForeground': '#14141c',
      'editor.lineHighlightBackground': '#f1f5f9',
    },
  });
}

/**
 * Idempotently register all custom PixoSpritz Monaco languages and unified themes.
 *
 * @param {typeof import('monaco-editor')} monaco
 */
export function registerAllEditorLanguages(monaco) {
  if (!monaco) return;
  registerPixoScriptLanguage(monaco);
  registerSpritzCutLanguage(monaco);
  registerPXSLLanguage(monaco);
  registerPXFXLanguage(monaco);
  registerGLSLLanguage(monaco);
  registerMonacoThemes(monaco);
}

export default registerAllEditorLanguages;
