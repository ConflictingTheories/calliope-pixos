import { describe, it, expect } from 'vitest';
import {
  LIFECYCLE_STAGES,
  MODE_BLUEPRINTS,
  MODE_SNIPPETS,
} from '../../tools/mode-editor/modeBlueprints.js';
import { lintPixoScript } from '../../tools/script-editor/pixoscriptLint.js';

describe('modeBlueprints', () => {
  it('defines setup, update, and teardown lifecycle stages', () => {
    const keys = LIFECYCLE_STAGES.map(s => s.key);
    expect(keys).toEqual(['setup', 'update', 'teardown']);
    for (const stage of LIFECYCLE_STAGES) {
      expect(stage.summary.length).toBeGreaterThan(10);
      expect(stage.examples.length).toBeGreaterThan(5);
    }
  });

  it('provides 9 complete genre blueprints including Start Menu with .pxa save loading', () => {
    const ids = MODE_BLUEPRINTS.map(bp => bp.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'title',
        'explore',
        'battle',
        'tactics',
        'action',
        'platformer',
        'puzzle',
        'visual-novel',
        'movie',
      ])
    );

    for (const bp of MODE_BLUEPRINTS) {
      expect(bp.label).toBeTruthy();
      expect(bp.setup).toContain(`pixos.register_mode('${bp.id}'`);
      expect(bp.setup.trim().length).toBeGreaterThan(20);
      expect(bp.update.trim().length).toBeGreaterThan(20);
      expect(bp.teardown.trim().length).toBeGreaterThan(10);
    }

    const titleBp = MODE_BLUEPRINTS.find(bp => bp.id === 'title');
    expect(titleBp.setup).toMatch(/pxa/i);
    expect(titleBp.update).toMatch(/New Game|Continue|Options/i);
  });

  it('uses only canonical pixos.* APIs across all blueprints and snippets (zero pxs/unknown-api)', () => {
    for (const bp of MODE_BLUEPRINTS) {
      for (const stage of ['setup', 'update', 'teardown']) {
        const diags = lintPixoScript(bp[stage]);
        const unknown = diags.filter(d => d.code === 'pxs/unknown-api');
        expect(unknown, `${bp.id}.${stage}`).toEqual([]);
        const syntaxErrors = diags.filter(d => d.severity === 'error');
        expect(syntaxErrors, `${bp.id}.${stage} syntax`).toEqual([]);
      }
    }

    for (const sn of MODE_SNIPPETS) {
      const diags = lintPixoScript(sn.code);
      const unknown = diags.filter(d => d.code === 'pxs/unknown-api');
      expect(unknown, `snippet:${sn.id}`).toEqual([]);
      const syntaxErrors = diags.filter(d => d.severity === 'error');
      expect(syntaxErrors, `snippet:${sn.id} syntax`).toEqual([]);
    }
  });

  it('provides quick-insert snippets targeting valid lifecycle tabs', () => {
    expect(MODE_SNIPPETS.length).toBeGreaterThanOrEqual(4);
    for (const sn of MODE_SNIPPETS) {
      expect(['setup', 'update', 'teardown']).toContain(sn.target);
      expect(sn.code.trim().length).toBeGreaterThan(10);
    }
  });
});
