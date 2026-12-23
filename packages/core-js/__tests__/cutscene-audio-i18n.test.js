import { describe, it, expect, vi } from 'vitest';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import AudioSystem from '../src/engine/core/audio/AudioSystem.js';
import LocalizationManager from '../src/engine/core/i18n/LocalizationManager.js';
import { CharacterManager } from '../src/engine/core/character/index.js';
import PixoScriptInterpreter from '../src/engine/scripting/PixoScriptInterpreter.js';

describe('M1-07: SpritzCut Live Continuity (Camera Splines, Floating Bubbles, Stat/Inventory Branching)', () => {
  it('interpolates @camera spline keyframes, attaches non-blocking @bubble, and branches on inventory/character stats', async () => {
    const charMgr = new CharacterManager(null, 'classic-rpg');
    charMgr.registerItems([{ id: 'master_key', name: 'Master Key', category: 'key' }]);
    const heroSheet = charMgr.createCharacter({
      id: 'hero',
      name: 'Aurelia',
      level: 5,
      stats: { atk: 25, def: 12 },
      inventory: ['master_key'],
    });
    expect(heroSheet.hasItem('master_key')).toBe(true);

    const heroSprite = {
      id: 'hero',
      pos: { x: 1, y: 1, z: 0 },
      speechBubble: null,
      playAnimation: vi.fn(),
      setFacing: vi.fn(),
    };

    const cameraUpdates = [];
    const camera = {
      cameraTarget: { x: 0, y: 0, z: 0 },
      cameraDistance: 10,
      yaw: 0,
      pitch: 30,
      updateViewFromAngles() {
        cameraUpdates.push({ ...this.cameraTarget });
      },
    };

    const loc = new LocalizationManager(null, 'fr');
    loc.registerTable('en', { intro: { secret: 'The gate opens!' } });
    loc.registerTable('fr', { intro: { secret: 'La porte s ouvre!' } });

    const flags = new Map();
    const engine = {
      localization: loc,
      store: {
        has: k => flags.has(k),
        get: k => flags.get(k),
        set: (k, v) => flags.set(k, v),
      },
      renderManager: { camera },
      spritz: {
        world: {
          characters: charMgr,
          currentZone: {
            getSpriteById: id => (id === 'hero' ? heroSprite : null),
          },
          spriteDict: { hero: heroSprite },
        },
      },
    };

    const shownLines = [];
    const player = new PxcPlayer(engine, {
      onDialogueShow: d => shownLines.push(d.text),
    });
    player.setSpeed(0);
    player.setAutoAdvance(true, 0);

    await player.playCutscene(`
      @mode live
      @camera spline (0,0,0) (4,2,1) (8,0,2) [duration=80]
      @bubble hero "$t:intro.secret" [duration=1500]
      @if has_item(hero, master_key)
        @do setFlag [name=unlocked_gate,value=true]
      @endif
      @if hero.stats.atk >= 25
        @do setFlag [name=strong_hero,value=true]
      @else
        @do setFlag [name=weak_hero,value=true]
      @endif
      @end
    `);

    expect(cameraUpdates.length).toBeGreaterThanOrEqual(2);
    expect(camera.cameraTarget).toEqual({ x: 8, y: 0, z: 2 });
    expect(heroSprite.speechBubble?.text).toBe('La porte s ouvre!');
    expect(flags.get('unlocked_gate')).toBe(true);
    expect(flags.get('strong_hero')).toBe(true);
    expect(flags.get('weak_hero')).toBeUndefined();
  });
});

