/**
 * First-cartridge creator quest.
 *
 * Progress is derived from real product events (a map tab opened, a document
 * changed, a playtest started, an NPC created, a portal linked, an export
 * completed), never from self-attested checkboxes. Persisted so an interrupted
 * session can resume, and instrumented with time-to-first-export timestamps.
 */

export const QUEST_KEY = 'pixospritz_first_cartridge_v1';
export const TARGET_PROMISE_MINUTES = 30;

export const QUEST_STAGES = [
  { id: 1, title: 'Stage 1 · Zero-Code World & Playtest' },
  { id: 2, title: 'Stage 2 · Low-Code NPCs & Portals' },
  { id: 3, title: 'Stage 3 · Polish & Publish' },
];

export const QUEST_STEPS = [
  {
    id: 'openedMap',
    stage: 1,
    label: 'Open a zone',
    hint: 'Pick a map from the Assets panel.',
  },
  {
    id: 'changed',
    stage: 1,
    label: 'Edit a tile or script',
    hint: 'Paint a tile or change a line of dialogue.',
  },
  { id: 'tested', stage: 1, label: 'Playtest your change', hint: 'Press Ctrl+T to play the zone.' },
  {
    id: 'addedNpc',
    stage: 2,
    label: 'Add an NPC',
    hint: 'Create a character with a talk script or Visual Event.',
  },
  {
    id: 'linkedPortal',
    stage: 2,
    label: 'Connect a portal',
    hint: 'Link two rooms with a portal.',
  },
  { id: 'exported', stage: 3, label: 'Export your cartridge', hint: 'Ship a .pxz you can share.' },
];

/**
 * Executes empty quest.
 * @returns {Record<string, any>}
 */
export function emptyQuest() {
  return {
    openedMap: false,
    changed: false,
    tested: false,
    addedNpc: false,
    linkedPortal: false,
    exported: false,
    startedAt: null,
    completedAt: null,
    dismissed: false,
  };
}

/**
 * Loads quest.
 * @returns {Record<string, any>}
 */
export function loadQuest() {
  try {
    const saved = JSON.parse(localStorage.getItem(QUEST_KEY) || '{}');
    return { ...emptyQuest(), ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch {
    return emptyQuest();
  }
}

/**
 * Saves quest.
 * @param {*} quest - Quest.
 */
export function saveQuest(quest) {
  try {
    localStorage.setItem(QUEST_KEY, JSON.stringify(quest));
  } catch {
    /* storage may be unavailable */
  }
}

/**
 * Executes advance quest.
 * @param {*} quest - Quest.
 * @param {number} step - Step.
 * @param {*} [now] - Now.
 * @returns {{ step: boolean, startedAt: any, completedAt: null }}
 */
export function advanceQuest(quest, step, now = Date.now()) {
  if (!step || quest[step] || !QUEST_STEPS.some(s => s.id === step)) return quest;
  const startedAt = Number.isFinite(quest.startedAt) ? quest.startedAt : now;
  const completedAt = step === 'exported' ? now : (quest.completedAt ?? null);
  const next = { ...quest, [step]: true, startedAt, completedAt };
  saveQuest(next);
  return next;
}

/**
 * Executes quest progress.
 * @param {*} quest - Quest.
 * @returns {number}
 */
export function questProgress(quest) {
  return QUEST_STEPS.filter(step => quest[step.id]).length;
}

/**
 * Executes time to first export ms.
 * @param {*} quest - Quest.
 * @returns {number|null}
 */
export function timeToFirstExportMs(quest) {
  if (
    !quest?.exported ||
    !Number.isFinite(quest.startedAt) ||
    !Number.isFinite(quest.completedAt)
  ) {
    return null;
  }
  return Math.max(0, quest.completedAt - quest.startedAt);
}

/**
 * Formats quest duration.
 * @param {number} ms - Ms.
 * @returns {string|null}
 */
export function formatQuestDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return null;
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${Math.max(1, totalSec)}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${mins}m`;
}

/**
 * Checks whether under target promise.
 * @param {*} quest - Quest.
 * @param {number} [targetMinutes] - Target minutes.
 * @returns {boolean}
 */
export function isUnderTargetPromise(quest, targetMinutes = TARGET_PROMISE_MINUTES) {
  const ms = timeToFirstExportMs(quest);
  return ms !== null && ms <= targetMinutes * 60 * 1000;
}
