/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it } from 'vitest';
import { clearRecentProjects, loadRecentProjects, recordRecentProject } from '../recentProjects.js';

describe('recentProjects persistence', () => {
  beforeEach(() => {
    clearRecentProjects();
  });

  it('records, deduplicates, and caps recent projects at 5 entries', () => {
    for (let i = 1; i <= 7; i++) {
      recordRecentProject({ id: `file:p${i}`, title: `Project ${i}`, kind: 'file' });
    }
    const items = loadRecentProjects();
    expect(items).toHaveLength(5);
    expect(items.map(i => i.title)).toEqual([
      'Project 7',
      'Project 6',
      'Project 5',
      'Project 4',
      'Project 3',
    ]);
  });

  it('preserves richer demo/template entries when manifest.json later records a file entry with the same title', () => {
    recordRecentProject({
      id: 'demo:emberfall-haven',
      title: 'Emberfall Haven',
      kind: 'demo',
      refId: 'emberfall-haven',
    });
    recordRecentProject({
      id: 'file:Emberfall Haven',
      title: 'Emberfall Haven',
      kind: 'file',
    });
    const items = loadRecentProjects();
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('demo');
    expect(items[0].refId).toBe('emberfall-haven');
  });

  it('clears all stored recent projects', () => {
    recordRecentProject({ id: 'template:blank', title: 'Blank', kind: 'template', refId: 'blank' });
    expect(loadRecentProjects()).toHaveLength(1);
    clearRecentProjects();
    expect(loadRecentProjects()).toEqual([]);
  });
});
