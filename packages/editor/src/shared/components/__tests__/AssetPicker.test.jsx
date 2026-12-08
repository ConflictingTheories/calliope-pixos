/** @vitest-environment jsdom */

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AssetPicker from '../AssetPicker.jsx';

describe('AssetPicker', () => {
  it('supports quick-pick selection, Open, and Create New actions', () => {
    const onChange = vi.fn();
    const onOpenAsset = vi.fn();
    const onCreateAsset = vi.fn();

    render(
      <AssetPicker
        label="Script"
        value="scripts/intro.pxs"
        options={['scripts/intro.pxs', 'scripts/boss.pxs']}
        onChange={onChange}
        onOpenAsset={onOpenAsset}
        onCreateAsset={onCreateAsset}
      />
    );

    const select = screen.getByRole('combobox', { name: 'Script quick pick' });
    fireEvent.change(select, { target: { value: 'scripts/boss.pxs' } });
    expect(onChange).toHaveBeenCalledWith('scripts/boss.pxs');

    fireEvent.click(screen.getByRole('button', { name: 'Open scripts/intro.pxs' }));
    expect(onOpenAsset).toHaveBeenCalledWith('scripts/intro.pxs');
  });

  it('shows Create new button and invokes onCreateAsset', () => {
    const onCreateAsset = vi.fn();

    render(
      <AssetPicker
        label="Script"
        value="scripts/missing.pxs"
        options={['scripts/intro.pxs']}
        onChange={vi.fn()}
        onOpenAsset={vi.fn()}
        onCreateAsset={onCreateAsset}
      />
    );

    const createBtn = screen.getByRole('button', { name: 'Create new Script' });
    fireEvent.click(createBtn);
    expect(onCreateAsset).toHaveBeenCalledWith('scripts/missing.pxs', expect.any(Function));
  });
});
