import { describe, it, expect, vi } from 'vitest';
import JSZip from 'jszip';
import { validatePackArchive, resolvePackParams } from 'pixospritz-specs/pack';
import ContentDatabase from '@Engine/core/content/ContentDatabase.js';
import CallbackManager from '@Engine/scripting/CallbackManager.js';
import PackLibraryManager from '@Engine/scripting/PackLibraryManager.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';

function createMockEngine() {
  const vfxCalls = [];
  const engine = {
    contentDatabase: new ContentDatabase(),
    _callbackManager: null,
    packLibraryManager: null,
    spritz: {
      world: {
        currentZone: {
          getSpriteById: id => {
            if (id === 'hero') return { id: 'hero', pos: [2, 3, 0] };
            if (id === 'boss') return { id: 'boss', pos: [8, 5, 1] };
            return null;
          },
        },
        spriteDict: {},
      },
      manifest: { capabilities: [] },
    },
    registerVfxDefinitions: vi.fn(),
    playPixelVfx: vi.fn((kind, opts) => {
      vfxCalls.push({ kind, opts });
      return true;
    }),
    _vfxCalls: vfxCalls,
  };
  engine._callbackManager = new CallbackManager(engine);
  engine.packLibraryManager = new PackLibraryManager(engine);
  return engine;
}

describe('PixoPack 1.1 Plugin System, pixos.db, pixos.hooks & Parameterized VFX', () => {
  it('validates PixoPack 1.1 plugin metadata and resolves typed param overrides', () => {
    const packJson = {
      format: 'pixopack',
      formatVersion: '1.1.0',
      id: 'combat-kit',
      name: 'Combat Kit',
      version: '1.0.0',
      contents: {
        scripts: [{ name: 'Main', files: ['scripts/combat.pxs'] }],
      },
      plugin: {
        namespace: 'combat',
        entry: 'scripts/combat.pxs',
        params: {
          critMult: { type: 'number', min: 1, max: 5, default: 2 },
          element: { type: 'enum', values: ['fire', 'ice'], default: 'fire' },
          friendlyFire: { type: 'boolean', default: false },
        },
        vfx: [
          {
            id: 'flare',
            file: 'vfx/flare.json',
            params: { scale: { type: 'number', default: 1.5 } },
          },
        ],
      },
    };
    const res = validatePackArchive(
      ['pack.json', 'scripts/combat.pxs', 'vfx/flare.json'],
      packJson
    );
    expect(res.valid).toBe(true);

    const resolved = resolvePackParams(packJson.plugin.params, {
      critMult: 9, // clamped to max 5
      element: 'invalid', // falls back to default 'fire'
      friendlyFire: true,
    });
    expect(resolved).toEqual({ critMult: 5, element: 'fire', friendlyFire: true });
  });

  it('mounts a .pxpack plugin onto pixos.lib.<ns> with PACK_PARAMS, ContentDatabase, and hooks', async () => {
    const engine = createMockEngine();
    const interp = new PixoScriptInterpreter(engine);
    engine.spritz.interpreter = interp;

    const packZip = new JSZip();
    packZip.file(
      'pack.json',
      JSON.stringify({
        format: 'pixopack',
        formatVersion: '1.1.0',
        id: 'combat-kit',
        name: 'Combat Kit',
        version: '1.0.0',
        contents: {
          scripts: [{ name: 'Combat', files: ['scripts/combat.pxs', 'data/skills.json'] }],
        },
        plugin: {
          namespace: 'combat',
          entry: 'scripts/combat.pxs',
          params: {
            bonusMult: { type: 'number', default: 2 },
          },
          vfx: [
            {
              id: 'flare',
              file: 'vfx/flare.json',
              params: {
                element: { type: 'string', default: 'fire' },
                scale: { type: 'number', default: 1.5 },
              },
            },
          ],
        },
      })
    );
    packZip.file(
      'data/skills.json',
      JSON.stringify([{ id: 'ember_slash', name: 'Ember Slash', power: 40, mp: 12 }])
    );
    packZip.file('vfx/flare.json', JSON.stringify({ id: 'flare', duration: 300 }));
    packZip.file(
      'scripts/combat.pxs',
      `
      local M = {}
      function M.calc_damage(skillId)
        local sk = pixos.db.skill(skillId)
        local p = pixos.pack_params('combat-kit')
        local base = (sk and sk.power or 10) * (p.bonusMult or 1)
        return pixos.hooks.apply_filter('combat:before_damage', base, { skill = skillId })
      end
      return M
      `
    );

    const mounted = await engine.packLibraryManager.mountPackZip(packZip, {
      paramOverrides: { bonusMult: 3 },
      interpreter: interp,
    });
    expect(mounted.ok).toBe(true);
    expect(mounted.namespace).toBe('combat');

    const result = await interp.run(
      `
      pixos.hooks.filter('combat:before_damage', function(dmg, ctx)
        return dmg + 25
      end, { priority = 10 })
      local total = pixos.lib.combat.calc_damage('ember_slash')
      pixos.play_pixel_vfx('combat:flare', { origin = 'hero', target = 'boss', element = 'holy' })
      return total
      `,
      { sync: true, sandbox: false }
    );

    // 40 (DB skill power) * 3 (pack param override) + 25 (filter hook) = 145
    const val = Array.isArray(result) ? result[0] : result;
    expect(val).toBe(145);

    // Parameterized VFX resolved origin/target coordinates + pack defaults + override
    expect(engine._vfxCalls.length).toBe(1);
    expect(engine._vfxCalls[0].opts.originId).toBe('hero');
    expect(engine._vfxCalls[0].opts.targetId).toBe('boss');
    expect(engine._vfxCalls[0].opts.fromPos).toEqual([2, 3, 0]);
    expect(engine._vfxCalls[0].opts.toPos).toEqual([8, 5, 1]);
    expect(engine._vfxCalls[0].opts.params).toMatchObject({ element: 'holy', scale: 1.5 });
  });
});
