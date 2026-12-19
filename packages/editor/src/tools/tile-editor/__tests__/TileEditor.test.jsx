/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { remapSelectionAfterRename, coalesceTileEdit } from '../index.jsx';

describe('TileEditor helpers', () => {
  it('remaps selected tile names after a rename', () => {
    expect(remapSelectionAfterRename(['GRASS', 'STONE'], 'GRASS', 'MEADOW')).toEqual([
      'MEADOW',
      'STONE',
    ]);
    expect(remapSelectionAfterRename(['STONE'], 'GRASS', 'MEADOW')).toEqual(['STONE']);
  });

  it('coalesces consecutive edits keeping first undo and latest redo', () => {
    const undoA = vi.fn();
    const redoA = vi.fn();
    const undoB = vi.fn();
    const redoB = vi.fn();
    const prev = {
      label: 'Edit 1',
      coalesceKey: 'k',
      coalesce: coalesceTileEdit,
      undo: undoA,
      redo: redoA,
      bytes: 10,
    };
    const next = {
      label: 'Edit 2',
      coalesceKey: 'k',
      coalesce: coalesceTileEdit,
      undo: undoB,
      redo: redoB,
      bytes: 15,
    };
    const merged = coalesceTileEdit(prev, next);
    expect(merged.label).toBe('Edit 2');
    expect(merged.undo).toBe(undoA);
    expect(merged.redo).toBe(redoB);
    expect(merged.bytes).toBe(25);
  });
});
