/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  advanceQuest,
  emptyQuest,
  formatQuestDuration,
  isUnderTargetPromise,
  loadQuest,
  QUEST_KEY,
  questProgress,
  saveQuest,
  timeToFirstExportMs,
} from '../quest.js';

describe('first-cartridge quest', () => {
  beforeEach(() => localStorage.clear());

  it('starts empty', () => {
    expect(loadQuest()).toEqual(emptyQuest());
    expect(questProgress(emptyQuest())).toBe(0);
    expect(timeToFirstExportMs(emptyQuest())).toBeNull();
  });

  it('advances only real, known steps, records timestamps, and persists them', () => {
    const t0 = 1_700_000_000_000;
    const first = advanceQuest(emptyQuest(), 'openedMap', t0);
    expect(first.openedMap).toBe(true);
    expect(first.startedAt).toBe(t0);
    expect(questProgress(first)).toBe(1);
    expect(JSON.parse(localStorage.getItem(QUEST_KEY))).toMatchObject({
      openedMap: true,
      startedAt: t0,
    });

    expect(advanceQuest(first, 'openedMap', t0 + 1000)).toBe(first);
    expect(advanceQuest(first, 'not-a-step', t0 + 1000)).toBe(first);

    const withNpc = advanceQuest(first, 'addedNpc', t0 + 60_000);
    expect(withNpc.addedNpc).toBe(true);
    expect(withNpc.startedAt).toBe(t0);

    const withPortal = advanceQuest(withNpc, 'linkedPortal', t0 + 120_000);
    expect(withPortal.linkedPortal).toBe(true);

    const shipped = advanceQuest(withPortal, 'exported', t0 + 372_000);
    expect(shipped.completedAt).toBe(t0 + 372_000);
    expect(timeToFirstExportMs(shipped)).toBe(372_000);
    expect(formatQuestDuration(372_000)).toBe('6m 12s');
    expect(isUnderTargetPromise(shipped)).toBe(true);
    expect(isUnderTargetPromise({ ...shipped, completedAt: t0 + 35 * 60_000 })).toBe(false);
  });

  it('loads a partial saved quest without losing defaults', () => {
    saveQuest({ exported: true, dismissed: true });
    expect(loadQuest()).toMatchObject({
      openedMap: false,
      changed: false,
      tested: false,
      addedNpc: false,
      linkedPortal: false,
      exported: true,
      dismissed: true,
    });
  });
});
