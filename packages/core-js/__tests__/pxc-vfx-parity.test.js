import { describe, it, expect, vi } from 'vitest';
import { parsePxcScript, compileVfxToPxc } from '../src/engine/core/cutscene/PxcParser.js';
import { doHook } from '../src/engine/core/cutscene/handlers/stageFlowHandlers.js';

describe('PxcParser & VFX Engine Parity', () => {
  it('compiles @script directive into a runScript hook command with both name and path', () => {
    const events = parsePxcScript('@script scripts/boss_phase.pxs [hook=onPhaseTwo]');
    expect(events).toHaveLength(1);
    const cmd = events[0];
    expect(cmd.type).toBe('hook');
    expect(cmd.action).toBe('runScript');
    expect(cmd.args.name).toBe('scripts/boss_phase.pxs');
    expect(cmd.args.path).toBe('scripts/boss_phase.pxs');
    expect(cmd.args.hook).toBe('onPhaseTwo');
  });

  it('compiles a canonical tracks[] VFX JSON object to executable SpritzCut .pxc', () => {
    const pxc = compileVfxToPxc({
      id: 'eco_surge',
      name: 'Eco Surge',
      tracks: [
        { id: 't1', timeMs: 0, command: '@camera', args: 'zoom [distance=11] [duration=250]' },
        {
          id: 't2',
          timeMs: 200,
          command: '@vfx',
          args: 'emerald_burst [x=5] [y=5] [z=1] [count=40]',
        },
        { id: 't3', timeMs: 360, command: '@effect', args: 'flash [color=#ffffff] [duration=160]' },
        { id: 't4', timeMs: 420, command: '@camera', args: 'shake [intensity=7] [duration=240]' },
        { id: 't5', timeMs: 600, command: '@camera', args: 'pop [duration=280]' },
      ],
    });
    expect(pxc).toContain('@live3d on');
    expect(pxc).toContain('@camera zoom');
    expect(pxc).toContain('@wait 200');
    expect(pxc).toContain('@vfx emerald_burst');
    expect(pxc).toContain('@effect flash');
    expect(pxc).toContain('@camera shake');
    expect(pxc).toContain('@camera pop');
    expect(pxc).toContain('@live3d off');
    expect(pxc).toContain('@end');
  });

  it('dispatches runScript hook whether caller supplies name or path', async () => {
    const runScript = vi.fn(async () => {});
    const player = {
      engine: { spritz: { interpreter: { runScript } } },
      _activeAudio: [],
      _log: vi.fn(),
    };
    await doHook(player, 'runScript', { name: 'scripts/a.pxs' });
    await doHook(player, 'runScript', { path: 'scripts/b.pxs' });
    expect(runScript).toHaveBeenCalledTimes(2);
    expect(runScript).toHaveBeenNthCalledWith(1, 'scripts/a.pxs');
    expect(runScript).toHaveBeenNthCalledWith(2, 'scripts/b.pxs');
  });
});
