// @vitest-environment jsdom
/* global KeyboardEvent */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi, afterEach } from 'vitest';
import React from 'react';
import { act, render, cleanup } from '@testing-library/react';
import AudioSystem from '../src/engine/core/audio/AudioSystem.js';
import UiFocusManager from '../src/engine/core/ui/UiFocusManager.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import TacticalHudOverlay from '@pixospritz/ui/runtime';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createMockAudioContext() {
  const createdSources = [];
  const createGain = () => ({
    gain: {
      value: 1,
      linearRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    createGain: vi.fn(createGain),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: { value: 1 },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      createdSources.push(src);
      return src;
    }),
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  return { ctx, createdSources };
}

describe('AudioSystem & UiFocusManager stability fixes', () => {
  it('deduplicates identical playMusic calls without stacking tracks', async () => {
    const { ctx, createdSources } = createMockAudioContext();
    const audio = new AudioSystem(null);
    audio.context = ctx;
    audio.initialized = true;
    audio.masterGain = ctx.createGain();
    audio.createChannel('music', 0.7);
    audio.bufferCache.set('bgm/theme.ogg', { duration: 10 });

    await audio.playMusic('bgm/theme.ogg', { fadeIn: 0, fadeOut: 0 });
    await audio.playMusic('bgm/theme.ogg', { fadeIn: 0, fadeOut: 0 });

    expect(createdSources.length).toBe(1);
    expect(audio.musicTracks.size).toBe(1);
  });

  it('cancels stale async playMusic loads when a newer track is requested', async () => {
    const { ctx, createdSources } = createMockAudioContext();
    const audio = new AudioSystem(null);
    audio.context = ctx;
    audio.initialized = true;
    audio.masterGain = ctx.createGain();
    audio.createChannel('music', 0.7);

    let resolveFirst;
    const firstPromise = new Promise(resolve => {
      resolveFirst = resolve;
    });
    audio.loadBuffer = vi.fn(async url => {
      if (url === 'bgm/slow.ogg') return firstPromise;
      return { id: url };
    });

    const p1 = audio.playMusic('bgm/slow.ogg', { fadeIn: 0, fadeOut: 0 });
    const p2 = audio.playMusic('bgm/fast.ogg', { fadeIn: 0, fadeOut: 0 });
    await p2;
    resolveFirst({ id: 'bgm/slow.ogg' });
    await p1;

    expect(createdSources.length).toBe(1);
    expect(createdSources[0].buffer).toEqual({ id: 'bgm/fast.ogg' });
    expect(audio._currentMusicKey).toBe('bgm/fast.ogg');
  });

  it('cross-stops stems when playMusic is called and stops music when playStems is called', async () => {
    const { ctx } = createMockAudioContext();
    const audio = new AudioSystem(null);
    audio.context = ctx;
    audio.initialized = true;
    audio.masterGain = ctx.createGain();
    audio.createChannel('music', 0.7);
    audio.bufferCache.set('bgm/base.ogg', { id: 'base' });
    audio.bufferCache.set('bgm/boss.ogg', { id: 'boss' });

    await audio.playStems('combat', { base: 'bgm/base.ogg' }, { fadeIn: 0 });
    expect(audio.stemGroups.size).toBe(1);

    await audio.playMusic('bgm/boss.ogg', { fadeIn: 0, fadeOut: 0 });
    expect(audio.stemGroups.size).toBe(0);
    expect(audio.musicTracks.size).toBe(1);

    await audio.playStems('combat', { base: 'bgm/base.ogg' }, { fadeIn: 0, fadeOut: 0 });
    expect(audio.musicTracks.size).toBe(0);
    expect(audio.stemGroups.size).toBe(1);
  });

  it('locks gameplay in UiFocusManager whenever world.isPaused is true', () => {
    const world = { isPaused: false };
    const focus = new UiFocusManager({ spritz: { world } });
    expect(focus.isGameplayLocked()).toBe(false);

    world.isPaused = true;
    expect(focus.isGameplayLocked()).toBe(true);

    world.isPaused = false;
    expect(focus.isGameplayLocked()).toBe(false);
  });
});

describe('InputManager held-key suppression across flushTransientInput', () => {
  it('does not re-fire a held key on the next frame after flushTransientInput until released', () => {
    const engine = {
      isGameplayLocked: () => false,
      modeManager: { getMode: () => 'battle' },
    };
    const im = new InputManager(engine);
    im.init();
    im.setModeMappings('battle', { explore: ['b'], switch_unit: ['Tab'] });
    im.currentMode = 'battle';

    // Simulate user holding 'b' while transitioning modes
    im.keyboard.activeKeys.push('b');
    im.keyboard.activeCodes.push('KeyB');
    im.keyboard.justPressedKeys.push('b');
    im.flushTransientInput();

    // Next frame while 'b' is still physically held: must NOT fire a rising edge
    im.update();
    expect(im.isActionPressed('explore')).toBe(false);
    expect(im.isActionActive('explore')).toBe(false);

    // Release 'b' -> clears suppression
    im.keyboard.activeKeys.length = 0;
    im.keyboard.activeCodes.length = 0;
    im.update();
    expect(im.isActionPressed('explore')).toBe(false);

    // Press 'b' fresh -> now fires
    im.keyboard.activeKeys.push('b');
    im.keyboard.justPressedKeys.push('b');
    im.update();
    expect(im.isActionPressed('explore')).toBe(true);
    expect(im.isActionActive('explore')).toBe(true);

    im.clearHooks();
  });
});

