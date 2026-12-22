import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import TacticalHudOverlay from '@pixospritz/ui/runtime';
import { resolveTouchKeymap } from '../../ui/src/runtime/touchKeymap.js';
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

  it('hides touch controls during subtitles and menus, and restores when cleared', () => {
    render(<TacticalHudOverlay engine={mockEngine} showTouchControls />);
    expect(screen.getByRole('group', { name: 'Virtual gamepad controls' })).toBeTruthy();

    fireEvent(
      window,
      new CustomEvent('pixos:subtitle', {
        detail: { text: 'Welcome to Emberfall Haven.', speaker: 'Guide' },
      })
    );
    expect(screen.queryByRole('group', { name: 'Virtual gamepad controls' })).toBeNull();

    fireEvent(window, new CustomEvent('pixos:subtitle', { detail: { text: '' } }));
    expect(screen.getByRole('group', { name: 'Virtual gamepad controls' })).toBeTruthy();

    fireEvent(
      window,
      new CustomEvent('pixos:tactical-hud', {
        detail: { type: 'actionMenu', payload: { visible: true, options: { items: ['Attack'] } } },
      })
    );
    expect(screen.queryByRole('group', { name: 'Virtual gamepad controls' })).toBeNull();

    fireEvent(
      window,
      new CustomEvent('pixos:tactical-hud', {
        detail: { type: 'actionMenu', payload: { visible: false } },
      })
    );
    expect(screen.getByRole('group', { name: 'Virtual gamepad controls' })).toBeTruthy();
  });

  it('maps 8-way analog stick drags to diagonal actions and respects deadzone', () => {
    render(
      <TacticalHudOverlay
        engine={mockEngine}
        showTouchControls
        touchConfig={{ directionMode: 'stick', buttonLayout: 'diamond' }}
      />
    );
    const group = screen.getByRole('group', { name: 'Virtual gamepad controls' });
    expect(group.getAttribute('data-button-layout')).toBe('diamond');

    const stick = screen.getByRole('slider', { name: 'Left analog stick' });
    stick.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 120 });

    // Inside deadzone around center (60, 60)
    const dispatchPointer = (type, pointerId, clientX, clientY) => {
      const evt = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(evt, {
        pointerId: { value: pointerId },
        clientX: { value: clientX },
        clientY: { value: clientY },
      });
      stick.dispatchEvent(evt);
    };

    dispatchPointer('pointerdown', 7, 64, 56);
    inputManager.update();
    expect(inputManager.isActionActive('move_up')).toBe(false);
    expect(inputManager.isActionActive('move_right')).toBe(false);

    // Northeast diagonal drag (top-right)
    dispatchPointer('pointermove', 7, 100, 20);
    inputManager.update();
    expect(inputManager.isActionActive('move_up')).toBe(true);
    expect(inputManager.isActionActive('move_right')).toBe(true);
    expect(inputManager.isActionActive('move_left')).toBe(false);
    expect(inputManager.isActionActive('move_down')).toBe(false);

    dispatchPointer('pointerup', 7, 100, 20);
    inputManager.update();
    expect(inputManager.isActionActive('move_up')).toBe(false);
    expect(inputManager.isActionActive('move_right')).toBe(false);
  });

  it('injects virtual keys via InputManager.setVirtualAction("key:*") into Keyboard state', () => {
    inputManager.setVirtualAction('key:h', true);
    expect(inputManager.keyboard.isKeyPressed('h')).toBe(true);
    expect(inputManager.keyboard.wasKeyPressed('h')).toBe(true);

    inputManager.setVirtualAction('key:shift', true);
    expect(inputManager.keyboard.shift).toBe(true);
    expect(inputManager.keyboard.isCodePressed('Shift')).toBe(true);

    inputManager.setVirtualAction('key:h', false);
    expect(inputManager.keyboard.isKeyPressed('h')).toBe(false);

    inputManager.clearVirtualActions();
    expect(inputManager.keyboard.shift).toBe(false);
    expect(inputManager.keyboard.isCodePressed('Shift')).toBe(false);
  });

  it('parses demo manifest.controls into deduplicated overloaded mobile hotkeys', () => {
    const manifest = {
      controls: {
        pan: 'WASD / Arrows (Pan Camera)',
        tool: '1 Cottage · 2 Market · 3 Windmill · 4 Park',
        fx: 'V (DOF Bokeh) · T (Slow-Mo) · G (Lighting Mood)',
        acts: '1 / 2 / 3 (Jump Act) · B (Switch Set) · Space (Replay)',
        lens: 'C (5 Cinema Lens Presets) · H (Reset)',
      },
    };
    const { hotkeys } = resolveTouchKeymap({ manifest });
    const keys = hotkeys.map(h => h.key);
    expect(keys).toContain('1');
    expect(keys).toContain('2');
    expect(keys).toContain('3');
    expect(keys).toContain('4');
    expect(keys).toContain('v');
    expect(keys).toContain('t');
    expect(keys).toContain('g');
    expect(keys).toContain('b');
    expect(keys).toContain('space');
    expect(keys).toContain('c');
    expect(keys).toContain('h');
    expect(keys).not.toContain('w');
    expect(keys).not.toContain('wasd');
    // Deduplicated
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('opens the mobile hotkey tray and dispatches overloaded keys when tapped', () => {
    const manifest = {
      controls: {
        tool: '1 Cottage · 2 Market',
        fx: 'V (DOF Bokeh)',
      },
    };
    render(
      <TacticalHudOverlay
        engine={mockEngine}
        manifest={manifest}
        showTouchControls
        touchConfig={{ directionMode: 'stick' }}
      />
    );
    const toggle = screen.getByRole('button', { name: 'Toggle extra mobile hotkeys' });
    fireEvent.click(toggle);
    expect(screen.getByRole('group', { name: 'Mobile hotkeys' })).toBeTruthy();

    const dofBtn = screen.getByRole('button', { name: 'DOF Bokeh (V)' });
    fireEvent.pointerDown(dofBtn, { pointerId: 9 });
    expect(inputManager.keyboard.isKeyPressed('v')).toBe(true);

    fireEvent.pointerUp(dofBtn, { pointerId: 9 });
    expect(inputManager.keyboard.isKeyPressed('v')).toBe(false);
  });

  it('makes declarative HUD panels collapsible into reopen pills and auto-collapses verbose guides on mobile', () => {
    const { rerender } = render(
      <TacticalHudOverlay engine={mockEngine} showTouchControls={false} />
    );
    fireEvent(
      window,
      new CustomEvent('pixos:ui-update', {
        detail: {
          meters: [],
          counters: [],
          menus: [],
          toasts: [],
          panels: [
            {
              id: 'cinema_bar',
              title: 'CLOCKWORK ELEGY · OPENING',
              lines: ['[WASD] Pan  [Q/E] Orbit  [C] Lens'],
            },
          ],
        },
      })
    );
    // Desktop starts expanded with Hide button
    expect(screen.getByText('[WASD] Pan [Q/E] Orbit [C] Lens')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide CLOCKWORK ELEGY · OPENING' }));
    expect(screen.queryByText('[WASD] Pan [Q/E] Orbit [C] Lens')).toBeNull();
    // Reopen pill restores it
    fireEvent.click(screen.getByRole('button', { name: 'Show CLOCKWORK ELEGY · OPENING' }));
    expect(screen.getByText('[WASD] Pan [Q/E] Orbit [C] Lens')).toBeTruthy();

    // Fresh panel on touch mode auto-collapses verbose keyboard hint panel
    rerender(<TacticalHudOverlay engine={mockEngine} showTouchControls />);
    fireEvent(
      window,
      new CustomEvent('pixos:ui-update', {
        detail: {
          meters: [],
          counters: [],
          menus: [],
          toasts: [],
          panels: [
            {
              id: 'guide_2',
              title: 'ASHEN CATHEDRAL · SOULS-LITE',
              lines: ['[Space/J] Light Swing  [Shift] Roll'],
            },
          ],
        },
      })
    );
    expect(screen.queryByText('[Space/J] Light Swing [Shift] Roll')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show ASHEN CATHEDRAL · SOULS-LITE' }));
    expect(screen.getByText('[Space/J] Light Swing [Shift] Roll')).toBeTruthy();
  });
});
