import { describe, expect, it } from 'vitest';
import { POCKET_PROFILE_SPEC, validatePocketProfile } from '../src/pocket-profile.js';

describe('Pixospritz Pocket Profile (RG353V / ARM64)', () => {
  it('defines strict RG353V hardware constraints', () => {
    expect(POCKET_PROFILE_SPEC.profileId).toBe('pixospritz-pocket-v1');
    expect(POCKET_PROFILE_SPEC.display).toEqual({
      width: 640,
      height: 480,
      aspectRatio: '4:3',
      integerScaling: true,
    });
    expect(POCKET_PROFILE_SPEC.memoryBudgetMb).toBe(128);
    expect(POCKET_PROFILE_SPEC.shaderSubset).toBe('gles-3.0');
    expect(POCKET_PROFILE_SPEC.inputMode).toBe('gamepad-only');
    expect(POCKET_PROFILE_SPEC.scriptingRuntime).toBe('pixoscript-lua-5.4');
    expect(POCKET_PROFILE_SPEC.allowCustomJsEscapes).toBe(false);
  });

  it('marks a clean PixoScript cartridge as Pocket Ready', () => {
    const res = validatePocketProfile({
      'manifest.json': { title: 'Pocket Quest', settings: { resolution: [640, 480] } },
      'modes/explore/setup.pxs':
        'pixos.register_mode("explore", { setup = function() return {} end })',
      'textures/tiles.ktx2': new Uint8Array(1024),
    });
    expect(res.ready).toBe(true);
    expect(res.badge).toBe('Pocket Ready ✓');
    expect(res.issues).toEqual([]);
  });

  it('flags JS files, JS host escapes, mouse-only input, and unsupported textures', () => {
    const res = validatePocketProfile({
      'manifest.json': { title: 'Desktop Only', inputMode: 'mouse-only' },
      'scripts/hack.js': 'console.log(1);',
      'scripts/bad.pxs': 'window.alert("nope")',
      'textures/bg.webp': new Uint8Array(512),
      'shaders/fancy.frag': '#version 450\nvoid main() {}',
    });
    expect(res.ready).toBe(false);
    expect(res.badge).toBe('Pocket Incompatible');
    const codes = res.issues.map(i => i.code);
    expect(codes).toContain('POCKET_JS_FILE');
    expect(codes).toContain('POCKET_JS_ESCAPE');
    expect(codes).toContain('POCKET_TEXTURE_FORMAT');
    expect(codes).toContain('POCKET_SHADER_UNSUPPORTED');
    expect(codes).toContain('POCKET_INPUT_GAMEPAD');
  });
});
