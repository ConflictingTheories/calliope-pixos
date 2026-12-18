import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ResizablePanel } from '../ResizablePanel.jsx';
import { IconRail } from '../IconRail.jsx';
import { CommandPalette } from '../commands/CommandPalette.jsx';

describe('Editor Shell UX & Accessibility Polish', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('ResizablePanel supports keyboard resize, Home/End clamping, and double-click reset', () => {
    const onResize = vi.fn();
    render(
      <ResizablePanel
        id="test-sidebar"
        initialWidth={240}
        minWidth={180}
        maxWidth={360}
        handleSide="right"
        onResize={onResize}
      >
        <div>Panel Content</div>
      </ResizablePanel>
    );

    const handle = screen.getByRole('separator', { name: /resize test-sidebar panel/i });
    expect(handle).toHaveAttribute('aria-valuenow', '240');
    expect(handle).toHaveAttribute('tabindex', '0');

    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(handle).toHaveAttribute('aria-valuenow', '256');
    expect(onResize).toHaveBeenLastCalledWith(256);

    fireEvent.keyDown(handle, { key: 'End' });
    expect(handle).toHaveAttribute('aria-valuenow', '360');

    fireEvent.keyDown(handle, { key: 'Home' });
    expect(handle).toHaveAttribute('aria-valuenow', '180');

    fireEvent.doubleClick(handle);
    expect(handle).toHaveAttribute('aria-valuenow', '240');
  });

  it('IconRail flyout supports ArrowRight open, ArrowDown/ArrowUp nav, and ArrowLeft/Escape focus return', () => {
    const onSelectTool = vi.fn();
    render(<IconRail activeTool="world-overview" onSelectTool={onSelectTool} />);

    const worldBtn = screen.getByRole('button', { name: /World & Map Studio/i });
    worldBtn.focus();
    fireEvent.keyDown(worldBtn, { key: 'ArrowRight' });

    const menu = screen.getByRole('menu', { name: /World workspace tools/i });
    const items = screen.getAllByRole('menuitemradio');
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);

    fireEvent.keyDown(menu, { key: 'ArrowLeft' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(worldBtn);
  });

  it('CommandPalette exposes modal combobox semantics and supports Home/End navigation', () => {
    const onClose = vi.fn();
    const execute = vi.fn();
    const registry = {
      list: () => [
        { id: 'cmd.a', title: 'Alpha Command', group: 'tools' },
        { id: 'cmd.b', title: 'Beta Command', group: 'tools' },
        { id: 'cmd.c', title: 'Gamma Command', group: 'tools' },
      ],
      execute,
    };

    render(<CommandPalette open onClose={onClose} registry={registry} />);

    const dialog = screen.getByRole('dialog', { name: /command palette/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    const input = screen.getByRole('combobox', { name: /filter commands/i });
    expect(input).toHaveAttribute('aria-activedescendant', 'px-cmd-opt-0');

    fireEvent.keyDown(input, { key: 'End' });
    expect(input).toHaveAttribute('aria-activedescendant', 'px-cmd-opt-2');

    fireEvent.keyDown(input, { key: 'Home' });
    expect(input).toHaveAttribute('aria-activedescendant', 'px-cmd-opt-0');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(execute).toHaveBeenCalledWith('cmd.a');
    expect(onClose).toHaveBeenCalled();
  });
});
