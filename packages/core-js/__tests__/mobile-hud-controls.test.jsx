import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import TacticalHudOverlay from '@pixospritz/ui/runtime';
import InputManager from '../src/engine/core/input/InputManager.js';

describe('Mobile HUD touch controls & InputManager virtual actions', () => {
  let mockEngine;
  let inputManager;

  beforeEach(() => {
    mockEngine = {
      canvas: null,
      hudCanvas: null,
      modeManager: { getMode: () => 'default' },
    };
    inputManager = new InputManager(mockEngine);
    inputManager.init();
    mockEngine.inputManager = inputManager;
  });

  it('renders HUD directional keypad and A/B/X/Y buttons when showTouchControls is true', () => {
    render(<TacticalHudOverlay engine={mockEngine} showTouchControls />);
    expect(screen.getByRole('group', { name: 'Virtual gamepad controls' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move up' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move down' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move left' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move right' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Interact or confirm' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back or cancel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run' })).toBeTruthy();
  });

  it('dispatches virtual keypad & action button presses into InputManager', () => {
    render(<TacticalHudOverlay engine={mockEngine} showTouchControls />);
    const upBtn = screen.getByRole('button', { name: 'Move up' });
    const aBtn = screen.getByRole('button', { name: 'Interact or confirm' });

    fireEvent.pointerDown(upBtn, { pointerId: 1 });
    inputManager.update();
    expect(inputManager.isActionActive('move_up')).toBe(true);
    expect(inputManager.isActionPressed('move_up')).toBe(true);

    fireEvent.pointerUp(upBtn, { pointerId: 1 });
    inputManager.update();
    expect(inputManager.isActionActive('move_up')).toBe(false);

    fireEvent.pointerDown(aBtn, { pointerId: 2 });
    inputManager.update();
    expect(inputManager.isActionActive('interact')).toBe(true);

    fireEvent.pointerCancel(aBtn, { pointerId: 2 });
    inputManager.update();
    expect(inputManager.isActionActive('interact')).toBe(false);
  });

  it('supports runtime HUD event toggling of touchControls', () => {
    render(<TacticalHudOverlay engine={mockEngine} showTouchControls={false} />);
    expect(screen.queryByRole('group', { name: 'Virtual gamepad controls' })).toBeNull();

    fireEvent(
      window,
      new CustomEvent('pixos:tactical-hud', {
        detail: { type: 'touchControls', payload: { visible: true } },
      })
    );
    expect(screen.getByRole('group', { name: 'Virtual gamepad controls' })).toBeTruthy();
  });

  it('supports 8-way D-pad, analog control sticks (L/R), visual styles, and custom button labels', () => {
    const { rerender } = render(
      <TacticalHudOverlay
        engine={mockEngine}
        showTouchControls
        touchConfig={{
          directionMode: 'dpad8',
          style: 'neon',
          showShoulders: true,
          showSystem: true,
          buttons: { a: { label: 'OK', action: 'interact' } },
        }}
      />
    );
    const group = screen.getByRole('group', { name: 'Virtual gamepad controls' });
    expect(group.getAttribute('data-touch-style')).toBe('neon');
    expect(screen.getByRole('button', { name: 'Move up-left' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Interact or confirm' }).textContent).toBe('OK');

    rerender(
      <TacticalHudOverlay
        engine={mockEngine}
        showTouchControls
        touchConfig={{
          directionMode: 'stick',
          rightStick: true,
          style: 'themed',
        }}
      />
    );
    expect(screen.getByRole('slider', { name: 'Left analog stick' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Right analog stick (camera)' })).toBeTruthy();
  });
});
