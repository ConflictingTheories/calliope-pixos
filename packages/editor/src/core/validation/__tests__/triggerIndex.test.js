import { describe, it, expect } from 'vitest';
import { scanProjectTriggers } from '../triggerIndex.js';

describe('M2-05: Project-Wide Trigger & Reference Scanner', () => {
  it('indexes wired scripts and cutscenes across maps and flags broken paths', async () => {
    const files = new Map([
      [
        'maps/town/map.json',
        JSON.stringify({
          selectTrigger: 'tile/inspect',
          scripts: [{ id: 'init', trigger: 'zone/town_load' }],
          sprites: [
            {
              id: 'blacksmith',
              type: 'npc',
              scripts: {
                onInteract: 'scripts/blacksmith.pxs',
                onStep: 'triggers/missing_step.pxs',
              },
              cutscene: 'cutscenes/intro.pxc',
            },
          ],
          objects: [
            {
              id: 'chest_1',
              type: 'chest',
              selectTrigger: 'triggers/open_chest.pxs',
            },
          ],
        }),
      ],
      ['triggers/tile/inspect.pxs', '-- ok'],
      ['triggers/zone/town_load.pxs', '-- ok'],
      ['scripts/blacksmith.pxs', '-- ok'],
      ['cutscenes/intro.pxc', '# intro'],
    ]);

    const refs = await scanProjectTriggers(files);
    expect(refs.length).toBe(6);

    const broken = refs.filter(r => r.broken);
    const valid = refs.filter(r => !r.broken);
    expect(valid.length).toBe(4);
    expect(broken.length).toBe(2);
    expect(broken.map(b => b.ref).sort()).toEqual([
      'triggers/missing_step.pxs',
      'triggers/open_chest.pxs',
    ]);
    expect(refs.find(r => r.hook === 'cutscene')?.kind).toBe('cutscene');
  });
});
