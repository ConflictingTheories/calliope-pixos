import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import HistoryPopover from '../HistoryPopover.jsx';

describe('HistoryPopover (ED-03)', () => {
  it('opens a dialog displaying all three scopes and triggers per-scope undo/redo', () => {
    const onUndoScope = vi.fn();
    const onRedoScope = vi.fn();

    const historyStacks = {
      nextUndo: { source: 'tool', label: 'Paint grass', scopeLabel: 'Map Editor' },
      nextRedo: { source: 'intent', label: 'New NPC: Elder', scopeLabel: 'Creator Intents' },
      tool: {
        scopeLabel: 'Map Editor',
        undo: [{ id: 'm1', label: 'Paint grass' }],
        redo: [],
      },
      bus: {
        scopeLabel: 'Global Commands',
        undo: [{ id: 'b1', label: 'Rename project' }],
        redo: [],
      },
      intent: {
        scopeLabel: 'Creator Intents',
        undo: [],
        redo: [{ id: 'i1', label: 'New NPC: Elder', fileCount: 2 }],
      },
    };

    render(
      <HistoryPopover
        historyStacks={historyStacks}
        onUndoScope={onUndoScope}
        onRedoScope={onRedoScope}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Undo and Redo History' });
    expect(trigger.textContent).toContain('History (2)');

    fireEvent.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Unified Undo and Redo History' })).toBeTruthy();
    expect(screen.getAllByText('Paint grass').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Rename project')).toBeTruthy();
    expect(screen.getAllByText('New NPC: Elder').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: 'Undo Global Commands' }));
    expect(onUndoScope).toHaveBeenCalledWith('bus');

    fireEvent.click(screen.getByRole('button', { name: 'Redo Creator Intents' }));
    expect(onRedoScope).toHaveBeenCalledWith('intent');
  });
});
