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

describe('IconRail 7 workspaces & sub-tool flyouts', () => {
  it('always renders all 7 workspaces without hiding any tools regardless of active workspace', () => {
    render(<IconRail activeTool="cutscene-tool" onSelectTool={vi.fn()} />);

    const workspaceButtons = document.querySelectorAll('.icon-rail__button');
    expect(workspaceButtons.length).toBe(9); // All 7 workspaces + Creator/Pro toggle + Settings (no Assets prop passed)

    expect(screen.getByRole('button', { name: /World & Map Studio/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tileset Studio/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Character & Sprite Studio/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Story & Cutscene Director/ })).toHaveClass(
      'is-active'
    );
    expect(screen.getByRole('button', { name: /Systems & Database/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /UI & HUD Studio/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Code, Shaders & Tools/ })).toBeInTheDocument();
  });

  it('switches workspace via onSelectWorkspace when clicking an inactive workspace, and opens sub-tool flyout when clicking the active workspace or pressing ArrowRight', () => {
    const onSelectTool = vi.fn();
    const onSelectWorkspace = vi.fn();
    render(
      <IconRail
        activeTool="map-editor"
        onSelectTool={onSelectTool}
        onSelectWorkspace={onSelectWorkspace}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Tileset Studio/ }));
    expect(onSelectWorkspace).toHaveBeenCalledWith('tilesets');

    // Clicking the already-active workspace pins open its flyout with all sub-tools
    const worldBtn = screen.getByRole('button', { name: /World & Map Studio/ });
    fireEvent.click(worldBtn);
    const menu = screen.getByRole('menu', { name: 'World workspace tools' });
    expect(menu).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitemradio', { name: /3D Blocks|World Graph/i }));
    expect(onSelectTool).toHaveBeenCalledWith('world-overview');

    // Keyboard ArrowRight opens Code flyout exposing Scripts, Shaders, Multiplayer & History
    const codeBtn = screen.getByRole('button', { name: /Code, Shaders & Tools/ });
    fireEvent.keyDown(codeBtn, { key: 'ArrowRight' });
    const codeMenu = screen.getByRole('menu', { name: 'Code workspace tools' });
    expect(codeMenu).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitemradio', { name: /History/i }));
    expect(onSelectTool).toHaveBeenCalledWith('update-tracker');
  });
});
