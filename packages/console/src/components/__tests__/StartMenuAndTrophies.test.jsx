import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import StartMenuOverlay, { resolveThemePreset } from '../StartMenuOverlay.jsx';
import TrophiesDrawer from '../TrophiesDrawer.jsx';

const SAMPLE_MANIFEST = {
  title: 'Verdant Sanctum',
  version: '1.0.0',
  genre: 'Botanical Tactical RPG',
  description: 'Sunlit terraced gardens, a hidden bioluminescent grotto, and grid tactics.',
  maps: ['sunlit_terrace', 'whispering_grotto', 'rosewood_bastion'],
  modes: ['explore', 'tactics'],
  theme: { preset: 'illuminated-parchment' },
  menus: {
    start: {
      title: 'VERDANT SANCTUM',
      items: ['Enter the Sunlit Terrace', 'Grotto Sundial Lore', 'Controls'],
    },
  },
  trophies: [
    {
      id: 'verdant_sundial',
      title: 'Keeper of the Sun-Dial',
      description: 'Uncover the hidden Whispering Grotto beneath the terrace.',
    },
    {
      id: 'verdant_relic',
      title: 'Sunblade Heir',
      description: 'Claim the Sunblade Relic from the Whispering Grotto.',
    },
  ],
};

describe('Console StartMenuOverlay & TrophiesDrawer', () => {
  it('resolves valid theme presets and falls back to cobalt-filigree', () => {
    expect(resolveThemePreset(SAMPLE_MANIFEST)).toBe('illuminated-parchment');
    expect(resolveThemePreset({ theme: { preset: 'unknown-theme' } })).toBe('cobalt-filigree');
  });

  it('renders manifest start menu title, items, trophy pill, and supports keyboard navigation', () => {
    const onStart = vi.fn();
    const onOpenControls = vi.fn();
    const onOpenTrophies = vi.fn();

    const { container } = render(
      <StartMenuOverlay
        manifest={SAMPLE_MANIFEST}
        unlockedCount={1}
        onStart={onStart}
        onOpenControls={onOpenControls}
        onOpenTrophies={onOpenTrophies}
      />
    );

    expect(container.querySelector('.start-menu-theme--illuminated-parchment')).toBeTruthy();
    expect(screen.getByText('VERDANT SANCTUM')).toBeTruthy();
    expect(screen.getByText('🏆 1 / 2 Trophies')).toBeTruthy();

    // Pressing Enter on item 0 starts the game
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onStart).toHaveBeenCalledTimes(1);

    // ArrowDown to item 1 ("Grotto Sundial Lore") opens inline briefing
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByTestId('start-menu-briefing')).toBeTruthy();

    // Click Back and navigate to "Controls"
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: /Controls/i }));
    expect(onOpenControls).toHaveBeenCalledTimes(1);

    // Clicking the Trophy pill opens trophies
    fireEvent.click(screen.getByRole('button', { name: /1 \/ 2 Trophies/i }));
    expect(onOpenTrophies).toHaveBeenCalledTimes(1);
  });

  it('renders TrophiesDrawer with locked and unlocked trophy states', () => {
    const onClose = vi.fn();
    render(
      <TrophiesDrawer
        trophies={SAMPLE_MANIFEST.trophies}
        unlockedIds={['verdant_sundial']}
        gameTitle="Verdant Sanctum"
        onClose={onClose}
      />
    );

    expect(screen.getByText(/Trophies · Verdant Sanctum \(1\/2\)/)).toBeTruthy();
    expect(screen.getByTestId('trophy-verdant_sundial').className).toContain('is-unlocked');
    expect(screen.getByTestId('trophy-verdant_relic').className).not.toContain('is-unlocked');
    expect(screen.getByText('Unlocked')).toBeTruthy();
    expect(screen.getByText('Locked')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
