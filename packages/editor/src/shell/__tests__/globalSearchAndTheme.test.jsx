/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import GlobalSearchModal from '../GlobalSearchModal.jsx';
import IconRail from '../IconRail.jsx';

describe('GlobalSearchModal', () => {
  it('indexes package text files and jumps to matching lines', async () => {
    const fakeZip = {
      root: {
        children: [
          {
            name: 'scripts',
            directory: true,
            children: [
              {
                name: 'elder.pxs',
                fullName: 'scripts/elder.pxs',
                directory: false,
                content:
                  'function onInteract()\n  pixos.sprite_dialogue("elder", "Seek the crystal!")\nend',
              },
            ],
          },
          {
            name: 'manifest.json',
            fullName: 'manifest.json',
            directory: false,
            content: '{"title": "Crystal Quest"}',
          },
        ],
      },
    };
    const onSelectPath = vi.fn();
    const onClose = vi.fn();

    render(
      <GlobalSearchModal
        open
        onClose={onClose}
        zip={fakeZip}
        readText={async entry => entry.content}
        onSelectPath={onSelectPath}
      />
    );

    const input = await screen.findByLabelText('Search project content');
    await waitFor(() => {
      expect(screen.getByText('scripts/elder.pxs')).toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: 'crystal' } });

    await waitFor(() => {
      expect(screen.getByText(':2')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('option', { selected: true }));
    expect(onSelectPath).toHaveBeenCalledWith('scripts/elder.pxs', 2);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('IconRail workflow groups', () => {
  it('renders visible workflow group headers', () => {
    render(<IconRail activeTool="map-editor" onSelectTool={vi.fn()} />);

    expect(screen.getByText('Navigate')).toBeInTheDocument();
    expect(screen.getByText('Build')).toBeInTheDocument();
    expect(screen.getByText('Compose')).toBeInTheDocument();
    expect(screen.getByText('Inspect')).toBeInTheDocument();
    expect(screen.getByText('Assist')).toBeInTheDocument();
  });

  it('filters rail tools when a Studio Perspective is active and toggles All/Focus', () => {
    render(<IconRail activeTool="cutscene-tool" perspective="story" onSelectTool={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Cutscene & Dialogue Editor' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'State & World Database (Flags, Objects, Inventory, Saves)',
      })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Shader Editor' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show all tools' }));
    expect(screen.getByRole('button', { name: 'Shader Editor' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Focus perspective tools' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Focus perspective tools' }));
    expect(screen.queryByRole('button', { name: 'Shader Editor' })).not.toBeInTheDocument();
  });
});
