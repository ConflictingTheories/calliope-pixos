/** @vitest-environment jsdom */

import { describe, it, expect } from 'vitest';
import React, { useState, useCallback, useRef } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

// Harness mimicking the App.jsx tab management logic
function TabsHarness() {
  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [pendingCloseTab, setPendingCloseTab] = useState(null);
  const dirtyPaths = ['maps/dirty.json'];

  const openTab = useCallback((id, label, element, kind = 'document') => {
    setTabs(prev => {
      const idx = prev.findIndex(t => t.id === id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], label, element: element || updated[idx].element, kind };
        return updated;
      }
      return [...prev, { id, label, element, kind }];
    });
    setActiveTabId(id);
  }, []);

  const doCloseTab = useCallback(id => {
    setTabs(prev => {
      const remaining = prev.filter(t => t.id !== id);
      setActiveTabId(curr => {
        if (curr === id) {
          return remaining.length > 0 ? remaining[remaining.length - 1].id : null;
        }
        return curr;
      });
      return remaining;
    });
  }, []);

  const closeTab = useCallback(
    id => {
      if (dirtyPaths.includes(id)) {
        setPendingCloseTab(id);
        return;
      }
      doCloseTab(id);
    },
    [doCloseTab]
  );

  const cycleTab = useCallback(direction => {
    setTabs(currentTabs => {
      if (currentTabs.length <= 1) return currentTabs;
      setActiveTabId(currentActive => {
        const idx = currentTabs.findIndex(t => t.id === currentActive);
        if (idx === -1) return currentTabs[0].id;
        const nextIdx = (idx + direction + currentTabs.length) % currentTabs.length;
        return currentTabs[nextIdx].id;
      });
      return currentTabs;
    });
  }, []);

  return (
    <div>
      <div data-testid="active-tab">{activeTabId || 'none'}</div>
      <div data-testid="tabs-count">{tabs.length}</div>
      {pendingCloseTab && <div data-testid="pending-modal">{pendingCloseTab}</div>}

      <button onClick={() => openTab('maps/battle.json', 'battle.json', <div>Battle</div>)}>
        Open Battle
      </button>
      <button onClick={() => openTab('scripts/hero.pxs', 'hero.pxs', <div>Hero</div>)}>
        Open Hero
      </button>
      <button onClick={() => openTab('maps/dirty.json', 'dirty.json', <div>Dirty</div>)}>
        Open Dirty
      </button>
      <button onClick={() => closeTab(activeTabId)}>Close Active</button>
      <button onClick={() => cycleTab(1)}>Next Tab</button>
      <button onClick={() => cycleTab(-1)}>Prev Tab</button>
      {pendingCloseTab && (
        <button
          onClick={() => {
            const t = pendingCloseTab;
            setPendingCloseTab(null);
            doCloseTab(t);
          }}
        >
          Confirm Close Dirty
        </button>
      )}
    </div>
  );
}

describe('Editor shell tab management', () => {
  it('opens tabs and activates them without duplicates', () => {
    render(<TabsHarness />);
    expect(screen.getByTestId('active-tab').textContent).toBe('none');
    expect(screen.getByTestId('tabs-count').textContent).toBe('0');

    fireEvent.click(screen.getByText('Open Battle'));
    expect(screen.getByTestId('active-tab').textContent).toBe('maps/battle.json');
    expect(screen.getByTestId('tabs-count').textContent).toBe('1');

    fireEvent.click(screen.getByText('Open Hero'));
    expect(screen.getByTestId('active-tab').textContent).toBe('scripts/hero.pxs');
    expect(screen.getByTestId('tabs-count').textContent).toBe('2');

    // Re-opening an existing tab focuses it without adding a duplicate
    fireEvent.click(screen.getByText('Open Battle'));
    expect(screen.getByTestId('active-tab').textContent).toBe('maps/battle.json');
    expect(screen.getByTestId('tabs-count').textContent).toBe('2');
  });

  it('cycles through tabs cleanly', () => {
    render(<TabsHarness />);
    fireEvent.click(screen.getByText('Open Battle'));
    fireEvent.click(screen.getByText('Open Hero'));
    expect(screen.getByTestId('active-tab').textContent).toBe('scripts/hero.pxs');

    fireEvent.click(screen.getByText('Next Tab'));
    expect(screen.getByTestId('active-tab').textContent).toBe('maps/battle.json');

    fireEvent.click(screen.getByText('Prev Tab'));
    expect(screen.getByTestId('active-tab').textContent).toBe('scripts/hero.pxs');
  });

  it('requires confirmation before closing a dirty tab', () => {
    render(<TabsHarness />);
    fireEvent.click(screen.getByText('Open Dirty'));
    expect(screen.getByTestId('active-tab').textContent).toBe('maps/dirty.json');

    fireEvent.click(screen.getByText('Close Active'));
    // Modal is opened
    expect(screen.getByTestId('pending-modal').textContent).toBe('maps/dirty.json');
    expect(screen.getByTestId('tabs-count').textContent).toBe('1');

    // Confirm close
    fireEvent.click(screen.getByText('Confirm Close Dirty'));
    expect(screen.queryByTestId('pending-modal')).toBeNull();
    expect(screen.getByTestId('tabs-count').textContent).toBe('0');
    expect(screen.getByTestId('active-tab').textContent).toBe('none');
  });
});
