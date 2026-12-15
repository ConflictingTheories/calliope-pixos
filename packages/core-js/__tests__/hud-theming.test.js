// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

vi.stubGlobal('FontFace', class FontFace {});
vi.stubGlobal('CanvasRenderingContext2D', class CanvasRenderingContext2D {});

const [
  {
    DEFAULT_HUD_THEME,
    DEFAULT_HUD_LAYOUT,
    HUD_THEME_PRESETS,
    HUD_THEME_PRESET_ALIASES,
    resolveHudTheme,
    resolveHudLayout,
    stripThemePresetMeta,
    themeToCssVars,
    themeToDataAttrs,
    hudLayoutToCssVars,
    hudLayoutToDataAttrs,
  },
  { default: PixoScriptInterpreter },
] = await Promise.all([
  import('../src/components/hudThemes.js'),
  import('../src/engine/scripting/PixoScriptInterpreter.js'),
]);

afterAll(() => vi.unstubAllGlobals());

describe('HUD & Menu Theming System', () => {
  it('resolves all 8 curated JRPG presets and friendly aliases cleanly without preset card bloat', () => {
    const presetIds = Object.keys(HUD_THEME_PRESETS);
    expect(presetIds).toEqual(
      expect.arrayContaining([
        'cobalt-filigree',
        'illuminated-parchment',
        'classic-crystal',
        'storybook-walnut',
        'obsidian-forge',
        'royal-velvet',
        'holo-terminal',
        'tactical-slate',
      ])
    );
    expect(presetIds.length).toBe(8);

    const schemaPath = path.resolve(__dirname, '../../specs/formats/ui-theme.schema.json');
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
    expect(schema.required).toEqual(['id', 'name']);
    expect(schema.properties.nineSlice).toBeDefined();
    expect(schema.properties.sfx).toBeDefined();

    for (const presetId of presetIds) {
      const resolved = resolveHudTheme(presetId);
      expect(resolved.preset).toBe(presetId);
      expect(resolved.frameStyle).toBeTruthy();
      expect(resolved.cornerOrnament).toBeTruthy();
      expect(resolved.headerDecoration).toBeTruthy();
      expect(resolved.bgPattern).toBeTruthy();
      expect(resolved.cursorSymbol).toBeTruthy();
      expect(resolved.panelPadding).toBeGreaterThan(0);
      expect(resolved.hpBarColor).toBeTruthy();
    }

    for (const [alias, canonical] of Object.entries(HUD_THEME_PRESET_ALIASES)) {
      expect(resolveHudTheme(alias).preset).toBe(canonical);
      expect(resolveHudTheme({ preset: alias, borderRadius: 6 }).preset).toBe(canonical);
    }

    expect(resolveHudTheme(null)).toEqual(DEFAULT_HUD_THEME);
  });

  it('merges preset defaults with custom overrides and generates CSS vars & data attrs', () => {
    const merged = resolveHudTheme({
      preset: 'illuminated-parchment',
      panelPadding: 18,
      cursorSymbol: '✦',
    });

    expect(merged.preset).toBe('illuminated-parchment');
    expect(merged.frameStyle).toBe('royal-crest');
    expect(merged.cornerOrnament).toBe('filigree');
    expect(merged.panelPadding).toBe(18);
    expect(merged.cursorSymbol).toBe('✦');

    const vars = themeToCssVars(merged);
    expect(vars['--pixos-panel-surface']).toContain('linear-gradient(');
    expect(vars['--pixos-panel-padding']).toBe('18px');
    expect(vars['--pixos-item-padding']).toBe(merged.itemPadding);
    expect(vars['--pixos-title-font']).toBe(merged.titleFontFamily);
    expect(vars['--pixos-ornament']).toBe(merged.ornamentColor);
    expect(vars['--pixos-hp-bar']).toBe(merged.hpBarColor);
    expect(vars['--pixos-mp-bar']).toBe(merged.mpBarColor);
    expect(vars['--pixos-cursor-symbol']).toBe("'✦ '");

    const attrs = themeToDataAttrs(merged);
    expect(attrs).toEqual({
      'data-frame': 'royal-crest',
      'data-ornament': 'filigree',
      'data-header-deco': 'flourish',
      'data-pattern': 'parchment',
      'data-portrait-style': 'smooth',
      'data-portrait-shape': 'arched',
    });
  });

  it('supports runtime theme switching via pixos.set_hud_theme and pixos.reset_hud_theme in Lua', async () => {
    const world = {};
    const engine = {
      world,
      spritz: { world, zip: {} },
    };
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    await interpreter.run("pixos.set_hud_theme('illuminated-parchment')");
    expect(world._tacticalHudState.theme).toEqual({ theme: { preset: 'illuminated-parchment' } });

    await interpreter.run("pixos.set_hud_theme({ cornerOrnament = 'leaf', panelPadding = 18 })");
    expect(world._tacticalHudState.theme).toEqual({
      theme: { cornerOrnament: 'leaf', panelPadding: 18 },
    });

    await interpreter.run('pixos.reset_hud_theme()');
    expect(world._tacticalHudState.themeReset).toEqual({});
  });

  it('resolves, clamps, and projects manifest.hud layout configs and strips preset display metadata', () => {
    const clean = stripThemePresetMeta('cobalt-filigree');
    expect(clean.preset).toBe('cobalt-filigree');
    expect(clean).not.toHaveProperty('id');
    expect(clean).not.toHaveProperty('name');
    expect(clean).not.toHaveProperty('subtitle');

    expect(resolveHudLayout(null)).toEqual(DEFAULT_HUD_LAYOUT);

    const layout = resolveHudLayout({
      scale: 3.5,
      safeAreaPadding: -8,
      dialogue: { position: 'top', showPortrait: false, maxWidth: 2000 },
      actionMenu: { position: 'bottom-right', defaultTitle: 'COMMANDS' },
      unitCards: {
        position: 'top-left',
        compact: true,
        hpLabel: 'VIT',
        spLabel: 'ARC',
        staminaLabel: 'AP',
      },
      turnOrder: { label: 'QUEUE' },
      resultsCard: { enabled: false },
      zoneThemes: { zone_02: 'obsidian-forge' },
    });

    expect(layout.scale).toBe(1.5);
    expect(layout.safeAreaPadding).toBe(0);
    expect(layout.dialogue).toEqual({
      enabled: true,
      position: 'top',
      showPortrait: false,
      showContinueHint: true,
      maxWidth: 1100,
      continueText: 'Press Enter / Space or click to continue',
    });
    expect(layout.actionMenu).toEqual({
      enabled: true,
      position: 'bottom-right',
      defaultTitle: 'COMMANDS',
    });
    expect(layout.unitCards).toMatchObject({
      enabled: true,
      position: 'top-left',
      compact: true,
      showSp: true,
      hpLabel: 'VIT',
      spLabel: 'ARC',
      staminaLabel: 'AP',
    });
    expect(layout.turnOrder.label).toBe('QUEUE');
    expect(layout.resultsCard.enabled).toBe(false);
    expect(layout.zoneThemes).toEqual({ zone_02: 'obsidian-forge' });

    expect(hudLayoutToCssVars(layout)).toEqual({
      '--pixos-hud-scale': '1.5',
      '--pixos-safe-pad': '0px',
      '--pixos-dialogue-max-w': '1100px',
    });

    expect(hudLayoutToDataAttrs(layout)).toEqual({
      'data-pos-menu': 'bottom-right',
      'data-pos-units': 'top-left',
      'data-pos-turn': 'top-left',
      'data-pos-dialogue': 'top',
      'data-pos-prompt': 'bottom-center',
      'data-pos-timer': 'top-center',
      'data-pos-controls': 'bottom-left',
      'data-units-compact': 'true',
    });
  });

  it('supports 9-slice borderImage, nineSlice insets, and cursorSprite across manifest schema and CSS vars', () => {
    const manifestSchemaPath = path.resolve(__dirname, '../../specs/formats/manifest.schema.json');
    const manifestSchema = JSON.parse(fs.readFileSync(manifestSchemaPath, 'utf8'));
    expect(manifestSchema.properties.theme.properties.borderImage).toBeDefined();
    expect(manifestSchema.properties.theme.properties.nineSlice).toBeDefined();
    expect(manifestSchema.properties.theme.properties.cursorSprite).toBeDefined();

    const custom = resolveHudTheme({
      preset: 'classic-crystal',
      borderImage: 'ui/frame_9slice.png',
      nineSlice: { top: 10, right: 12, bottom: 10, left: 12 },
      cursorSprite: 'ui/hand_cursor.png',
    });
    expect(custom.borderImage).toBe('ui/frame_9slice.png');
    expect(custom.cursorSprite).toBe('ui/hand_cursor.png');

    const vars = themeToCssVars(custom, { borderImageUrl: 'blob:frame_9slice' });
    expect(vars['--pixos-border-image']).toBe('url("blob:frame_9slice")');
    expect(vars['--pixos-nine-slice']).toBe('10 12 10 12');
    expect(vars['--pixos-nine-slice-width']).toBe('10px 12px 10px 12px');

    const attrs = themeToDataAttrs(custom);
    expect(attrs['data-has-border-image']).toBe('true');
  });
});
