import { describe, it, expect } from 'vitest';
import {
  MECHANIC_PRESETS,
  MECHANICS_BEGIN_MARKER,
  MECHANICS_END_MARKER,
  compileMechanicPresetsToPxs,
  getAllDefaultPresetParams,
  parseMechanicPresetsFromPxs,
} from '../mechanicPresets.js';
import { lintPixoScript } from '../../script-editor/pixoscriptLint.js';

describe('mechanicPresets', () => {
  it('compiles all 5 presets individually with zero lint errors', () => {
    for (const preset of MECHANIC_PRESETS) {
      const compiled = compileMechanicPresetsToPxs({
        modeName: 'test_mode',
        enabledIds: [preset.id],
        paramsById: getAllDefaultPresetParams(),
      });
      for (const [kind, src] of Object.entries(compiled)) {
        const diags = lintPixoScript(src).filter(d => d.severity === 'error');
        expect(diags, `${preset.id}/${kind} lint errors: ${JSON.stringify(diags)}`).toEqual([]);
      }
      expect(compiled.setup).toContain(MECHANICS_BEGIN_MARKER);
      expect(compiled.setup).toContain(MECHANICS_END_MARKER);
      expect(compiled.setup).toContain("pixos.register_mode('test_mode'");
    }
  });

  it('compiles all 5 presets combined with zero lint errors and round-trips config', () => {
    const params = getAllDefaultPresetParams();
    params.stamina_dodge.maxStamina = 140;
    params.detective_noir.clueGoal = 7;
    params.atb_battle.healOnVictory = false;
    const allIds = MECHANIC_PRESETS.map(p => p.id);

    const compiled = compileMechanicPresetsToPxs({
      modeName: 'hybrid',
      enabledIds: allIds,
      paramsById: params,
    });
    expect(lintPixoScript(compiled.setup).filter(d => d.severity === 'error')).toEqual([]);
    expect(lintPixoScript(compiled.update).filter(d => d.severity === 'error')).toEqual([]);
    expect(lintPixoScript(compiled.teardown).filter(d => d.severity === 'error')).toEqual([]);

    const parsed = parseMechanicPresetsFromPxs(compiled.setup);
    expect(parsed.enabledIds).toEqual(allIds);
    expect(parsed.paramsById.stamina_dodge.maxStamina).toBe(140);
    expect(parsed.paramsById.detective_noir.clueGoal).toBe(7);
    expect(parsed.paramsById.atb_battle.healOnVictory).toBe(false);
  });

  it('preserves custom user PixoScript outside marker blocks on re-compile and removal', () => {
    const customSetup = "-- My custom header\nlocal greeting = 'hello'\n";
    const first = compileMechanicPresetsToPxs({
      modeName: 'explore',
      enabledIds: ['stamina_dodge'],
      paramsById: getAllDefaultPresetParams(),
      existingSetup: customSetup,
    });
    expect(first.setup).toContain('-- My custom header');
    expect(first.setup).toContain("local greeting = 'hello'");
    expect(first.setup).toContain(MECHANICS_BEGIN_MARKER);

    const updated = compileMechanicPresetsToPxs({
      modeName: 'explore',
      enabledIds: ['detective_noir'],
      paramsById: getAllDefaultPresetParams(),
      existingSetup: first.setup,
    });
    expect(updated.setup).toContain("local greeting = 'hello'");
    expect(updated.setup).toContain('detective');
    expect(updated.setup).not.toContain('stamina');

    const cleared = compileMechanicPresetsToPxs({
      modeName: 'explore',
      enabledIds: [],
      paramsById: getAllDefaultPresetParams(),
      existingSetup: updated.setup,
    });
    expect(cleared.setup).toContain("local greeting = 'hello'");
    expect(cleared.setup).not.toContain(MECHANICS_BEGIN_MARKER);
  });
});
