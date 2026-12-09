/**
 * First-cartridge creator quest.
 *
 * Progress is derived from real product events (a map tab opened, a document
 * changed, a playtest started, an export completed), never from self-attested
 * checkboxes. Persisted so an interrupted session can resume.
 */

export const QUEST_KEY = 'pixospritz_first_cartridge_v1';

export const QUEST_STEPS = [
  { id: 'openedMap', label: 'Open a zone', hint: 'Pick a map from the Assets panel.' },
  { id: 'changed', label: 'Change something', hint: 'Paint a tile, move an NPC, edit a line.' },
  { id: 'tested', label: 'Test it', hint: 'Press Ctrl+T to play the zone.' },
  { id: 'exported', label: 'Export your world', hint: 'Ship a .pxz you can share.' },
];

export function emptyQuest() {
  return {
    openedMap: false,
    changed: false,
    tested: false,
    exported: false,
    dismissed: false,
  };
}

export function loadQuest() {
  try {
    const saved = JSON.parse(localStorage.getItem(QUEST_KEY) || '{}');
    return { ...emptyQuest(), ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch {
    return emptyQuest();
  }
}

export function saveQuest(quest) {
  try {
    localStorage.setItem(QUEST_KEY, JSON.stringify(quest));
  } catch {
    /* storage may be unavailable */
  }
}

export function advanceQuest(quest, step) {
  if (!step || quest[step] || !QUEST_STEPS.some(s => s.id === step)) return quest;
  const next = { ...quest, [step]: true };
  saveQuest(next);
  return next;
}

export function questProgress(quest) {
  return QUEST_STEPS.filter(step => quest[step.id]).length;
}
