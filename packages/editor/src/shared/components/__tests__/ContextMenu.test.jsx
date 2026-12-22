/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContextMenu, useContextMenu } from '../ContextMenu.jsx';

function Harness({ onAction }) {
  const { menu, openContextMenu, closeContextMenu } = useContextMenu();
  return (
    <div>
      <div
        data-testid="target"
        onContextMenu={e => openContextMenu(e, { id: 'hero', coords: '(4, 7)' })}
      >
        Right-click me
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          header={{ title: menu.data.id, subtitle: 'sprite', badge: 'NPC' }}
          info={[{ label: 'Coords', value: menu.data.coords }]}
          items={[
            { id: 'dup', label: 'Duplicate', shortcut: 'Ctrl+D', onClick: () => onAction('dup') },
            { type: 'separator' },
            {
              id: 'disabled',
              label: 'Locked Action',
              disabled: true,
              onClick: () => onAction('no'),
            },
            {
              id: 'del',
              label: 'Delete',
              shortcut: 'Del',
              danger: true,
              onClick: () => onAction('del'),
            },
          ]}
          onClose={closeContextMenu}
        />
      )}
    </div>
  );
}

describe('ContextMenu', () => {
  it('opens on right-click, displays header, info, and shortcuts, and runs item action', () => {
    const onAction = vi.fn();
    render(<Harness onAction={onAction} />);

    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.contextMenu(screen.getByTestId('target'), { clientX: 100, clientY: 120 });

    const menu = screen.getByRole('menu');
    expect(menu).toBeTruthy();
    expect(screen.getByText('hero')).toBeTruthy();
    expect(screen.getByText('NPC')).toBeTruthy();
    expect(screen.getByText('(4, 7)')).toBeTruthy();
    expect(screen.getByText('Ctrl+D')).toBeTruthy();

    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    expect(onAction).toHaveBeenCalledWith('dup');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on Escape and outside pointerdown, and supports keyboard navigation', () => {
    const onAction = vi.fn();
    render(<Harness onAction={onAction} />);

    fireEvent.contextMenu(screen.getByTestId('target'), { clientX: 80, clientY: 80 });
    expect(screen.getByRole('menu')).toBeTruthy();

    // ArrowDown focuses first enabled item, next ArrowDown skips disabled item
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toContain('Duplicate');
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toContain('Delete');

    // Escape closes menu
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();

    // Reopen and close via outside pointerdown
    fireEvent.contextMenu(screen.getByTestId('target'), { clientX: 80, clientY: 80 });
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
