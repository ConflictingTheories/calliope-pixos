/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  advanceQuest,
  emptyQuest,
  loadQuest,
  QUEST_KEY,
  questProgress,
  saveQuest,
} from '../quest.js';

describe('first-cartridge quest', () => {
  beforeEach(() => localStorage.clear());

  it('starts empty', () => {
    expect(loadQuest()).toEqual(emptyQuest());
    expect(questProgress(emptyQuest())).toBe(0);
  });

  it('advances only real, known steps and persists them', () => {
    const first = advanceQuest(emptyQuest(), 'openedMap');
    expect(first.openedMap).toBe(true);
    expect(questProgress(first)).toBe(1);
    expect(JSON.parse(localStorage.getItem(QUEST_KEY))).toMatchObject({ openedMap: true });

    expect(advanceQuest(first, 'openedMap')).toBe(first);
    expect(advanceQuest(first, 'not-a-step')).toBe(first);
    expect(advanceQuest(first, 'tested').tested).toBe(true);
  });

  it('loads a partial saved quest without losing defaults', () => {
    saveQuest({ exported: true, dismissed: true });
    expect(loadQuest()).toMatchObject({
      openedMap: false,
      changed: false,
      tested: false,
      exported: true,
      dismissed: true,
    });
  });
});
