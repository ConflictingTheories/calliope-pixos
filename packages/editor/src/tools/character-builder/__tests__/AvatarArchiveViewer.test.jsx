/** @vitest-environment jsdom */

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ProjectSettings from '../../../components/ProjectSettings.jsx';
import AvatarArchiveViewer from '../AvatarArchiveViewer.jsx';
import { exportAvatarArchive } from '../exportAvatarBundle.js';

afterEach(() => {
  cleanup();
});

async function createSamplePxaBytes() {
  const avatarDoc = {
    specVersion: '1.0.0',
    id: 'aria-paladin',
    name: 'Aria',
    persona: 'wandering-knight',
    bio: 'A traveler carrying relics across realms.',
    rigProfile: {
      id: 'hd2d_96x128_8dir',
      cellSize: [96, 128],
    },
    portrait: 'assets/portrait.png',
    progression: {
      level: 14,
      exp: 9200,
      titles: ['Dawnbreaker'],
      worldsVisited: ['chronicles/emberfall'],
    },
    appearance: {
      bodyType: 'standard',
      skinTint: '#f2c9a0',
      layers: [
        { slot: 'body', src: 'assets/body.png' },
        { slot: 'hair', src: 'assets/hair.png', tint: '#3b2a1a' },
      ],
    },
    wardrobe: [
      {
        id: 'cloak-ember',
        name: 'Ember Cloak',
        slot: 'cape',
        src: 'assets/cloak.png',
        originUniverse: 'chronicles',
        originWorld: 'emberfall',
        shareable: true,
        tags: ['fantasy'],
      },
    ],
    items: [
      {
        id: 'sunblade',
        name: 'Sunblade',
        category: 'weapon',
        originUniverse: 'chronicles',
        originWorld: 'emberfall',
        shareable: true,
        tags: ['fantasy'],
      },
      {
        id: 'castle-key',
        name: 'Castle Key',
        category: 'key',
        originUniverse: 'chronicles',
        originWorld: 'emberfall',
        shareable: false,
      },
    ],
    skills: [
      {
        id: 'solar-flare',
        name: 'Solar Flare',
        level: 3,
        originUniverse: 'chronicles',
        originWorld: 'emberfall',
        shareable: true,
        tags: ['magic'],
      },
    ],
    traits: { alignment: 'neutral-good' },
    saves: {
      'chronicles/emberfall': {
        updatedAt: '2026-12-08T12:00:00.000Z',
        level: 14,
        exp: 9200,
        stats: { hp: 240, atk: 42 },
        inventory: ['sunblade'],
        flags: { defeated_warden: true },
      },
    },
  };

  const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return exportAvatarArchive(avatarDoc, {
    'assets/portrait.png': fakePng,
    'assets/body.png': fakePng,
    'assets/hair.png': fakePng,
    'assets/cloak.png': fakePng,
  });
}

describe('BYOC Editor Configuration & .pxa Avatar Viewer', () => {
  it('ProjectSettings configures manifest.byoc presets, rules, rig profiles, and level cap', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const onOpenAvatarViewer = vi.fn();
    const manifest = {
      title: 'Chronicles of Aether',
      version: '1.0.0',
      initialZones: ['town'],
      modes: ['explore'],
    };

    render(
      <ProjectSettings
        manifest={manifest}
        onSave={onSave}
        onClose={onClose}
        onOpenAvatarViewer={onOpenAvatarViewer}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /BYOC & Avatars/i }));
    fireEvent.click(screen.getByLabelText(/Enable Bring Your Own Character/i));
    fireEvent.click(screen.getByRole('button', { name: /Shared Universe/i }));
    fireEvent.change(screen.getByLabelText(/BYOC Level Cap/i), { target: { value: '25' } });
    fireEvent.click(screen.getByLabelText(/hd2d_96x128_8dir/i));

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.byoc).toMatchObject({
      enabled: true,
      policy: 'universe',
      allowCrossWorldWardrobe: true,
      allowCrossWorldItems: true,
      allowCrossWorldSkills: true,
      allowCrossWorldStats: true,
      resetToLevel1: false,
      levelCap: 25,
      allowedRigProfiles: ['hd2d_96x128_8dir'],
    });
  });

  it('ProjectSettings BYOC tab launches the .pxa Avatar Viewer callback', () => {
    const onClose = vi.fn();
    const onOpenAvatarViewer = vi.fn();
    render(
      <ProjectSettings
        manifest={{
          title: 'Demo',
          version: '1.0.0',
          initialZones: ['hub'],
          modes: ['explore'],
        }}
        onSave={vi.fn()}
        onClose={onClose}
        onOpenAvatarViewer={onOpenAvatarViewer}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /BYOC & Avatars/i }));
    fireEvent.click(screen.getByRole('button', { name: /Inspect \.pxa Avatar/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenAvatarViewer).toHaveBeenCalledTimes(1);
  });

  it('AvatarArchiveViewer inspects a .pxa bundle and simulates base-only vs unrestricted BYOC', async () => {
    const pxaBytes = await createSamplePxaBytes();

    render(
      <AvatarArchiveViewer initialBytes={pxaBytes} initialFileName="aria.pxa" onClose={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('Aria')).toBeTruthy();
      expect(screen.getByText('Spec Valid')).toBeTruthy();
    });

    // Wardrobe tab
    fireEvent.click(screen.getByRole('button', { name: /^Wardrobe$/i }));
    expect(screen.getByText('Ember Cloak')).toBeTruthy();

    // Items & Skills tab
    fireEvent.click(screen.getByRole('button', { name: /Items & Skills/i }));
    expect(screen.getByText('Sunblade')).toBeTruthy();
    expect(screen.getByText('Solar Flare')).toBeTruthy();

    // Worlds & Saves tab
    fireEvent.click(screen.getByRole('button', { name: /Worlds & Saves/i }));
    expect(screen.getByText('chronicles/emberfall')).toBeTruthy();

    // BYOC Simulator tab: default is base-only (level 1, items & skills held back)
    fireEvent.click(screen.getByRole('button', { name: /BYOC Simulator/i }));
    expect(screen.getByText(/Projected Level: 1\b/)).toBeTruthy();
    expect(screen.getByText(/Mode: visual-only/)).toBeTruthy();

    // Switch simulator to Unrestricted Sandbox -> level 14, full mode
    fireEvent.click(screen.getByRole('button', { name: /Unrestricted Sandbox/i }));
    expect(screen.getByText(/Projected Level: 14\b/)).toBeTruthy();
    expect(screen.getByText(/Mode: full/)).toBeTruthy();
  });

  it('loads the bundled demo packages/demos/avatars/lyra-dawnstrider.pxa cleanly', async () => {
    const demoPath = path.resolve(process.cwd(), 'packages/demos/avatars/lyra-dawnstrider.pxa');
    const demoBytes = new Uint8Array(fs.readFileSync(demoPath));

    render(
      <AvatarArchiveViewer
        initialBytes={demoBytes}
        initialFileName="lyra-dawnstrider.pxa"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Lyra Dawnstrider')).toBeTruthy();
      expect(screen.getByText('Spec Valid')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Wardrobe$/i }));
    expect(screen.getByText('Ember-Woven Cloak')).toBeTruthy();
    expect(screen.getByText('Aviator Brass Goggles')).toBeTruthy();
  });
});
