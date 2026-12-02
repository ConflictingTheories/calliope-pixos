// @vitest-environment node
import { describe, expect, it } from 'vitest';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';

describe('PxcPlayer', () => {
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
});