describe('M1-08: Audio Loop Points, Synchronized Music Stems & locales/<lang>.json', () => {
  it('applies loop-point metadata and synchronizes interactive music stems with smooth stem mixing', async () => {
    const createdSources = [];
    const createdGains = [];

    const mockContext = {
      state: 'running',
      currentTime: 10.0,
      destination: {},
      createGain() {
        const g = {
          gain: {
            value: 1,
            linearRampToValueAtTime: vi.fn((val, _t) => {
              g.gain.value = val;
            }),
          },
          connect: vi.fn(),
        };
        createdGains.push(g);
        return g;
      },
      createDynamicsCompressor() {
        return {
          threshold: { value: 0 },
          knee: { value: 0 },
          ratio: { value: 0 },
          attack: { value: 0 },
          release: { value: 0 },
          connect: vi.fn(),
        };
      },
      createBufferSource() {
        const s = {
          buffer: null,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          playbackRate: { value: 1 },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        createdSources.push(s);
        return s;
      },
    };

    const audio = new AudioSystem(null);
    audio.context = mockContext;
    audio.masterGain = mockContext.createGain();
    audio.createChannel('music', 0.8);
    audio.initialized = true;

    const fakeBufA = { duration: 30 };
    const fakeBufB = { duration: 30 };
    audio.bufferCache.set('audio/theme_base.ogg', fakeBufA);
    audio.bufferCache.set('audio/theme_combat.ogg', fakeBufB);

    audio.registerTrackMetadata('audio/theme_base.ogg', { loopStart: 2.5, loopEnd: 28.0 });
    audio.registerTrackMetadata('audio/theme_combat.ogg', { loopStart: 2.5, loopEnd: 28.0 });

    const ok = await audio.playStems(
      'battle_theme',
      { base: 'audio/theme_base.ogg', combat: 'audio/theme_combat.ogg' },
      { weights: { base: 1.0, combat: 0.0 }, fadeIn: 0 }
    );
    expect(ok).toBe(true);
    expect(createdSources).toHaveLength(2);
    // Both stems start at the exact same sample-locked timestamp with shared loop points
    expect(createdSources[0].start).toHaveBeenCalledWith(10.05);
    expect(createdSources[1].start).toHaveBeenCalledWith(10.05);
    expect(createdSources[0].loopStart).toBe(2.5);
    expect(createdSources[0].loopEnd).toBe(28.0);

    // Ramp combat stem up dynamically
    expect(audio.setStemWeight('battle_theme', 'combat', 0.85, 0.5)).toBe(true);
    expect(audio.stemGroups.get('battle_theme').get('combat').weight).toBe(0.85);

    audio.stopStems('battle_theme', 0);
    expect(createdSources[0].stop).toHaveBeenCalled();
    expect(createdSources[1].stop).toHaveBeenCalled();
    expect(audio.stemGroups.size).toBe(0);
  });

  it('loads locales/<lang>.json from .pxz zip with fallback and Lua pixos.t() interpolation', async () => {
    const mockZip = {
      file(path) {
        const files = {
          'locales/en.json': JSON.stringify({
            ui: { welcome: 'Welcome, {name}!', only_en: 'Fallback text' },
          }),
          'locales/ja.json': JSON.stringify({
            ui: { welcome: 'ようこそ、{name}！' },
          }),
        };
        if (!files[path]) return null;
        return { async: async () => files[path] };
      },
    };

    const flags = new Map();
    const engine = {
      spritz: { zip: mockZip },
      store: {
        has: k => flags.has(k),
        get: k => flags.get(k),
        set: (k, v) => flags.set(k, v),
      },
    };
    engine.localization = new LocalizationManager(engine, 'en');
    await engine.localization.loadFromZip(mockZip, 'ja');

    const interpreter = new PixoScriptInterpreter(engine);
    await interpreter.run(`
      pixos.set_flag('greeting', pixos.t('ui.welcome', { name = 'Squall' }))
      pixos.set_flag('fallback', pixos.t('ui.only_en'))
      pixos.set_flag('locale', pixos.get_locale())
    `);

    expect(flags.get('greeting')).toBe('ようこそ、Squall！');
    expect(flags.get('fallback')).toBe('Fallback text');
    expect(flags.get('locale')).toBe('ja');
  });

  it('loads data/localization.json as fallback without overriding explicit locales/*.json keys', async () => {
    const files = {
      'locales/en.json': JSON.stringify({ 'ui.start': 'Begin (Canonical)' }),
      'data/localization.json': JSON.stringify([
        {
          id: 'r1',
          key: 'ui.start',
          strings: { en: 'Begin (DB)', fr: 'Commencer' },
        },
        {
          id: 'r2',
          key: 'ui.quit',
          strings: { en: 'Quit Game', fr: 'Quitter' },
        },
      ]),
    };
    const mockZip = {
      file: p => (files[p] ? { async: async () => files[p] } : null),
    };
    const loc = new LocalizationManager(null, 'en');
    await loc.loadFromZip(mockZip, 'en');
    expect(loc.t('ui.start')).toBe('Begin (Canonical)');
    expect(loc.t('ui.quit')).toBe('Quit Game');
    loc.setLocale('fr');
    expect(loc.t('ui.start')).toBe('Commencer');
    expect(loc.t('ui.quit')).toBe('Quitter');
  });
});
