import { describe, it, expect, vi } from 'vitest';
import PixoScriptInterpreter from '../src/engine/scripting/PixoScriptInterpreter.js';

function createMockEngine() {
  const flags = new Map();
  const moveCalls = [];
  const loadedZones = [];

  const zone = {
    id: 'sunlit_terrace',
    spriteList: [{ id: 'hero', pos: { x: 0, y: 0, z: 0 } }],
    getSpriteById(id) {
      return this.spriteList.find(s => s.id === id) || null;
    },
    async moveSprite(id, target) {
      await new Promise(r => setTimeout(r, 10));
      moveCalls.push({ id, target });
      const spr = this.getSpriteById(id);
      if (spr) {
        spr.pos.x = target[0];
        spr.pos.y = target[1];
      }
      return true;
    },
  };

  const world = {
    currentZoneId: 'sunlit_terrace',
    currentZone: zone,
    spriteDict: { hero: zone.spriteList[0] },
    _dialogUIActive: false,
    async loadZone(zoneId) {
      await new Promise(r => setTimeout(r, 10));
      loadedZones.push(zoneId);
      world.currentZoneId = zoneId;
      return zone;
    },
  };

  const engine = {
    world,
    spritz: { world },
    store: {
      has: k => flags.has(k),
      get: k => flags.get(k),
      set: (k, v) => {
        flags.set(k, v);
        return v;
      },
      all: () => Object.fromEntries(flags.entries()),
    },
    cutsceneManager: {
      _running: false,
      isRegistered: name => name === 'intro_scene',
      start: () => {
        engine.cutsceneManager._running = true;
        setTimeout(() => {
          engine.cutsceneManager._running = false;
        }, 15);
      },
      isRunning: () => engine.cutsceneManager._running,
    },
    renderManager: {
      startTransition: vi.fn(async () => {
        await new Promise(r => setTimeout(r, 5));
      }),
    },
  };

  return { engine, flags, moveCalls, loadedZones };
}

describe('M1-03 & M1-04: Coroutine-based async scripting, Event Bus & require() hot-reload', () => {
  it('executes linear async Lua scripts (wait, move_to, show_choice, play_cutscene, transition_zone) without pixos.sync', async () => {
    const { engine, flags, moveCalls, loadedZones } = createMockEngine();
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.setScope({ zone: engine.world.currentZone });

    await interpreter.run(`
      local trace = {}
      pixos.set_flag('step1', true)
      pixos.move_to('hero', 4, 7)
      pixos.wait(10)
      local choice = pixos.show_choice('Enter sanctum?', { 'Yes', 'No' })
      pixos.set_flag('choice', choice)
      pixos.play_cutscene('intro_scene')
      pixos.transition_zone('whispering_grotto', 'fade', 20)
      pixos.set_flag('done', true)
    `);

    expect(flags.get('step1')).toBe(true);
    expect(moveCalls).toEqual([{ id: 'hero', target: [4, 7] }]);
    expect(flags.get('choice')).toBe(0);
    expect(loadedZones).toEqual(['whispering_grotto']);
    expect(flags.get('done')).toBe(true);
  });

  it('supports typed pixos.on / pixos.off / pixos.emit lifecycle hooks', async () => {
    const { engine, flags } = createMockEngine();
    const interpreter = new PixoScriptInterpreter(engine);

    await interpreter.run(`
      local count = 0
      local function onEnter(evt)
        count = count + 1
        pixos.set_flag('last_zone', evt.zoneId)
        pixos.set_flag('enter_count', count)
      end

      pixos.on('zone:enter', onEnter)
      pixos.emit('zone:enter', { zoneId = 'balamb_hall' })
      pixos.emit('zone:enter', { zoneId = 'garden_quad' })
      pixos.off('zone:enter', onEnter)
      pixos.emit('zone:enter', { zoneId = 'ignored_zone' })
    `);

    expect(flags.get('enter_count')).toBe(2);
    expect(flags.get('last_zone')).toBe('garden_quad');
  });

  it('hot-reloads require() modules cleanly when registerScript updates a module', async () => {
    const { engine, flags } = createMockEngine();
    const interpreter = new PixoScriptInterpreter(engine);

    interpreter.registerScript('lib/rules', 'return { damage = 10 }');
    await interpreter.run(`
      local rules = require('lib/rules')
      pixos.set_flag('dmg_v1', rules.damage)
    `);
    expect(flags.get('dmg_v1')).toBe(10);

    // Hot-reload the module without recreating the interpreter
    interpreter.registerScript('lib/rules', 'return { damage = 42 }');
    await interpreter.run(`
      local rules = require('lib/rules')
      pixos.set_flag('dmg_v2', rules.damage)
    `);
    expect(flags.get('dmg_v2')).toBe(42);
  });
});
