// @vitest-environment jsdom
import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useUndoHistory } from '../useUndoHistory.js';

describe('useUndoHistory', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('preserves pre-edit snapshot during debounced commits and supports immediate undo/redo', () => {
    const wrapper = ({ children }) => <StrictMode>{children}</StrictMode>;
    const { result } = renderHook(() => useUndoHistory({ name: 'Init' }, { debounceMs: 300 }), {
      wrapper,
    });

    expect(result.current.current).toEqual({ name: 'Init' });
    expect(result.current.canUndo).toBe(false);

    // Rapid typing with debounced: true
    act(() => {
      result.current.commit({ name: 'A' }, { debounced: true });
      result.current.commit({ name: 'AB' }, { debounced: true });
    });

    expect(result.current.current).toEqual({ name: 'AB' });
    expect(result.current.canUndo).toBe(true);

    // Undo BEFORE debounce timer expires must revert to 'Init' and allow redo to 'AB'
    let undone;
    act(() => {
      undone = result.current.undo();
    });
    expect(undone).toEqual({ name: 'Init' });
    expect(result.current.current).toEqual({ name: 'Init' });
    expect(result.current.canRedo).toBe(true);

    let redone;
    act(() => {
      redone = result.current.redo();
    });
    expect(redone).toEqual({ name: 'AB' });
    expect(result.current.current).toEqual({ name: 'AB' });

    // Even if debounce timer advances now, nothing stale resurrects
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.current).toEqual({ name: 'AB' });
  });

  it('commits debounced draft after debounceMs into [Init, Final] without duplicating Final', () => {
    const { result } = renderHook(() => useUndoHistory('Init', { debounceMs: 250 }));

    act(() => {
      result.current.commit('Draft1', { debounced: true });
      result.current.commit('Final', { debounced: true });
    });
    act(() => {
      vi.advanceTimersByTime(260);
    });

    expect(result.current.entries).toEqual(['Init', 'Final']);
    expect(result.current.index).toBe(1);

    act(() => {
      result.current.undo();
    });
    expect(result.current.current).toBe('Init');
  });
});
