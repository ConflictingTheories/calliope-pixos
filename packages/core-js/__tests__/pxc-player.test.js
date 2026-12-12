// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import { parsePxcBracket, parsePxcCommand } from '../src/engine/core/cutscene/PxcParser.js';

describe('PxcParser & PxcPlayer', () => {
  it('parses speaker metadata followed by a standalone multiline delimiter', () => {
    const player = new PxcPlayer(null);
    const events = player.parseScript(`*HERO: [cutin=size=large,expression=neutral]
"""
Another peaceful day in the village...
The sun rises over the mountains.
"""
wait 800`);

    expect(events[0]).toMatchObject({
      type: 'dialogue',
      actor: 'HERO',
      text: 'Another peaceful day in the village...\nThe sun rises over the mountains.',
      isCutin: true,
      meta: { cutin: 'size=large', expression: 'neutral' },
    });
    expect(events[1]).toMatchObject({ type: 'wait', duration: 800 });
  });

  it('preserves comma-separated numeric tuples and quoted commas in parsePxcBracket', () => {
    expect(parsePxcBracket('target=9.5,9.5,0.5,duration=900')).toEqual({
      target: '9.5,9.5,0.5',
      duration: 900,
    });
    expect(parsePxcBracket('label="Hello, world",fast,offset=-2.5')).toEqual({
      label: 'Hello, world',
      fast: true,
      offset: -2.5,
    });
  });

  it('parses @music and @sfx aliases and inline @camera target= key/values', () => {
    expect(parsePxcCommand('@music town_theme.ogg [volume=0.8]')).toMatchObject({
      type: 'audio',
      subcmd: 'play',
      target: 'town_theme.ogg',
      args: { volume: 0.8 },
    });
    expect(parsePxcCommand('@music stop [fadeOut=1.2]')).toMatchObject({
      type: 'audio',
      subcmd: 'stop',
      args: { fadeOut: 1.2 },
    });
    expect(parsePxcCommand('@sfx chime.wav')).toMatchObject({
      type: 'audio',
      subcmd: 'sfx',
      target: 'chime.wav',
    });
    expect(parsePxcCommand('@camera target=9.5,9.5,0.5 duration=900')).toMatchObject({
      type: 'camera',
      subcmd: 'target',
      args: { target: '9.5,9.5,0.5', duration: 900 },
    });
  });

  it('executes @camera target=... and @camera reset', async () => {
    const pushCutaway = vi.fn();
    const popCutaway = vi.fn();
    const disableOrbitMode = vi.fn();
    const engine = {
      renderManager: {
        camera: { pushCutaway, popCutaway, disableOrbitMode },
      },
    };
    const player = new PxcPlayer(engine);
    await player.playCutscene(`@camera target=9.5,9.5,0.5 duration=900
@camera reset`);

    expect(pushCutaway).toHaveBeenCalledWith({
      target: [9.5, 9.5, 0.5],
      durationMs: 900,
    });
    expect(popCutaway).toHaveBeenCalled();
  });

  it('routes pixel transitions to playPixelTransition and warns on unknown transitions', async () => {
    const playPixelTransition = vi.fn().mockResolvedValue(undefined);
    const startTransition = vi.fn().mockResolvedValue(undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const engine = {
      playPixelTransition,
      renderManager: { startTransition },
    };
    const player = new PxcPlayer(engine);
    await player.playCutscene(`@transition iris_in [duration=400]
@transition swirl [duration=300]
@transition totally_unknown_fx [duration=200]`);

    expect(playPixelTransition).toHaveBeenCalledWith(
      'iris_wipe',
      expect.objectContaining({ direction: 'in', duration: 400 })
    );
    expect(startTransition).toHaveBeenCalledWith({
      effect: 'swirl',
      direction: 'out',
      duration: 300,
    });
    expect(startTransition).toHaveBeenCalledWith({
      effect: 'fade',
      direction: 'out',
      duration: 200,
    });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown transition effect'));
    warnSpy.mockRestore();
  });

  it('restores timeScale and disables live3d orbit mode on cleanup', async () => {
    const setTimeScale = vi.fn();
    const enableOrbitMode = vi.fn();
    const disableOrbitMode = vi.fn();
    const engine = {
      timeScale: 1.0,
      setTimeScale,
      renderManager: {
        camera: { enableOrbitMode, disableOrbitMode },
      },
    };
    const player = new PxcPlayer(engine);
    await player.playCutscene(`@timescale 0.25 1000
@live3d on`);

    expect(setTimeScale).toHaveBeenCalledWith(0.25, 1000);
    expect(setTimeScale).toHaveBeenLastCalledWith(1.0, 0);
    expect(enableOrbitMode).toHaveBeenCalled();
    expect(disableOrbitMode).toHaveBeenCalled();
  });

  it('cancels pending showChoice on skip() and warns when no choice UI is mounted', async () => {
    const clearPendingChoice = vi.fn();
    const world = {
      _dialogUIActive: true,
      setPendingChoice: vi.fn(),
      clearPendingChoice,
    };
    const player = new PxcPlayer({ spritz: { world } });
    const choicePromise = player.showChoice([{ text: 'Yes' }, { text: 'No' }]);
    player.skip();
    await expect(choicePromise).resolves.toBe(0);
    expect(clearPendingChoice).toHaveBeenCalledWith(0);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const headlessPlayer = new PxcPlayer({});
    await expect(headlessPlayer.showChoice([{ text: 'A' }, { text: 'B' }])).resolves.toBe(0);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('No choice UI mounted'), [
      'A',
      'B',
    ]);
    warnSpy.mockRestore();
  });
});
