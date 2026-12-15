import { describe, it, expect, vi } from 'vitest';
import {
  parsePxcScript,
  normalizeVfxStepsToTracks,
  compileVfxToPxc,
} from '../src/engine/core/cutscene/PxcParser.js';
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

  it('normalizes legacy steps[] VFX definitions into canonical tracks[]', () => {
    const steps = [
      { at: 0, type: 'camera_zoom', distance: 10, pitch: 22, duration: 300 },
      { at: 150, type: 'pixel_vfx', effect: 'fire', x: 4, y: 6, z: 1, count: 48 },
      { at: 260, type: 'screen_flash', duration: 160, color: '#ffffff' },
      { at: 320, type: 'screen_shake', intensity: 7, duration: 240 },
      { at: 500, type: 'camera_pop', duration: 280 },
    ];
    const tracks = normalizeVfxStepsToTracks(steps);
    expect(tracks).toHaveLength(5);
    expect(tracks[0]).toMatchObject({ timeMs: 0, command: '@camera' });
    expect(tracks[0].args).toContain('zoom');
    expect(tracks[1]).toMatchObject({ timeMs: 150, command: '@vfx' });
    expect(tracks[1].args).toContain('fire');
    expect(tracks[2]).toMatchObject({ timeMs: 260, command: '@effect' });
    expect(tracks[3]).toMatchObject({ timeMs: 320, command: '@camera' });
    expect(tracks[3].args).toContain('shake');
    expect(tracks[4]).toMatchObject({ timeMs: 500, command: '@camera' });
    expect(tracks[4].args).toContain('pop');
  });

  it('compiles a steps[]-only VFX JSON object to executable SpritzCut .pxc', () => {
    const pxc = compileVfxToPxc({
      id: 'eco_surge',
      name: 'Eco Surge',
      steps: [
        { at: 0, type: 'camera_zoom', distance: 11, duration: 250 },
        { at: 200, type: 'pixel_vfx', effect: 'emerald_burst', x: 5, y: 5, count: 40 },
      ],
    });
    expect(pxc).toContain('@live3d on');
    expect(pxc).toContain('@camera zoom');
    expect(pxc).toContain('@wait 200');
    expect(pxc).toContain('@vfx emerald_burst');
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
