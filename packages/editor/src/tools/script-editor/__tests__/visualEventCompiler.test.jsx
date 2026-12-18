/** @vitest-environment jsdom */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  compileEventSheetToPxs,
  parseEventSheetFromPxs,
  createDefaultRule,
  VISUAL_EVENT_TEMPLATES,
} from '../visualEventCompiler.js';
import VisualEventBuilder from '../VisualEventBuilder.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BINDINGS_DIR = path.resolve(
  __dirname,
  '../../../../../core-js/src/engine/scripting/bindings'
);

afterEach(() => {
  cleanup();
});

describe('Visual Trigger & Event Builder (Audit 6.2)', () => {
  it('compiles all conditions and actions to real snake_case core-js bindings and round-trips cleanly', () => {
    const rules = [
      {
        id: 'r1',
        name: 'Locked Gate',
        condition: { type: 'flag_truthy', flag: 'has_key', value: true },
        actions: [
          { type: 'dialogue', speaker: 'Guard', text: 'The "iron" gate opens\\now!' },
          { type: 'play_vfx', preset: 'arcane_ring', count: 32 },
          { type: 'play_sfx', src: 'audio/sfx/door.ogg' },
          {
            type: 'transition_zone',
            zoneId: 'crypt',
            effect: 'iris',
            duration: 600,
            x: 4,
            y: 6,
            z: 0,
          },
        ],
        elseActions: [
          { type: 'show_banner', text: 'Locked!', color: '#ef4444', durationMs: 1200 },
          { type: 'set_flag', flag: 'tried_gate', value: true },
        ],
      },
      {
        id: 'r2',
        name: 'Wave Milestone',
        condition: { type: 'flag_gte', flag: 'crystals', value: 2 },
        actions: [
          { type: 'play_cutscene', path: 'cutscenes/victory.pxc' },
          { type: 'give_item', itemId: 'crystal_shard' },
        ],
        elseActions: [],
      },
      {
        id: 'r3',
        name: 'Unconditional',
        condition: { type: 'always' },
        actions: [{ type: 'set_flag', flag: 'visited', value: true }],
        elseActions: [],
      },
    ];

    const compiled = compileEventSheetToPxs(rules);
    expect(compiled).toContain('if pixos.get_flag("has_key") then');
    expect(compiled).toContain('pixos.show_dialogue("Guard", "The \\"iron\\" gate opens\\\\now!")');
    expect(compiled).toContain('pixos.play_pixel_vfx("arcane_ring", { count = 32 })');
    expect(compiled).toContain('pixos.play_sfx("audio/sfx/door.ogg")');
    expect(compiled).toContain(
      'pixos.transition_zone("crypt", "iris", 600, { x = 4, y = 6, z = 0 })'
    );
    expect(compiled).toContain('else');
    expect(compiled).toContain('pixos.show_banner("Locked!", "#ef4444", 1200)');
    expect(compiled).toContain('pixos.set_flag("tried_gate", true)');
    expect(compiled).toContain('(tonumber(pixos.get_flag("crystals")) or 0) >= 2');
    expect(compiled).toContain('pixos.play_cutscene("cutscenes/victory.pxc")');
    expect(compiled).toContain('pixos.add_item("crystal_shard")');

    // Every emitted pixos.<fn> must exist in core-js bindings
    const bindingsText = fs
      .readdirSync(BINDINGS_DIR)
      .filter(f => f.endsWith('.js'))
      .map(f => fs.readFileSync(path.join(BINDINGS_DIR, f), 'utf8'))
      .join('\n');
    const calls = [...compiled.matchAll(/pixos\.([a-zA-Z0-9_]+)\s*\(/g)].map(m => m[1]);
    for (const fnName of calls) {
      expect(bindingsText).toMatch(new RegExp(`\\b${fnName}\\s*(?::|,|\\(|=)`));
    }

    // Lossless round-trip
    const parsed = parseEventSheetFromPxs(compiled);
    expect(parsed).toEqual(rules);
    expect(parseEventSheetFromPxs('-- hand-written lua\npixos.set_flag("a", true)')).toBeNull();
  });

  it('renders VisualEventBuilder and emits compiled .pxs when adding or editing rules', () => {
    const onChangeCode = vi.fn();
    render(<VisualEventBuilder content="" onChangeCode={onChangeCode} />);

    fireEvent.click(screen.getByRole('button', { name: /\+ Add Rule/i }));
    expect(onChangeCode).toHaveBeenCalledTimes(1);
    const emitted = onChangeCode.mock.calls[0][0];
    expect(emitted).toContain('pixos.get_flag("lantern_lit")');
    expect(emitted).toContain('pixos.show_dialogue("Keeper", "Welcome to the courtyard!")');

    // Re-render with compiled content and add an action
    onChangeCode.mockClear();
    const initial = compileEventSheetToPxs([createDefaultRule('rule-1')]);
    render(<VisualEventBuilder content={initial} onChangeCode={onChangeCode} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ Action/i }));
    expect(onChangeCode).toHaveBeenCalledTimes(1);
    const parsed = parseEventSheetFromPxs(onChangeCode.mock.calls[0][0]);
    expect(parsed[0].actions).toHaveLength(2);
  });

  it('provides 1-click RPG starter templates (Locked Door, Treasure Chest, Quest NPC)', () => {
    expect(VISUAL_EVENT_TEMPLATES.map(t => t.id)).toEqual([
      'locked_door',
      'treasure_chest',
      'quest_npc',
    ]);
    const onChangeCode = vi.fn();
    render(<VisualEventBuilder content="" onChangeCode={onChangeCode} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ Treasure Chest/i }));
    expect(onChangeCode).toHaveBeenCalledTimes(1);
    const emitted = onChangeCode.mock.calls[0][0];
    expect(emitted).toContain('pixos.add_item("potion")');
    expect(emitted).toContain('pixos.set_flag("chest_opened", true)');
  });
});
