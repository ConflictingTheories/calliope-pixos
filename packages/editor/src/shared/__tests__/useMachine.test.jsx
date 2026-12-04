/** @vitest-environment jsdom */

import { describe, it, expect } from 'vitest';
import React, { useMemo } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useMachine } from '../hooks/useMachine.js';
import {
  createEditorModeMachine,
  setEditorMode,
  createToolMachine,
  setTool,
} from '../../map-editor/mapEditorMachines.js';

function MapEditorStateTestComponent() {
  const modeMachine = useMemo(() => createEditorModeMachine(), []);
  const modeState = useMachine(modeMachine);

  const toolMachine = useMemo(() => createToolMachine(), []);
  const toolState = useMachine(toolMachine);

  return (
    <div>
      <div data-testid="current-mode">{modeState.state}</div>
      <div data-testid="current-tool">{toolState.state}</div>

      <button onClick={() => setEditorMode(modeMachine, 'sprites')}>To Sprites</button>
      <button onClick={() => setEditorMode(modeMachine, 'lights')}>To Lights</button>
      <button onClick={() => setTool(toolMachine, 'erase')}>To Erase</button>
      <button onClick={() => setTool(toolMachine, 'pick')}>To Pick</button>
    </div>
  );
}

describe('useMachine binding with map editor machines', () => {
  it('updates React component state on mode transitions', () => {
    render(<MapEditorStateTestComponent />);
    expect(screen.getByTestId('current-mode').textContent).toBe('tiles');
    expect(screen.getByTestId('current-tool').textContent).toBe('paint');

    fireEvent.click(screen.getByText('To Sprites'));
    expect(screen.getByTestId('current-mode').textContent).toBe('sprites');

    fireEvent.click(screen.getByText('To Lights'));
    expect(screen.getByTestId('current-mode').textContent).toBe('lights');

    fireEvent.click(screen.getByText('To Erase'));
    expect(screen.getByTestId('current-tool').textContent).toBe('erase');

    fireEvent.click(screen.getByText('To Pick'));
    expect(screen.getByTestId('current-tool').textContent).toBe('pick');
  });
});
