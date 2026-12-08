/** @vitest-environment jsdom */

import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ProjectOverview from '../ProjectOverview.jsx';

describe('ProjectOverview component', () => {
  const mockManifest = {
    title: 'Tactical RPG Project',
    version: '1.2.0',
    description: 'Grid-based tactical arena with character classes and portals.',
    initialZones: ['battle'],
    maps: ['battle', 'hub'],
    modes: ['battle', 'explore'],
  };

  const mockBattleMap = {
    name: 'Battle Arena',
    bounds: [0, 0, 10, 10],
    mode: 'battle',
    tileset: 'dungeon',
    sprites: [
      { id: 'warrior1', type: 'characters/warrior', pos: [2, 8, 0] },
      { id: 'mage1', type: 'characters/mage', pos: [4, 8, 0] },
    ],
    portals: [
      { id: 'portal_to_hub', x: 0, y: 5, targetMap: 'hub', targetPortal: 'hub_entrance' },
      { id: 'broken_portal', x: 9, y: 5, targetMap: 'missing_map', targetPortal: 'nope' },
    ],
  };

  const mockHubMap = {
    name: 'Town Hub',
    bounds: [0, 0, 16, 12],
    mode: 'explore',
    tileset: 'village',
    sprites: [{ id: 'elder', type: 'characters/npc', pos: [5, 5, 0] }],
    portals: [
      { id: 'hub_entrance', x: 8, y: 0, targetMap: 'battle', targetPortal: 'portal_to_hub' },
    ],
  };

  const createMockZip = () => {
    const files = {
      'manifest.json': JSON.stringify(mockManifest),
      'maps/battle/map.json': JSON.stringify(mockBattleMap),
      'maps/hub/map.json': JSON.stringify(mockHubMap),
      'scripts/battle.pxs': '-- battle logic',
    };

    const rootChildren = Object.entries(files).map(([path, content]) => ({
      name: path.split('/').pop(),
      fullName: path,
      directory: false,
      getText: async () => content,
      async: async () => content,
    }));

    return {
      root: {
        children: rootChildren,
      },
    };
  };

  it('renders project metadata and summary cards', async () => {
    const zip = createMockZip();
    render(<ProjectOverview zip={zip} />);

    await waitFor(() => {
      expect(screen.getByText('Tactical RPG Project')).toBeTruthy();
      expect(screen.getByText('v1.2.0')).toBeTruthy();
    });

    expect(screen.getByText(/Grid-based tactical arena/i)).toBeTruthy();
    expect(screen.getAllByText('Battle Arena').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Town Hub').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('img', { name: /World topology graph/i })).toBeTruthy();
  });

  it('identifies initial start zone and displays portal linkages', async () => {
    const zip = createMockZip();
    render(<ProjectOverview zip={zip} />);

    await waitFor(() => {
      expect(screen.getByText(/START ZONE/i)).toBeTruthy();
    });

    // Check portal connection: portal_to_hub appears as source on battle and target on hub
    expect(screen.getAllByText(/portal_to_hub/i).length).toBe(2);
    expect(screen.getByText(/broken_portal/i)).toBeTruthy();
  });

  it('invokes callbacks on button clicks and topology node clicks', async () => {
    const zip = createMockZip();
    const onOpenMap = vi.fn();
    const onOpenSettings = vi.fn();
    const onTestScene = vi.fn();
    const onExport = vi.fn();

    render(
      <ProjectOverview
        zip={zip}
        onOpenMap={onOpenMap}
        onOpenSettings={onOpenSettings}
        onTestScene={onTestScene}
        onExport={onExport}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Tactical RPG Project')).toBeTruthy();
    });

    const playBtn = screen.getByRole('button', { name: /Play Scene/i });
    fireEvent.click(playBtn);
    expect(onTestScene).toHaveBeenCalledWith('battle');

    const settingsBtn = screen.getByRole('button', { name: /Settings/i });
    fireEvent.click(settingsBtn);
    expect(onOpenSettings).toHaveBeenCalled();

    const exportBtn = screen.getByRole('button', { name: /Export/i });
    fireEvent.click(exportBtn);
    expect(onExport).toHaveBeenCalled();

    const topoSvg = screen.getByRole('img', { name: /World topology graph/i });
    const hubText = Array.from(topoSvg.querySelectorAll('text')).find(
      el => el.textContent === 'Town Hub'
    );
    expect(hubText).toBeTruthy();
    fireEvent.click(hubText.closest('g'));
    expect(onOpenMap).toHaveBeenCalled();
  });
});
