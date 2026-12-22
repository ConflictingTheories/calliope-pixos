import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Gamepad from '../src/engine/core/input/Gamepad.js';
import InputManager from '../src/engine/core/input/InputManager.js';

function makeFakePad({ buttons = [], axes = [0, 0, 0, 0], id = 'Xbox Wireless Controller' } = {}) {
  const btns = Array.from({ length: 16 }, (_, i) => ({
    pressed: Boolean(buttons[i]),
    value: buttons[i] ? 1 : 0,
  }));
  return {
    index: 0,
    id,
    connected: true,
    mapping: 'standard',
    buttons: btns,
    axes,
  };
}

describe('Gamepad & Controls Configuration System', () => {
  const origGetGamepads = navigator.getGamepads;

  afterEach(() => {
    if (origGetGamepads) {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: origGetGamepads,
      });
    } else {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: undefined,
      });
    }
    try {
      localStorage.removeItem('pixospritz_controls:test-cart');
    } catch {
      // Ignore
    }
  });

  function mockPads(pads) {
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => pads,
    });
  }

  it('polls standard face, shoulder, trigger, Start, Select, and D-Pad buttons', () => {
    const gp = new Gamepad({});
    const buttons = new Array(16).fill(false);
    buttons[0] = true; // A
    buttons[4] = true; // L1
    buttons[8] = true; // Select
    buttons[9] = true; // Start
    buttons[12] = true; // D-Pad Up
    mockPads([makeFakePad({ buttons })]);

    gp.poll();

    expect(gp.isButtonPressed('a')).toBe(true);
    expect(gp.keyPressed('a')).toBe(true);
    expect(gp.isButtonPressed('l1')).toBe(true);
    expect(gp.isButtonPressed('lb')).toBe(true);
    expect(gp.isButtonPressed('select')).toBe(true);
    expect(gp.isButtonPressed('back')).toBe(true);
    expect(gp.isButtonPressed('start')).toBe(true);
    expect(gp.isButtonPressed('dpad_up')).toBe(true);
    expect(gp.isButtonPressed('b')).toBe(false);
    expect(gp.wasButtonPressed('start')).toBe(true);

    // Second frame held: still active, no longer just-pressed
    gp.poll();
    expect(gp.isButtonPressed('start')).toBe(true);
    expect(gp.wasButtonPressed('start')).toBe(false);
  });

  it('enforces Control Stick vs D-Pad movementMode ("both" | "stick" | "dpad")', () => {
    const gp = new Gamepad({});
    const dpadRight = new Array(16).fill(false);
    dpadRight[15] = true; // dpad_right

    // 1. D-Pad pressed, stick neutral
    mockPads([makeFakePad({ buttons: dpadRight, axes: [0, 0, 0, 0] })]);
    gp.configure({ movementMode: 'both' });
    gp.poll();
    expect(gp.isButtonPressed('move_right')).toBe(true);

    gp.configure({ movementMode: 'stick' });
    expect(gp.isButtonPressed('move_right')).toBe(false); // D-Pad ignored in stick-only mode
    expect(gp.isButtonPressed('dpad_right')).toBe(true); // Raw D-Pad still bindable

    gp.configure({ movementMode: 'dpad' });
    expect(gp.isButtonPressed('move_right')).toBe(true);

    // 2. Left Analog Stick pushed left, D-Pad neutral
    mockPads([makeFakePad({ buttons: [], axes: [-0.85, 0, 0, 0] })]);
    gp.poll();
    gp.configure({ movementMode: 'dpad' });
    expect(gp.isButtonPressed('move_left')).toBe(false); // Stick ignored in dpad-only mode

    gp.configure({ movementMode: 'stick' });
    expect(gp.isButtonPressed('move_left')).toBe(true);
    expect(gp.getMovementVector().x).toBeLessThan(-0.7);
  });

  it('filters analog stick drift below configured deadzone', () => {
    const gp = new Gamepad({});
    gp.configure({ deadzone: 0.3 });
    mockPads([makeFakePad({ axes: [0.2, -0.25, 0.1, -0.15] })]);
    gp.poll();

    expect(gp.getLeftStick()).toEqual({ x: 0, y: 0 });
    expect(gp.getRightStick()).toEqual({ x: 0, y: 0 });
    expect(gp.isButtonPressed('stick_right')).toBe(false);

    mockPads([makeFakePad({ axes: [0.85, 0, 0, -0.9] })]);
    gp.poll();
    expect(gp.getLeftStick().x).toBeGreaterThan(0.7);
    expect(gp.isButtonPressed('stick_right')).toBe(true);
    expect(gp.isButtonPressed('rstick_up')).toBe(true);
  });

  it('wires gamepad actions, manifest.controls defaults, and persisted player overrides in InputManager', () => {
    const im = new InputManager({});
    im.init();

    // Load cartridge manifest defaults
    im.loadControlConfig(
      {
        movementMode: 'dpad',
        deadzone: 0.25,
        keyboard: { interact: 'e', menu: 'Escape' },
        gamepad: { interact: 'b', menu: 'start', select_btn: 'select' },
      },
      { asManifestDefaults: true }
    );

    expect(im.gamepad.movementMode).toBe('dpad');
    expect(im.gamepad.deadzone).toBe(0.25);

    // Press B on controller -> triggers remapped 'interact'
    const buttons = new Array(16).fill(false);
    buttons[1] = true; // B
    buttons[8] = true; // Select
    mockPads([makeFakePad({ buttons })]);

    im.update();
    expect(im.isActionActive('interact')).toBe(true);
    expect(im.isActionPressed('interact')).toBe(true);
    expect(im.isActionActive('select_btn')).toBe(true);
    expect(im.getActionInput('interact')).toBe('gamepad:b');

    // Save player override and reload into a fresh InputManager
    im.savePlayerControlOverrides('test-cart', {
      movementMode: 'stick',
      deadzone: 0.35,
      keyboard: { interact: 'f' },
      gamepad: { interact: 'x' },
    });

    const im2 = new InputManager({});
    im2.init();
    im2.loadPlayerControlOverrides('test-cart');
    const cfg = im2.getControlConfig();
    expect(cfg.movementMode).toBe('stick');
    expect(cfg.deadzone).toBe(0.35);
    expect(cfg.keyboard.interact).toBe('f');
    expect(cfg.gamepad.interact).toBe('x');

    // Reset restores manifest defaults
    im.resetControlOverrides('test-cart');
    expect(im.gamepad.movementMode).toBe('dpad');
    expect(im.getControlConfig().gamepad.interact).toBe('b');
  });
});
