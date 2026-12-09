/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest';
import { buildFlow } from '../../FlowView.jsx';

describe('cutscene FlowView model', () => {
  it('groups dialogue runs and resolves branch targets', () => {
    const { nodes, branchCount, missingCount } = buildFlow([
      { type: 'dialogue', speaker: 'A', content: 'One' },
      { type: 'dialogue', speaker: 'B', content: 'Two' },
      { type: 'action', command: '@choice "Go" -> yes | "Stop" -> nowhere' },
      { type: 'action', command: '@label yes' },
      { type: 'dialogue', speaker: 'A', content: 'Yes!' },
    ]);

    expect(nodes[0]).toMatchObject({ kind: 'dialogue', count: 2 });
    const choice = nodes.find(n => n.kind === 'choice');
    expect(choice.resolved).toEqual([
      { name: 'yes', nodeId: expect.any(String) },
      { name: 'nowhere', nodeId: null },
    ]);
    expect(branchCount).toBe(2);
    expect(missingCount).toBe(1);
  });

  it('marks nodes skipped by a goto as unreachable', () => {
    const { nodes, unreachableCount } = buildFlow([
      { type: 'action', command: '@goto end' },
      { type: 'dialogue', speaker: 'A', content: 'skipped' },
      { type: 'action', command: '@label end' },
    ]);

    expect(nodes[1].unreachable).toBe(true);
    expect(unreachableCount).toBe(1);
  });

  it('keeps a plain linear cutscene fully reachable', () => {
    const { nodes, unreachableCount } = buildFlow([
      { type: 'dialogue', speaker: 'A', content: 'Hello' },
      { type: 'wait', command: 'wait 500' },
      { type: 'action', command: '@backdrop none' },
    ]);

    expect(nodes).toHaveLength(3);
    expect(unreachableCount).toBe(0);
  });
});
