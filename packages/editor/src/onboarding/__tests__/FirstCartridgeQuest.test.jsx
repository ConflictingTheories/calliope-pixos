import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FirstCartridgeQuest from '../FirstCartridgeQuest.jsx';

describe('FirstCartridgeQuest', () => {
  it('renders an interactive action button for the next uncompleted step', () => {
    const onAction = vi.fn();
    render(
      <FirstCartridgeQuest
        quest={{ openedMap: false, changed: false, tested: false, exported: false, dismissed: false }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );

    const actionButton = screen.getByRole('button', { name: 'Open zone' });
    fireEvent.click(actionButton);
    expect(onAction).toHaveBeenCalledWith('openedMap');
  });

  it('advances the action button to Test Zone once the map is edited', () => {
    const onAction = vi.fn();
    render(
      <FirstCartridgeQuest
        quest={{ openedMap: true, changed: true, tested: false, exported: false, dismissed: false }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );

    const actionButton = screen.getByRole('button', { name: 'Test Zone' });
    fireEvent.click(actionButton);
    expect(onAction).toHaveBeenCalledWith('tested');
  });

  it('advances the action button to Export .pxz after testing', () => {
    const onAction = vi.fn();
    render(
      <FirstCartridgeQuest
        quest={{ openedMap: true, changed: true, tested: true, exported: false, dismissed: false }}
        onDismiss={vi.fn()}
        onReset={vi.fn()}
        onAction={onAction}
      />
    );

    const actionButton = screen.getByRole('button', { name: 'Export .pxz' });
    fireEvent.click(actionButton);
    expect(onAction).toHaveBeenCalledWith('exported');
  });
});
