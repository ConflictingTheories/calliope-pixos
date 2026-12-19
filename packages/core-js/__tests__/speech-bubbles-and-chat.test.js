import { describe, it, expect, vi } from 'vitest';
import Speech, { SPEECH_BUBBLE_STYLES } from '../src/engine/core/scene/Speech.js';
import Sprite from '../src/engine/core/scene/Sprite.js';
import UiFocusManager from '../src/engine/core/ui/UiFocusManager.js';
import NetworkManager from '../src/engine/core/net/NetworkManager.js';
import { createDialogueBindings } from '../src/engine/scripting/bindings/dialogueBindings.js';
import { handleBubbleCommand } from '../src/engine/core/cutscene/handlers/dialogueHandlers.js';
import { isSpriteBatchEligible } from '../src/engine/core/scene/zone/ZoneSpriteBatcher.js';
import {
  setWorldPendingInput,
  clearWorldPendingInput,
} from '../src/engine/core/scene/worldZoneStack.js';
import { ZoneRoomDO } from '../../edge/src/durable/ZoneRoomDO.js';

function makeMockGl() {
  return {
    TEXTURE_2D: 3553,
    TEXTURE0: 33984,
    RGBA: 6408,
    UNSIGNED_BYTE: 5121,
    UNPACK_FLIP_Y_WEBGL: 37440,
    TEXTURE_WRAP_S: 10242,
    TEXTURE_WRAP_T: 10243,
    CLAMP_TO_EDGE: 33071,
    TEXTURE_MAG_FILTER: 10240,
    TEXTURE_MIN_FILTER: 10241,
    LINEAR: 9729,
    DYNAMIC_DRAW: 35048,
    STATIC_DRAW: 35044,
    createTexture: vi.fn(() => ({ id: Math.random() })),
    bindTexture: vi.fn(),
    texImage2D: vi.fn(),
    texParameteri: vi.fn(),
    pixelStorei: vi.fn(),
    activeTexture: vi.fn(),
    uniform1i: vi.fn(),
    deleteTexture: vi.fn(),
  };
}

