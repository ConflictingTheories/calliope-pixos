import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FirstCartridgeQuest from '../FirstCartridgeQuest.jsx';

describe('FirstCartridgeQuest', () => {
  it('renders an interactive action button for the next uncompleted step', () => {
    const onAction = vi.fn();
    render(
      <FirstCartridgeQuest
        quest={{
          openedMap: false,
          changed: false,
          tested: false,
          addedNpc: false,
          linkedPortal: false,
          exported: false,
          dismissed: false,
        }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );

    const actionButton = screen.getByRole('button', { name: 'Open zone' });
    fireEvent.click(actionButton);
    expect(onAction).toHaveBeenCalledWith('openedMap');
  });

  it('advances through Test Zone, New NPC, New Portal, and Export .pxz actions', () => {
    const onAction = vi.fn();
    const { rerender } = render(
      <FirstCartridgeQuest
        quest={{
          openedMap: true,
          changed: true,
          tested: false,
          addedNpc: false,
          linkedPortal: false,
          exported: false,
          dismissed: false,
        }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Test Zone' }));
    expect(onAction).toHaveBeenLastCalledWith('tested');

    rerender(
      <FirstCartridgeQuest
        quest={{
          openedMap: true,
          changed: true,
          tested: true,
          addedNpc: false,
          linkedPortal: false,
          exported: false,
          dismissed: false,
        }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'New NPC' }));
    expect(onAction).toHaveBeenLastCalledWith('addedNpc');

    rerender(
      <FirstCartridgeQuest
        quest={{
          openedMap: true,
          changed: true,
          tested: true,
          addedNpc: true,
          linkedPortal: false,
          exported: false,
          dismissed: false,
        }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'New Portal' }));
    expect(onAction).toHaveBeenLastCalledWith('linkedPortal');

    rerender(
      <FirstCartridgeQuest
        quest={{
          openedMap: true,
          changed: true,
          tested: true,
          addedNpc: true,
          linkedPortal: true,
          exported: false,
          dismissed: false,
        }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Export .pxz' }));
    expect(onAction).toHaveBeenLastCalledWith('exported');
  });

  it('celebrates time-to-first-export under the 30-minute promise once shipped', () => {
    render(
      <FirstCartridgeQuest
        quest={{
          openedMap: true,
          changed: true,
          tested: true,
          addedNpc: true,
          linkedPortal: true,
          exported: true,
          startedAt: 1_700_000_000_000,
          completedAt: 1_700_000_372_000,
          dismissed: false,
        }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={vi.fn()}
      />
    );

    expect(
      screen.getByText(/Shipped in 6m 12s — under the 30-minute promise\./i)
    ).toBeInTheDocument();
  });
});
