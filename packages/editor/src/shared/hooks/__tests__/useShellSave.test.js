import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, act } from '@testing-library/react';
import { useShellSave } from '../useShellSave.js';

function Harness({ tabId, onSave, dirty, dirtyPath, enabled }) {
  useShellSave(tabId, onSave, { dirty, dirtyPath, enabled });
  return null;
}

describe('useShellSave (ED-11)', () => {
  it('invokes onSave when px:shell-save targets the matching tabId or broadcasts', () => {
    const onSave = vi.fn();
    render(React.createElement(Harness, { tabId: 'map:town.json', onSave }));

    // Non-matching tabId should be ignored
    act(() => {
      document.dispatchEvent(
        new CustomEvent('px:shell-save', { detail: { tabId: 'map:other.json' } })
      );
    });
    expect(onSave).not.toHaveBeenCalled();

    // Matching tabId triggers save
    act(() => {
      document.dispatchEvent(
        new CustomEvent('px:shell-save', { detail: { tabId: 'map:town.json' } })
      );
    });
    expect(onSave).toHaveBeenCalledTimes(1);

    // Broadcast (no tabId) triggers save
    act(() => {
      document.dispatchEvent(new CustomEvent('px:shell-save', { detail: {} }));
    });
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it('dispatches px:tool-dirty when dirty state changes', () => {
    const events = [];
    const listener = e => events.push(e.detail);
    document.addEventListener('px:tool-dirty', listener);

    const { rerender, unmount } = render(
      React.createElement(Harness, {
        tabId: 'cutscene:intro.pxc',
        onSave: () => {},
        dirty: false,
      })
    );
    rerender(
      React.createElement(Harness, {
        tabId: 'cutscene:intro.pxc',
        onSave: () => {},
        dirty: true,
      })
    );

    expect(events).toEqual([
      { path: 'cutscene:intro.pxc', dirty: false },
      { path: 'cutscene:intro.pxc', dirty: true },
    ]);

    unmount();
    document.removeEventListener('px:tool-dirty', listener);
  });

  it('does not listen when enabled is false', () => {
    const onSave = vi.fn();
    render(React.createElement(Harness, { tabId: 'shader:water', onSave, enabled: false }));
    act(() => {
      document.dispatchEvent(
        new CustomEvent('px:shell-save', { detail: { tabId: 'shader:water' } })
      );
    });
    expect(onSave).not.toHaveBeenCalled();
  });
});
