/** @vitest-environment jsdom */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ShortcutHelp, prettyChord } from '../ShortcutHelp.jsx';
import { commands } from '../commands.js';

describe('ShortcutHelp', () => {
  it('formats key chords consistently', () => {
    expect(prettyChord('ctrl+shift+z')).toBe('Ctrl + Shift + Z');
    expect(prettyChord('alt+click')).toBe('Alt + Click');
  });

  it('lists synchronized map, playtest, and desktop shortcuts and filters by group and search', () => {
    const off = commands.register(
      {
        id: 'map.tool.select',
        title: 'Map: Select tool',
        group: 'map',
        shortcut: 'v',
        run: () => {},
      },
      { allowMultiple: true }
    );
    try {
      render(<ShortcutHelp open onClose={() => {}} />);

      // Deduplicates live registered command against static fallback
      expect(screen.getAllByText(/Map: Select tool/i)).toHaveLength(1);
      expect(screen.getByText('Exit Playtest immediately')).toBeVisible();
      expect(screen.getByText('Focus PixoSpritz Console window')).toBeVisible();

      // Group filter narrows visible sections
      fireEvent.click(screen.getByRole('button', { name: /playtest runner/i }));
      expect(screen.getByText('Exit Playtest immediately')).toBeVisible();
      expect(screen.queryByText('Focus PixoSpritz Console window')).not.toBeInTheDocument();

      // Search filters commands
      fireEvent.click(screen.getByRole('button', { name: 'All' }));
      fireEvent.change(screen.getByLabelText('Filter commands'), {
        target: { value: 'Console window' },
      });
      expect(screen.getByText('Focus PixoSpritz Console window')).toBeVisible();
      expect(screen.queryByText('Exit Playtest immediately')).not.toBeInTheDocument();
    } finally {
      off();
    }
  });
});
