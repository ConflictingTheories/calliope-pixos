import { describe, it, expect } from 'vitest';
import {
  createEditorModeMachine,
  setEditorMode,
  createToolMachine,
  setTool,
  createPaintingMachine,
  paintStart,
  paintMove,
  paintEnd,
  paintToolChange,
  paintModeChange,
} from '../mapEditorMachines.js';

describe('createEditorModeMachine', () => {
  it('starts in tiles mode', () => {
    const m = createEditorModeMachine();
    expect(m.state).toBe('tiles');
  });

  it('transitions between all modes', () => {
    const m = createEditorModeMachine();
    expect(setEditorMode(m, 'sprites').handled).toBe(true);
    expect(m.state).toBe('sprites');
    expect(setEditorMode(m, 'lights').handled).toBe(true);
    expect(m.state).toBe('lights');
    expect(setEditorMode(m, 'attributes').handled).toBe(true);
    expect(m.state).toBe('attributes');
    expect(setEditorMode(m, 'tiles').handled).toBe(true);
    expect(m.state).toBe('tiles');
  });

  it('rejects unknown modes', () => {
    const m = createEditorModeMachine();
    expect(setEditorMode(m, 'bogus').handled).toBe(false);
    expect(m.state).toBe('tiles');
  });

  it('canSend reports valid transitions', () => {
    const m = createEditorModeMachine();
    expect(m.canSend('SET_MODE_SPRITES')).toBe(true);
    expect(m.canSend('SET_MODE_TILES')).toBe(false); // already in tiles
  });
});

describe('createToolMachine', () => {
  it('starts in paint mode', () => {
    const m = createToolMachine();
    expect(m.state).toBe('paint');
  });

  it('transitions between tools', () => {
    const m = createToolMachine();
    expect(setTool(m, 'erase').handled).toBe(true);
    expect(m.state).toBe('erase');
    expect(setTool(m, 'pick').handled).toBe(true);
    expect(m.state).toBe('pick');
    expect(setTool(m, 'paint').handled).toBe(true);
    expect(m.state).toBe('paint');
  });

  it('rejects unknown tools', () => {
    const m = createToolMachine();
    expect(setTool(m, 'bogus').handled).toBe(false);
    expect(m.state).toBe('paint');
  });
});

describe('createPaintingMachine', () => {
  it('starts idle with no last cell', () => {
    const m = createPaintingMachine();
    expect(m.state).toBe('idle');
    expect(m.context.lastCell).toBeNull();
  });

  it('PAINT_START transitions to painting and records cell', () => {
    const m = createPaintingMachine();
    const result = paintStart(m, { x: 3, y: 5 });
    expect(result.handled).toBe(true);
    expect(m.state).toBe('painting');
    expect(m.context.lastCell).toEqual({ x: 3, y: 5 });
    expect(m.context.strokeCells).toEqual([{ x: 3, y: 5 }]);
  });

  it('PAINT_MOVE only advances to a different cell', () => {
    const m = createPaintingMachine();
    paintStart(m, { x: 0, y: 0 });
    // Same cell - should be blocked by guard
    expect(paintMove(m, { x: 0, y: 0 }).handled).toBe(false);
    // Different cell - should advance
    expect(paintMove(m, { x: 1, y: 0 }).handled).toBe(true);
    expect(m.context.lastCell).toEqual({ x: 1, y: 0 });
    expect(m.context.strokeCells).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);
  });

  it('PAINT_END returns to idle', () => {
    const m = createPaintingMachine();
    paintStart(m, { x: 0, y: 0 });
    expect(paintEnd(m).handled).toBe(true);
    expect(m.state).toBe('idle');
  });

  it('TOOL_CHANGE ends the stroke', () => {
    const m = createPaintingMachine();
    paintStart(m, { x: 0, y: 0 });
    expect(paintToolChange(m).handled).toBe(true);
    expect(m.state).toBe('idle');
  });

  it('MODE_CHANGE ends the stroke', () => {
    const m = createPaintingMachine();
    paintStart(m, { x: 0, y: 0 });
    expect(paintModeChange(m).handled).toBe(true);
    expect(m.state).toBe('idle');
  });
});
