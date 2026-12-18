/** @vitest-environment jsdom */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import GameDatabaseEditor from '../GameDatabaseEditor.jsx';

describe('GameDatabaseEditor polish (thumbnails, broken-ref badges, Quick Fix)', () => {
  it('renders inline thumbnails, flags broken refs in sidebar, filters them, and applies 1-click Quick Fix', () => {
    const rows = [
      {
        id: 'hero_outfit',
        name: 'Hero Cloak',
        src: 'textures/outfits/hero.png',
      },
      {
        id: 'broken_outfit',
        name: 'Broken Cloak',
        src: 'textures/outfits/missing.png',
      },
    ];
    const packageFiles = ['textures/outfits/hero.png'];
    const assets = [{ path: 'textures/outfits/hero.png', uri: 'data:image/png;base64,AAA=' }];

    render(
      <GameDatabaseEditor
        filePath="data/outfits.json"
        content={JSON.stringify(rows)}
        packageFiles={packageFiles}
        assets={assets}
      />
    );

    // Inline 28x28 field preview for valid texture
    expect(screen.getByAltText('src preview')).toBeVisible();

    // Sidebar filter chip shows count of entries with broken refs
    const brokenChip = screen.getByRole('button', { name: 'Broken refs (1)' });
    expect(brokenChip).toBeVisible();
    fireEvent.click(brokenChip);

    expect(screen.queryByRole('button', { name: /Hero Cloak/i })).not.toBeInTheDocument();
    const brokenRow = screen.getByRole('button', { name: /Broken Cloak/i });
    expect(brokenRow).toBeVisible();

    // Select broken row and apply 1-click Quick Fix
    fireEvent.click(brokenRow);
    const quickFixBtn = screen.getByRole('button', { name: 'Quick Fix' });
    fireEvent.click(quickFixBtn);

    // Broken refs chip disappears once fixed
    expect(screen.queryByRole('button', { name: /Broken refs/i })).not.toBeInTheDocument();
  });
});
