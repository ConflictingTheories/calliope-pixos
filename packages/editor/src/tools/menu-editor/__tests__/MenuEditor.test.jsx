/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import MenuEditor, { normalizeMenusDocument } from '../MenuEditor.jsx';

describe('normalizeMenusDocument', () => {
  it('normalizes a menus object map into the canonical shape', () => {
    const doc = normalizeMenusDocument({
      menus: {
        pause: {
          title: 'Paused',
          items: [{ id: 'resume', label: 'Resume', action: 'resume' }],
        },
      },
    });
    expect(doc.menus.pause.title).toBe('Paused');
    expect(doc.menus.pause.items[0]).toMatchObject({ id: 'resume', label: 'Resume' });
  });

  it('normalises a menus array and seeds a default when empty', () => {
    const doc = normalizeMenusDocument({ menus: [{ id: 'main', title: 'Main', items: [] }] });
    expect(Object.keys(doc.menus)).toEqual(['main']);
    expect(normalizeMenusDocument(null).menus['main-menu'].items.length).toBeGreaterThan(0);
  });
});

const sample = JSON.stringify({
  menus: {
    'main-menu': {
      title: 'Elemental Trials',
      items: [
        { id: 'new-game', label: 'New Game', action: 'new_game' },
        { id: 'settings', label: 'Settings', action: 'open_settings' },
      ],
    },
  },
});

describe('MenuEditor', () => {
  it('edits an item label and saves the canonical document', () => {
    const onSave = vi.fn();
    render(<MenuEditor content={sample} onSave={onSave} />);

    fireEvent.click(screen.getByRole('tab', { name: /Items/ }));
    const labelInput = screen.getByDisplayValue('New Game');
    fireEvent.change(labelInput, { target: { value: 'Begin' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save menus' }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0].menus['main-menu'].items[0].label).toBe('Begin');
  });

  it('adds and removes items with order controls', () => {
    render(<MenuEditor content={sample} onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add item' }));
    expect(screen.getByText('3 items')).toBeInTheDocument();
    const removes = screen.getAllByRole('button', { name: 'Remove item' });
    fireEvent.click(removes[removes.length - 1]);
    expect(screen.getByText('2 items')).toBeInTheDocument();
  });

  it('previews selection with the keyboard like MenuManager', () => {
    render(<MenuEditor content={sample} onSave={vi.fn()} />);
    const preview = screen.getByRole('complementary', { name: 'Menu preview' });
    const box = preview.querySelector('.ps-menu-editor__preview-box');
    expect(screen.getByText(/Selected: New Game/)).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getByText(/Selected: Settings/)).toBeInTheDocument();
  });

  it('edits canonical multi-menu metadata cleanly', () => {
    const doc = JSON.stringify({
      menus: {
        pause: {
          id: 'pause',
          title: 'Paused',
          items: [{ id: 'resume', label: 'Resume', action: 'resume' }],
        },
      },
    });
    render(<MenuEditor content={doc} onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Menu/ }));
    expect(screen.getByDisplayValue('pause')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Paused')).toBeInTheDocument();
  });

  it('renders the UI Theme studio presets and saves clean ornate theme config', async () => {
    const onSaveTheme = vi.fn().mockResolvedValue(undefined);
    render(<MenuEditor content={sample} onSave={vi.fn()} onSaveTheme={onSaveTheme} />);

    fireEvent.click(screen.getByRole('tab', { name: /UI Theme/ }));
    expect(screen.getByText(/Cobalt Filigree/)).toBeInTheDocument();
    const parchmentBtn = screen.getByRole('button', { name: /Illuminated Parchment/ });
    fireEvent.click(parchmentBtn);

    const saveThemeBtn = screen.getByRole('button', { name: 'Save Theme to Manifest' });
    expect(saveThemeBtn).not.toBeDisabled();
    fireEvent.click(saveThemeBtn);

    expect(onSaveTheme).toHaveBeenCalledOnce();
    const saved = onSaveTheme.mock.calls[0][0];
    expect(saved.preset).toBe('illuminated-parchment');
    expect(saved.frameStyle).toBe('royal-crest');
    expect(saved.cornerOrnament).toBe('filigree');
    expect(saved.panelPadding).toBeGreaterThan(0);
    expect(saved).not.toHaveProperty('id');
    expect(saved).not.toHaveProperty('name');
    expect(saved).not.toHaveProperty('subtitle');
  });
});
