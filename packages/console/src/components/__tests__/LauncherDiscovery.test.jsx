/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import LauncherView from '../LauncherView.jsx';

const communityItems = [
  {
    id: 'comm-1',
    title: 'Starlight Bazaar',
    genre: 'RPG',
    origin: 'community',
    medium: 'game',
    author: 'IndieDev',
    playCount: 142,
    ratingAvg: 4.8,
    pocketReady: true,
    pxzUrl: '/api/catalog/comm-1/stream',
  },
  {
    id: 'comm-2',
    title: 'Neon Noir Files',
    genre: 'Visual Novel',
    origin: 'community',
    medium: 'visual-novel',
    author: 'StudioK',
    playCount: 64,
    pxzUrl: '/api/catalog/comm-2/stream',
  },
];

const officialItems = [
  {
    id: 'off-1',
    title: 'Ashen Cathedral',
    genre: 'Souls',
    origin: 'official_demo',
    medium: 'game',
    author: 'PixoSpritz',
    pxzUrl: '../demos/ashen-cathedral-souls/ashen-cathedral-souls.pxz',
  },
];

function baseProps(overrides = {}) {
  return {
    hubAvailable: true,
    accountSession: { user: { username: 'creator1', purchasedItemIds: ['comm-1'] }, token: null },
    activeAvatarName: '',
    launcherNotice: null,
    onDismissNotice: () => {},
    onTriggerAvatarPicker: () => {},
    onEjectAvatar: () => {},
    onOpenAccount: () => {},
    demoCatalog: [...officialItems, ...communityItems],
    officialDemos: officialItems,
    communityCatalog: communityItems,
    communityTotal: 48,
    communityHasMore: true,
    communityLoading: false,
    catalogTab: 'community',
    onSelectCatalogTab: vi.fn(),
    searchQuery: '',
    onSearchQueryChange: vi.fn(),
    selectedMedium: 'all',
    onSelectMedium: vi.fn(),
    selectedSort: 'featured',
    onSelectSort: vi.fn(),
    pocketOnly: false,
    onTogglePocketOnly: vi.fn(),
    onLoadMoreCommunity: vi.fn(),
    genres: ['All', 'RPG', 'Visual Novel'],
    selectedGenre: 'All',
    onSelectGenre: vi.fn(),
    filteredCatalog: communityItems,
    ownedSpritzIds: new Set(['comm-1']),
    onPlayRemote: vi.fn(),
    onPlayManifest: vi.fn(),
    onOpenEmbed: vi.fn(),
    onPickLocalFile: vi.fn(),
    onPixoPackDetected: vi.fn(),
    manifestInput: '',
    onManifestInputChange: vi.fn(),
    embedModalItem: null,
    copiedEmbed: null,
    onCopyEmbed: vi.fn(),
    onCloseEmbed: vi.fn(),
    showAccountModal: false,
    onSignInAccount: vi.fn(),
    onViewLibrary: vi.fn(),
    onSignOutAccount: vi.fn(),
    onCloseAccount: vi.fn(),
    ...overrides,
  };
}

describe('Console LauncherView Pixoverse discovery & separation', () => {
  it('separates Community Gallery, Official Showcases, and My Library with search, filters, and pagination', () => {
    const props = baseProps();
    render(<LauncherView {...props} />);

    // Open Pixoverse browser (total = 48 community + 1 official = 49)
    fireEvent.click(screen.getByRole('button', { name: /Browse Pixoverse \(49\)/i }));

    // Verify source tabs exist and trigger callbacks
    const officialTab = screen.getByRole('tab', { name: /Official Showcases \(1\)/i });
    const libraryTab = screen.getByRole('tab', { name: /My Library/i });
    expect(screen.getByRole('tab', { name: /Community \(48\)/i })).toBeTruthy();

    fireEvent.click(officialTab);
    expect(props.onSelectCatalogTab).toHaveBeenCalledWith('official');
    fireEvent.click(libraryTab);
    expect(props.onSelectCatalogTab).toHaveBeenCalledWith('library');

    // Verify search, medium, sort, and Pocket (RG353V) controls
    fireEvent.change(screen.getByRole('searchbox', { name: /Search cartridges/i }), {
      target: { value: 'starlight' },
    });
    expect(props.onSearchQueryChange).toHaveBeenCalledWith('starlight');

    fireEvent.change(screen.getByRole('combobox', { name: /Filter by medium/i }), {
      target: { value: 'visual-novel' },
    });
    expect(props.onSelectMedium).toHaveBeenCalledWith('visual-novel');

    fireEvent.change(screen.getByRole('combobox', { name: /Sort cartridges/i }), {
      target: { value: 'popular' },
    });
    expect(props.onSelectSort).toHaveBeenCalledWith('popular');

    fireEvent.click(screen.getByRole('button', { name: /Pocket \(RG353V\)/i }));
    expect(props.onTogglePocketOnly).toHaveBeenCalledTimes(1);

    // Verify creator byline + play count + rating + pagination
    expect(screen.getByText(/by IndieDev · 142 plays · ★ 4\.8/i)).toBeTruthy();
    expect(screen.getByText(/Showing 2 of 48 community cartridges/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Load More/i }));
    expect(props.onLoadMoreCommunity).toHaveBeenCalledTimes(1);
  });

  it('renders Official badge on Official Showcases tab without community pagination bar', () => {
    const props = baseProps({
      catalogTab: 'official',
      filteredCatalog: officialItems,
    });
    render(<LauncherView {...props} />);

    fireEvent.click(screen.getByRole('button', { name: /Browse Pixoverse/i }));
    expect(screen.getByText('Official Reference Showcases')).toBeTruthy();
    expect(screen.getByText('Official')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Load More/i })).toBeNull();
  });

  it('shows Genre Prototypes & Starter Sandboxes tab when prototypes are split from flagships', () => {
    const prototypes = [
      {
        id: 'neon-breach-fps',
        title: 'Neon Breach FPS',
        genre: 'First-Person Shooter',
        origin: 'official_demo',
        showcaseTier: 'prototype',
        featured: false,
      },
    ];
    const props = baseProps({
      flagshipDemos: officialItems,
      prototypeDemos: prototypes,
      catalogTab: 'prototypes',
      filteredCatalog: prototypes,
    });
    render(<LauncherView {...props} />);

    fireEvent.click(screen.getByRole('button', { name: /Browse Pixoverse/i }));
    const protoTab = screen.getByRole('tab', {
      name: /Genre Prototypes & Starter Sandboxes \(1\)/i,
    });
    expect(protoTab).toBeTruthy();
    fireEvent.click(protoTab);
    expect(props.onSelectCatalogTab).toHaveBeenCalledWith('prototypes');
    expect(screen.getByText('Neon Breach FPS')).toBeTruthy();
  });
});