describe('Floating Speech Bubbles & Chat/Text Input System', () => {
  it('gives each Speech instance an independent canvas, supports styles, expiration, and rehydration', () => {
    const gl = makeMockGl();
    const engine = { gl, renderManager: { shaderProgram: { samplerUniform: 1 } } };
    const s1 = new Speech(null, engine, 'npc_a');
    const s2 = new Speech(null, engine, 'npc_b');

    expect(SPEECH_BUBBLE_STYLES.thought).toBeDefined();
    expect(SPEECH_BUBBLE_STYLES.shout).toBeDefined();
    expect(s1.isActive()).toBe(false);

    s1.show('Hello world!', { duration: 1000, style: 'shout', speaker: 'Guard' });
    expect(s1.isActive(Date.now())).toBe(true);
    expect(s2.isActive(Date.now())).toBe(false);
    expect(s1.isActive(Date.now() + 5000)).toBe(false);

    s1.rehydrate();
    expect(gl.createTexture.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('lazily initializes floating speech bubbles on Sprite and cooperates with instanced batching', () => {
    const gl = makeMockGl();
    const speeches = {};
    const engine = {
      gl,
      allocateObjId: () => 1,
      resourceManager: {
        loadSpeech: id => {
          speeches[id] = new Speech(null, engine, id);
          return speeches[id];
        },
      },
      renderManager: {
        createBuffer: vi.fn(() => ({ numItems: 6 })),
        shaderProgram: { samplerUniform: 1 },
      },
    };
    const sp = new Sprite(engine);
    sp.id = 'hero';
    sp.loaded = true;
    sp.texture = { attach: vi.fn() };
    sp.vertexPosBuf = { numItems: 6 };
    sp._quadBounds = { left: -0.5, right: 0.5, bottom: 0, top: 1.2 };

    // Silent sprite is eligible for instanced batching
    expect(isSpriteBatchEligible(sp)).toBe(true);

    // Showing a floating bubble lazily allocates speech buffers and takes sprite out of instanced batch
    sp.showBubble('Over here!', { duration: 2000, style: 'emote' });
    expect(sp.hasActiveSpeechBubble()).toBe(true);
    expect(isSpriteBatchEligible(sp)).toBe(false);

    // Hiding restores batching eligibility
    sp.hideBubble();
    expect(sp.hasActiveSpeechBubble()).toBe(false);
    expect(isSpriteBatchEligible(sp)).toBe(true);
  });

  it('routes cutscene @bubble to floating speech bubbles without opening HUD textbox', () => {
    const hudScroll = vi.fn();
    const showBubble = vi.fn();
    const hideBubble = vi.fn();
    const spr = { id: 'hero', showBubble, hideBubble };
    const player = {
      variables: {},
      engine: {
        hud: { scrollText: hudScroll },
        getContext: () => ({ world: { currentZone: { getSpriteById: () => spr } } }),
      },
    };

    handleBubbleCommand(player, 'hero', 'Watch out!', 1800, { style: 'shout' });
    expect(showBubble).toHaveBeenCalledWith('Watch out!', {
      duration: 1800,
      style: 'shout',
      speaker: null,
    });
    expect(hudScroll).not.toHaveBeenCalled();

    handleBubbleCommand(player, 'hero', 'clear');
    expect(hideBubble).toHaveBeenCalled();
  });

  it('supports PixoScript prompt_input (passwords/riddles), say/show_bubble, and locks gameplay focus', async () => {
    const uiFocus = new UiFocusManager(null);
    const bubbleSpy = vi.fn();
    const avatar = { id: 'avatar', showBubble: bubbleSpy, hideBubble: vi.fn() };
    const world = {
      _dialogUIActive: true,
      _pendingInput: null,
      _chatHistory: [],
      engine: { uiFocus },
      currentZone: { getSpriteById: id => (id === 'avatar' ? avatar : null), spriteList: [avatar] },
      setPendingInput(entry) {
        setWorldPendingInput(this, entry);
      },
      clearPendingInput(val) {
        clearWorldPendingInput(this, val);
      },
    };
    const engine = {
      uiFocus,
      world,
      getContext: () => ({ world }),
    };
    uiFocus.engine = engine;

    const bindings = createDialogueBindings({
      engine,
      envScope: { zone: world.currentZone },
      toPlainVal: v => v,
    });

    const p = bindings.ask_input('Speak the secret password:', {
      password: true,
      speaker: 'Gatekeeper',
      showBubble: true,
    });

    expect(world._pendingInput).toBeTruthy();
    expect(world._pendingInput.password).toBe(true);
    expect(uiFocus.isGameplayLocked()).toBe(true);

    world._pendingInput.resolve('  melon  ');
    const answer = await p;
    expect(answer).toBe('melon');
    expect(uiFocus.isGameplayLocked()).toBe(false);
    expect(bubbleSpy).toHaveBeenCalledWith('melon', expect.objectContaining({ style: 'default' }));
  });

  it('relays multiplayer chat-message and speech-bubble across NetworkManager and ZoneRoomDO', () => {
    const room = new ZoneRoomDO({}, {});
    const sent1 = [];
    const sent2 = [];
    const s1 = { accept() {}, send: m => sent1.push(JSON.parse(m)), addEventListener() {} };
    const s2 = { accept() {}, send: m => sent2.push(JSON.parse(m)), addEventListener() {} };

    room.attachSocket('p1', s1);
    room.attachSocket('p2', s2);

    room.handleClientMessage(
      'p1',
      JSON.stringify({
        type: 'chat-message',
        payload: { text: 'Greetings tavern!', sender: 'Nova', channel: 'zone' },
      })
    );
    expect(
      sent2.some(
        m =>
          m.type === 'chat-message' &&
          m.payload.text === 'Greetings tavern!' &&
          m.payload.sender === 'Nova'
      )
    ).toBe(true);

    room.handleClientMessage(
      'p1',
      JSON.stringify({
        type: 'speech-bubble',
        payload: { spriteId: 'avatar', text: 'LFG!', duration: 2500, style: 'emote' },
      })
    );
    expect(
      sent2.some(
        m => m.type === 'speech-bubble' && m.payload.text === 'LFG!' && m.payload.style === 'emote'
      )
    ).toBe(true);

    // Client NetworkManager applies incoming remote chat message to history + remote avatar bubble
    const remoteShowBubble = vi.fn();
    const fakeWorld = {
      _chatHistory: [],
      remoteAvatars: new Map([['p1', { showBubble: remoteShowBubble }]]),
    };
    const nm = new NetworkManager({
      store: { set: vi.fn() },
      spritz: { world: fakeWorld },
      eventSystem: { emit: vi.fn() },
    });
    nm.clientId = 'p2';
    nm.handleMessage(
      JSON.stringify({
        type: 'chat-message',
        payload: { clientId: 'p1', sender: 'Nova', text: 'Greetings tavern!' },
      })
    );
    expect(fakeWorld._chatHistory.length).toBe(1);
    expect(remoteShowBubble).toHaveBeenCalledWith('Greetings tavern!', {
      duration: 4000,
      style: 'default',
      speaker: 'Nova',
    });
  });
});
