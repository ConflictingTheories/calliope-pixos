import { describe, it, expect } from 'vitest';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import { parsePxcToVisualEvents, serializeVisualEventsToPxc } from '../pxcAdapter.js';
import { buildFlow } from '../../FlowView.jsx';

const FULL_FEATURE_SCRIPT = `# Opening scene
@live3d on
@char HERO sprite=characters/hero
@backdrop textures/courtyard.png [fadeIn=500]
@music audio/haven_theme.ogg [loop=true]
@sfx audio/chime.ogg
@transition iris_in [duration=450]
@camera zoom target=9.5,9.5,0.5 [distance=11,pitch=22,duration=400]
@vfx mana_ring [target=avatar]
@hitstop 120
@timescale 0.5 [duration=600]
HERO: [expression=smile,position=left] Welcome to Emberfall Haven!
*WITCH: [expression=shocked]
"""
Wait — the beacons are lit!
Every tower across the ridge is glowing.
"""
wait 800
waitInput
? Follow the light -> follow_branch
? Stay in town -> stay_branch
@label follow_branch
@sprite hero walk 10 13 [duration=550]
@goto end_scene
@label stay_branch
HERO: We should prepare first.
@label end_scene
@camera reset [duration=350]
@end
`;

describe('pxcAdapter canonical SpritzCut round-trip (ED-06)', () => {
  it('parses via canonical PxcParser and preserves AST metadata', () => {
    const visual = parsePxcToVisualEvents(FULL_FEATURE_SCRIPT);
    expect(visual[0]).toEqual({ type: 'comment', content: '# Opening scene' });

    const cameraEvent = visual.find(ev => ev.ast?.type === 'camera' && ev.ast?.subcmd === 'zoom');
    expect(cameraEvent).toBeDefined();
    expect(cameraEvent.ast.args.target).toBe('9.5,9.5,0.5');

    const choiceEvent = visual.find(ev => ev.ast?.type === 'choice');
    expect(choiceEvent).toBeDefined();
    expect(choiceEvent.ast.options).toHaveLength(2);
    expect(choiceEvent.ast.options[0].label).toBe('follow_branch');

    const cutinEvent = visual.find(ev => ev.type === 'cutin');
    expect(cutinEvent).toBeDefined();
    expect(cutinEvent.speaker).toBe('WITCH');
    expect(cutinEvent.content).toContain('Wait — the beacons are lit!');
    expect(cutinEvent.content).toContain('Every tower across the ridge is glowing.');
  });

  it('round-trips every directive losslessly through canonical PxcParser', () => {
    const visual = parsePxcToVisualEvents(FULL_FEATURE_SCRIPT);
    const serialized = serializeVisualEventsToPxc(visual);

    const originalAst = parsePxcScript(FULL_FEATURE_SCRIPT);
    const roundTrippedAst = parsePxcScript(serialized);

    expect(roundTrippedAst).toEqual(originalAst);
    // Comment survives serialization
    expect(serialized).toContain('# Opening scene');
  });

  it('feeds canonical PxcParser labels, gotos, and choices into FlowView', () => {
    const visual = parsePxcToVisualEvents(FULL_FEATURE_SCRIPT);
    const flow = buildFlow(visual);

    expect(flow.missingCount).toBe(0);
    expect(flow.branchCount).toBe(3); // 2 choice targets + 1 goto target
    expect(flow.nodes.some(n => n.kind === 'choice')).toBe(true);
    expect(flow.nodes.filter(n => n.kind === 'label')).toHaveLength(3);
  });

  it('serializes SpritzCut 2.0 atmosphere, fog, bloom, focal, skybox, light, text, and control AST nodes without raw source', () => {
    const script = [
      '@atmosphere astral [sunIntensity=0.8]',
      '@fog off',
      '@bloom [intensity=0.7,threshold=0.6]',
      '@focal [focusY=0.45,blurAmount=1.4]',
      '@skybox sunset',
      '@light add lantern [intensity=1.2]',
      '@text Chapter One',
      '@if flag_intro',
      '@endif',
    ].join('\n');

    const astNodes = parsePxcScript(script);
    const syntheticEvents = astNodes.map(ast => ({ type: 'action', ast }));
    const serialized = serializeVisualEventsToPxc(syntheticEvents);
    const reparsed = parsePxcScript(serialized);

    expect(reparsed).toEqual(astNodes);
  });
});
