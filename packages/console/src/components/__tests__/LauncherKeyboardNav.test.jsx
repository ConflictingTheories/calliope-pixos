/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import LauncherView from '../LauncherView.jsx';

const demos = [
  { id: 'd1', title: 'Alpha Quest', genre: 'RPG', pxzUrl: '/d1.pxz' },
  { id: 'd2', title: 'Beta Tactics', genre: 'Tactics', pxzUrl: '/d2.pxz' },
  { id: 'd3', title: 'Gamma Drift', genre: 'Action', pxzUrl: '/d3.pxz' },
];

describe('Console LauncherView keyboard navigation', () => {
  it('supports Arrow/Home/End navigation across genre tabs and cartridge cards', () => {
    const onSelectGenre = vi.fn();
    render(
      <LauncherView
        accountSession={null}
        activeAvatarName=""
        launcherNotice={null}
        onDismissNotice={() => {}}
        onTriggerAvatarPicker={() => {}}
        onEjectAvatar={() => {}}
        onOpenAccount={() => {}}
        demoCatalog={demos}
        genres={['All', 'RPG', 'Tactics']}
        selectedGenre="All"
        onSelectGenre={onSelectGenre}
        filteredCatalog={demos}
        ownedSpritzIds={new Set()}
        onPlayRemote={() => {}}
        onPlayManifest={() => {}}
        onOpenEmbed={() => {}}
        onPickLocalFile={() => {}}
        onPixoPackDetected={() => {}}
        manifestInput=""
        onManifestInputChange={() => {}}
        embedModalItem={null}
        copiedEmbed={null}
        onCopyEmbed={() => {}}
        onCloseEmbed={() => {}}
        showAccountModal={false}
        onSignInAccount={() => {}}
        onViewLibrary={() => {}}
        onSignOutAccount={() => {}}
        onCloseAccount={() => {}}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Browse Pixoverse/i }));
    const tablist = screen.getByRole('tablist', { name: 'Filter by genre' });
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(onSelectGenre).toHaveBeenCalledWith('RPG');
    fireEvent.keyDown(tablist, { key: 'End' });
    expect(onSelectGenre).toHaveBeenCalledWith('Tactics');

    const playButtons = screen.getAllByRole('button', { name: 'Play' });
    playButtons[0].focus();
    fireEvent.keyDown(playButtons[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(playButtons[1]);

    fireEvent.keyDown(playButtons[1], { key: 'End' });
    expect(document.activeElement).toBe(playButtons[2]);

    fireEvent.keyDown(playButtons[2], { key: 'Home' });
    expect(document.activeElement).toBe(playButtons[0]);
  });
});
