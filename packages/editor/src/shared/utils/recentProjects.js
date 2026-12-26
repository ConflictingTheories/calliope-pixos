/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

const STORAGE_KEY = 'pixospritz_recent_projects_v1';
const MAX_RECENT = 5;

/**
 * Loads recently opened or created projects from localStorage.
 * @returns {Array<{ id: string, title: string, kind: 'demo'|'template'|'file'|'folder', refId?: string, formatMode?: string, updatedAt: number }>}
 */
export function loadRecentProjects() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(item => item && typeof item.id === 'string' && typeof item.title === 'string')
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

/**
 * Records a project in the recent projects list (most recent first, deduplicated by id).
 * When a generic `file` manifest load matches an existing `demo` or `template` entry
 * with the same title, preserves the richer `demo`/`template` entry so opening a demo
 * or template never produces duplicate chips.
 * @param {{ id: string, title: string, kind?: 'demo'|'template'|'file'|'folder', refId?: string, formatMode?: string }} entry
 * @returns {Array<object>}
 */
export function recordRecentProject(entry) {
  if (!entry || !entry.id || !entry.title) return loadRecentProjects();
  const title = String(entry.title).trim() || 'Untitled Project';
  const kind = entry.kind || 'file';
  const existing = loadRecentProjects();

  const matchingRich =
    kind === 'file'
      ? existing.find(
          item =>
            (item.kind === 'demo' || item.kind === 'template') &&
            item.title.toLowerCase() === title.toLowerCase()
        )
      : null;

  const normalized = matchingRich
    ? { ...matchingRich, updatedAt: Date.now() }
    : {
        id: String(entry.id),
        title,
        kind,
        refId: entry.refId ? String(entry.refId) : undefined,
        formatMode: entry.formatMode ? String(entry.formatMode) : undefined,
        updatedAt: Date.now(),
      };

  const next = [
    normalized,
    ...existing.filter(item => item.id !== normalized.id && item.id !== String(entry.id)),
  ].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage may be unavailable or full */
  }
  return next;
}

/**
 * Clears all stored recent projects.
 */
export function clearRecentProjects() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
