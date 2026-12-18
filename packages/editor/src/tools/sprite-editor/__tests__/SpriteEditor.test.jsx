/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import SpriteEditor from '../index.jsx';

const sprite = {
  type: 'characters/hero',
  src: 'sprites/hero.png',
  tileSize: [16, 16],
  sheetSize: [64, 64],
  frames: {
    S: [
      [0, 0],
      [16, 0],
    ],
    N: [[0, 16]],
  },
  animations: { walk: { frames: [0, 1], speed: 5, loop: true } },
  states: [],
};

const renderEditor = (overrides = {}) =>
  render(
    <SpriteEditor
      content={JSON.stringify(sprite)}
      onSave={vi.fn()}
      resolveSpriteImage={vi.fn().mockResolvedValue('data:image/png;base64,')}
      {...overrides}
    />
  );

describe('SpriteEditor — layout', () => {
  it('shows a sticky preview rail and tabbed sections', () => {
    renderEditor();
    expect(screen.getByRole('complementary', { name: 'Preview' })).toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: 'Sprite sections' });
    expect(tabs).toBeInTheDocument();
    for (const name of [/Frames/, /Animations/, /States/, /Sprite/]) {
      expect(screen.getByRole('tab', { name })).toBeInTheDocument();
    }
  });

  it('reports the sheet and cell metrics in the header', () => {
    renderEditor();
    expect(screen.getByText(/64×64px sheet/)).toBeInTheDocument();
    expect(screen.getByText(/16×16px cells/)).toBeInTheDocument();
  });
});

describe('SpriteEditor — frames', () => {
  it('keeps X (column) and Y (row) on their own axes', () => {
    const onSave = vi.fn();
    renderEditor({ onSave });
    const [xField, yField] = screen.getAllByRole('spinbutton');
    fireEvent.change(xField, { target: { value: '32' } });
    const savedX = screen.getAllByRole('spinbutton')[0];
    expect(savedX.value).toBe('32');
    // Y untouched
    expect(yField.value).toBe('0');

    fireEvent.change(screen.getAllByRole('spinbutton')[1], { target: { value: '16' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save sprite' }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0].frames.S[0]).toEqual([32, 16]);
  });

  it('adds frames from the strip', () => {
    renderEditor();
    const before = screen.getAllByRole('tab', { name: /Frames/ })[0].textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Add frame' }));
    const after = screen.getAllByRole('tab', { name: /Frames/ })[0].textContent;
    expect(after).not.toBe(before);
  });
});

describe('SpriteEditor — preview alignment', () => {
  it('shows the frame index within the animation and its source cell', () => {
    renderEditor();
    const preview = screen.getByRole('complementary', { name: 'Preview' });
    expect(preview).toHaveTextContent('frame');
    expect(preview).toHaveTextContent('[0, 0]');
  });

  it('surfaces a sheet load failure without crashing', async () => {
    renderEditor({ resolveSpriteImage: vi.fn().mockRejectedValue(new Error('missing sheet')) });
    expect(await screen.findByRole('alert')).toHaveTextContent(/missing sheet/);
  });
});
