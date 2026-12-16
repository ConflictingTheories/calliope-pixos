// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof globalThis.SpeechSynthesisUtterance === 'undefined') {
    globalThis.SpeechSynthesisUtterance = class {};
  }
  if (typeof globalThis.FontFace === 'undefined') {
    globalThis.FontFace = class {
      load() {
        return Promise.resolve(this);
      }
    };
  }
  if (typeof document !== 'undefined' && !document.fonts) {
    Object.defineProperty(document, 'fonts', {
      value: { add: () => {} },
      configurable: true,
    });
  }
  if (typeof globalThis.CanvasRenderingContext2D === 'undefined') {
    globalThis.CanvasRenderingContext2D = class {};
  }
});

import MenuEvent from '../src/engine/events/menu.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';

describe('Engine Overhaul Regressions', () => {
  it('Sprite.playAnimation does not reset frame when called with the already-active animation', async () => {
    const { default: Sprite } = await import('../src/engine/core/scene/Sprite.js');
    const sprite = new Sprite({ allocateObjId: () => 1 });
    sprite.animations = {
      idle: {
        frameTime: 200,
        loop: true,
        frames: {
          S: [
            [0, 0],
            [32, 0],
          ],
        },
      },
      walk: {
        frameTime: 100,
        loop: true,
        frames: {
          S: [
            [0, 32],
            [32, 32],
          ],
        },
      },
    };

    sprite.playAnimation('walk');
    sprite.animFrame = 1;
    sprite._animElapsed = 45;

    // Calling playAnimation('walk') again without force should preserve animFrame & _animElapsed
    sprite.playAnimation('walk');
    expect(sprite.currentAnimation).toBe('walk');
    expect(sprite.animFrame).toBe(1);
    expect(sprite._animElapsed).toBe(45);

    // Passing { force: true } should reset
    sprite.playAnimation('walk', { force: true });
    expect(sprite.animFrame).toBe(0);
    expect(sprite._animElapsed).toBe(0);
  });

  it('InputManager normalizes array key bindings in setModeMappings and reads active mode actions', () => {
    InputManager._instance = null;
    const mockEngine = {
      modeManager: { getMode: () => 'battle' },
    };

    const manager = new InputManager(mockEngine);
    manager.keyboard = {
      isKeyPressed: vi.fn(key => key === 'w' || key === ' '),
      isCodePressed: vi.fn(() => false),
    };
    manager.gamepad = { keyPressed: () => false, map: { 'x-axis': 0, 'y-axis': 0 } };
    manager.mouse = { isButtonPressed: () => false };
    manager.touch = { isGestureActive: () => false };

    manager.setModeMappings('battle', {
      up: ['KeyW', 'ArrowUp'],
      interact: ['Space', 'Enter'],
    });

    manager.update();
    expect(manager.isActionActive('up')).toBe(true);
    expect(manager.isActionActive('interact')).toBe(true);
    expect(manager.isActionPressed('interact')).toBe(true);
  });

  it('PxcPlayer disables HUD internal typewriter and clears textbox cache on cleanup', () => {
    const scrollText = vi.fn();
    const clearTextboxCache = vi.fn();
    const mockEngine = {
      hud: {
        ctx: {},
        scrollText,
        clearTextboxCache,
        setBackdrop: vi.fn(),
        setCutouts: vi.fn(),
      },
      keyboard: { justPressed: () => false, lastPressedCode: () => null },
      canvas: null,
    };

    const player = new PxcPlayer(mockEngine);
    player.currentSpeaker = 'Adell';
    player.displayedText = 'I will';
    player.renderDialogue();

    expect(scrollText).toHaveBeenCalledTimes(1);
    expect(scrollText.mock.calls[0][2]).toMatchObject({
      typewriterEnabled: false,
      speaker: 'Adell',
    });

    player.cleanup();
    expect(clearTextboxCache).toHaveBeenCalledTimes(1);
  });

  it('MenuEvent unhooks listeners, clears textbox cache, and unpauses world on completion', () => {
    const clearTextboxCache = vi.fn();
    const unregisterElement = vi.fn();
    const removeListener = vi.fn();
    const mockWorld = {
      isPaused: true,
      engine: {
        hud: {
          registerElement: vi.fn(),
          unregisterElement,
          clearTextboxCache,
        },
        inputManager: {
          gamepad: {
            attachListener: vi.fn(() => 'gp-1'),
            removeListener,
          },
          keyboard: {
            lastPressedCode: vi.fn(() => null),
          },
        },
      },
    };

    const menuEvent = Object.create(MenuEvent);
    menuEvent.world = mockWorld;
    menuEvent.loaded = true;
    menuEvent.init({ start: { text: 'Start Game', trigger: vi.fn(), onEnter: true } }, ['start']);
    menuEvent.completed = true;

    const done = menuEvent.tick(1000);
    expect(done).toBe(true);
    expect(mockWorld.isPaused).toBe(false);
    expect(clearTextboxCache).toHaveBeenCalledTimes(1);
    expect(unregisterElement).toHaveBeenCalledWith(menuEvent.hudElementId);
    expect(removeListener).toHaveBeenCalledWith('gp-1');
  });
});
