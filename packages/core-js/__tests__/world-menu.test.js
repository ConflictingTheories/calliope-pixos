// @vitest-environment node
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { speechSynthesis: { cancel: vi.fn() } });

const { default: World } = await import('../src/engine/core/scene/world.js');

afterAll(() => vi.unstubAllGlobals());

describe('World start menu', () => {
  it('tracks the loaded menu event and unregisters it after completion', async () => {
    const engine = {
      inputManager: {
        gamepad: { attachListener: vi.fn(() => 'menu-listener'), removeListener: vi.fn() },
        keyboard: { lastPressedCode: vi.fn(() => null) },
      },
      hud: {
        drawButton: vi.fn(),
        registerElement: vi.fn(),
        scrollText: vi.fn(),
        unregisterElement: vi.fn(),
      },
    };
    const world = new World({ engine }, 'test-world');
    world.isPaused = false;
    world.checkInput = vi.fn();

    await world.startMenu({
      start: {
        text: 'Load package',
        x: 0,
        y: 0,
        w: 10,
        h: 10,
        colours: {},
      },
    });

    expect(world.eventList).toHaveLength(1);
    const menu = world.eventList[0];
    menu.completed = true;
    world.tickOuter(Date.now() + 1000);

    expect(world.eventList).toHaveLength(0);
    expect(engine.inputManager.gamepad.removeListener).toHaveBeenCalledWith('menu-listener');
    expect(engine.hud.unregisterElement).toHaveBeenCalledWith(menu.hudElementId);
  });
});
