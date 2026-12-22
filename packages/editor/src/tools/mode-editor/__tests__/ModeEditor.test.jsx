/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { ToastProvider } from '@pixospritz/ui';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange, options }) => (
    <textarea
      aria-label={options?.ariaLabel || 'Mock code editor'}
      value={value}
      onChange={e => onChange?.(e.target.value)}
    />
  ),
  loader: { config: vi.fn() },
}));

vi.mock('../../../monacoSetup.js', () => ({
  monaco: {
    languages: {
      register: vi.fn(),
      setMonarchTokensProvider: vi.fn(),
      setLanguageConfiguration: vi.fn(),
      registerCompletionItemProvider: vi.fn(),
      registerHoverProvider: vi.fn(),
      getLanguages: vi.fn(() => []),
    },
    editor: { defineTheme: vi.fn(), setTheme: vi.fn(), setModelMarkers: vi.fn() },
    MarkerSeverity: { Error: 8, Warning: 4, Info: 2, Hint: 1 },
  },
}));

import ModeEditor from '../ModeEditor.jsx';

describe('ModeEditor', () => {
  it('renders embedded mode editor with mode list and controls', () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { container } = render(
      <ToastProvider>
        <ModeEditor
          embedded
          modes={[{ name: 'explore', setup: 'modes/explore/setup.pxs' }]}
          initialMode={{ name: 'explore', setup: 'modes/explore/setup.pxs' }}
          onSave={onSave}
        />
      </ToastProvider>
    );
    expect(container.textContent).toContain('explore');
  });
});
