import { describe, expect, it, vi } from 'vitest';
import {
  MONACO_DARK_THEME,
  MONACO_LIGHT_THEME,
  getMonacoTheme,
  registerAllEditorLanguages,
  resolveMonacoLanguage,
} from '../monaco-languages.js';
import { resolveScriptAssetPath } from '../scriptPaths.js';

describe('monaco-languages', () => {
  it('resolves language IDs from filenames, extensions, and explicit aliases', () => {
    expect(resolveMonacoLanguage('scripts/intro.pxs')).toBe('pixoscript');
    expect(resolveMonacoLanguage('scripts/helper.lua')).toBe('pixoscript');
    expect(resolveMonacoLanguage('cutscenes/opening.pxc')).toBe('spritzcut');
    expect(resolveMonacoLanguage('shaders/bloom.pxsl')).toBe('pxsl');
    expect(resolveMonacoLanguage('shaders/water.glsl')).toBe('glsl');
    expect(resolveMonacoLanguage('shaders/water.vert')).toBe('glsl');
    expect(resolveMonacoLanguage('shaders/water.frag')).toBe('glsl');
    expect(resolveMonacoLanguage('README.md')).toBe('markdown');
    expect(resolveMonacoLanguage('docs/guide.markdown')).toBe('markdown');
    expect(resolveMonacoLanguage('manifest.json')).toBe('json');
    expect(resolveMonacoLanguage('src/main.js')).toBe('javascript');
    expect(resolveMonacoLanguage('src/types.ts')).toBe('typescript');
    expect(resolveMonacoLanguage('notes.txt')).toBe('plaintext');
    expect(resolveMonacoLanguage('markdown')).toBe('markdown');
    expect(resolveMonacoLanguage('pxs')).toBe('pixoscript');
  });

  it('prefers fallbackPath extension when primary language is plaintext', () => {
    expect(resolveMonacoLanguage('plaintext', 'docs/README.md')).toBe('markdown');
    expect(resolveMonacoLanguage('plaintext', 'shaders/crt.glsl')).toBe('glsl');
    expect(resolveMonacoLanguage('plaintext', 'notes.txt')).toBe('plaintext');
  });

  it('returns unified dark and light Monaco theme IDs', () => {
    expect(getMonacoTheme('dark')).toBe(MONACO_DARK_THEME);
    expect(getMonacoTheme('light')).toBe(MONACO_LIGHT_THEME);
    expect(getMonacoTheme()).toBe(MONACO_DARK_THEME);
  });

  it('registers all custom languages and unified themes idempotently', () => {
    const registered = new Set();
    const defineTheme = vi.fn();
    const monaco = {
      languages: {
        getLanguages: () => Array.from(registered, id => ({ id })),
        register: ({ id }) => registered.add(id),
        setMonarchTokensProvider: vi.fn(),
        setLanguageConfiguration: vi.fn(),
        registerCompletionItemProvider: vi.fn(),
        registerHoverProvider: vi.fn(),
        CompletionItemKind: { Function: 1, Keyword: 14 },
        CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
      },
      editor: { defineTheme },
    };

    registerAllEditorLanguages(monaco);
    registerAllEditorLanguages(monaco);

    expect(registered.has('pixoscript')).toBe(true);
    expect(registered.has('spritzcut')).toBe(true);
    expect(registered.has('pxsl')).toBe(true);
    expect(registered.has('glsl')).toBe(true);
    expect(defineTheme).toHaveBeenCalledWith(MONACO_DARK_THEME, expect.any(Object));
    expect(defineTheme).toHaveBeenCalledWith(MONACO_LIGHT_THEME, expect.any(Object));
  });
});

describe('resolveScriptAssetPath', () => {
  it('normalizes shorthand script names and preserves known extensions', () => {
    expect(resolveScriptAssetPath('npc_talk')).toBe('scripts/npc_talk.pxs');
    expect(resolveScriptAssetPath('scripts/npc_talk')).toBe('scripts/npc_talk.pxs');
    expect(resolveScriptAssetPath('scripts/npc_talk.pxs')).toBe('scripts/npc_talk.pxs');
    expect(resolveScriptAssetPath('cutscenes/intro.pxc')).toBe('cutscenes/intro.pxc');
    expect(resolveScriptAssetPath('docs/notes.md')).toBe('docs/notes.md');
    expect(resolveScriptAssetPath('README.markdown')).toBe('README.markdown');
    expect(resolveScriptAssetPath('shaders/crt.pxsl')).toBe('shaders/crt.pxsl');
    expect(resolveScriptAssetPath('  ')).toBe('');
    expect(resolveScriptAssetPath(null)).toBe('');
  });
});
