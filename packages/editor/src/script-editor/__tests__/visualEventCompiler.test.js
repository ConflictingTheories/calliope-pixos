import { describe, it, expect } from 'vitest';
import {
  EVENT_ACTIONS,
  EVENT_CONDITIONS,
  createDefaultAction,
  compileEventSheetToPxs,
} from '../visualEventCompiler.js';
import { lintPixoScript } from '../pixoscript-lint.js';

describe('visualEventCompiler API & lint parity', () => {
  it('compiles all 9 condition types and 24 action types with zero lint errors or warnings', () => {
    const rules = [
      {
        id: 'ev_all_actions',
        name: 'All Actions',
        condition: { type: 'flag_truthy', flag: 'quest_started', value: true },
        actions: EVENT_ACTIONS.map(a => createDefaultAction(a.id)),
      },
      ...EVENT_CONDITIONS.map((c, idx) => ({
        id: `ev_cond_${idx}`,
        name: c.label,
        condition: { type: c.id, flag: 'hero', value: c.id === 'has_status' ? 'poison' : 5 },
        actions: [createDefaultAction('toast')],
      })),
    ];

    const source = compileEventSheetToPxs(rules);
    expect(source).toContain('pixos.open_menu');
    expect(source).not.toContain('pixos.show_menu');
    expect(source).toContain('pixos.hit_stop');
    expect(source).toContain('pixos.set_time_scale');
    expect(source).toContain('pixos.has_status');
    expect(source).toContain('pixos.has_item');
    expect(source).toContain('pixos.get_state');

    const diagnostics = lintPixoScript(source);
    expect(diagnostics).toEqual([]);
  });
});