describe('TacticalHudOverlay actionMenu key guard & Tab pass-through', () => {
  it('ignores same-tick Enter/Escape bleed within 80ms of opening, accepts after 80ms, and lets Tab propagate', () => {
    let nowMs = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

    const world = {};
    const engine = {
      world,
      inputManager: { flushTransientInput: vi.fn() },
    };

    const { queryByRole } = render(React.createElement(TacticalHudOverlay, { engine }));

    act(() => {
      window.dispatchEvent(
        new CustomEvent('pixos:tactical-hud', {
          detail: {
            type: 'actionMenu',
            payload: { visible: true, options: { unit: 'Lyra', items: ['Attack', 'Guard'] } },
          },
        })
      );
    });

    expect(queryByRole('menu')).not.toBeNull();

    // Same-tick Enter (at +10ms) must NOT close or select item 0
    nowMs = 1010;
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    expect(queryByRole('menu')).not.toBeNull();
    expect(world._selectedMenuAction).toBeUndefined();

    // Same-tick Escape (at +20ms) must NOT cancel
    nowMs = 1020;
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    expect(queryByRole('menu')).not.toBeNull();

    // Tab must preventDefault without stopping propagation to bubble listeners (engine Keyboard)
    let bubbleSawTab = false;
    const onBubbleTab = e => {
      if (e.key === 'Tab') bubbleSawTab = true;
    };
    window.addEventListener('keydown', onBubbleTab, false);
    const tabEvt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    act(() => {
      window.dispatchEvent(tabEvt);
    });
    window.removeEventListener('keydown', onBubbleTab, false);
    expect(tabEvt.defaultPrevented).toBe(true);
    expect(bubbleSawTab).toBe(true);
    expect(queryByRole('menu')).not.toBeNull();

    // After 80ms (+120ms), Enter selects the active item
    nowMs = 1120;
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    expect(world._selectedMenuAction).toBe('Attack');
    expect(queryByRole('menu')).toBeNull();
  });
});

describe('Demo battle mode mappings prevent accidental exit', () => {
  for (const demoId of ['astral-sanctum', 'balamb-garden']) {
    it(`${demoId} battle mode maps switch_unit to Tab and does not map b/Escape to explore`, () => {
      const modePath = path.resolve(__dirname, '../../../demos', demoId, 'modes/battle/mode.json');
      const mode = JSON.parse(fs.readFileSync(modePath, 'utf8'));
      expect(mode.mappings.switch_unit).toContain('Tab');
      expect(mode.mappings.explore).toBeUndefined();
    });
  }
});

describe('AudioSystem unlock persistence, decode dedup, and LRU eviction', () => {
  it('deduplicates concurrent loadBuffer decodes and evicts oldest entries past maxCachedBuffers', async () => {
    let decodeCount = 0;
    const audio = new AudioSystem(null);
    audio.maxCachedBuffers = 2;
    audio.initialized = true;
    audio.context = {
      state: 'running',
      decodeAudioData: vi.fn(async buf => {
        decodeCount += 1;
        await new Promise(r => setTimeout(r, 5));
        return { len: buf.byteLength, id: decodeCount };
      }),
      close: vi.fn(async () => {}),
    };
    audio.engine = {
      spritz: {
        zip: {
          file: p => ({ async: async () => new ArrayBuffer(p.length) }),
        },
      },
    };

    const [a, b] = await Promise.all([
      audio.loadBuffer('sfx/hit.ogg'),
      audio.loadBuffer('sfx/hit.ogg'),
    ]);
    expect(decodeCount).toBe(1);
    expect(a).toBe(b);

    await audio.loadBuffer('sfx/jump.ogg');
    // Touch hit.ogg so jump.ogg becomes LRU oldest
    await audio.loadBuffer('sfx/hit.ogg');
    await audio.loadBuffer('sfx/coin.ogg');
    expect(audio.bufferCache.size).toBe(2);
    expect(audio.bufferCache.has('sfx/hit.ogg')).toBe(true);
    expect(audio.bufferCache.has('sfx/coin.ogg')).toBe(true);
    expect(audio.bufferCache.has('sfx/jump.ogg')).toBe(false);
    audio.dispose();
  });

  it('keeps unlock listeners attached until AudioContext reaches running state', async () => {
    const audio = new AudioSystem(null);
    let resumes = 0;
    audio.context = {
      state: 'suspended',
      resume: vi.fn(async () => {
        resumes += 1;
        if (resumes >= 2) audio.context.state = 'running';
      }),
      close: vi.fn(async () => {}),
    };
    audio._bindUnlockGesture();
    expect(audio._unlockBound).toBe(true);

    // First gesture stays suspended -> listeners remain attached
    await audio._unlockFn();
    expect(resumes).toBe(1);
    expect(audio._unlockBound).toBe(true);

    // Second gesture reaches running -> listeners detach
    await audio._unlockFn();
    expect(resumes).toBe(2);
    expect(audio._unlockBound).toBe(false);
    audio.dispose();
  });
});
