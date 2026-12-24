/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { DEFAULT_HUD_THEME } from '@pixospritz/ui/runtime';
import { slugify } from '../../shared/utils/slugify.js';

export const BLANK_MENU = () => ({
  title: 'Main Menu',
  items: [
    { id: 'new-game', label: 'New Game', action: 'new_game' },
    { id: 'continue', label: 'Continue', action: 'continue' },
    { id: 'settings', label: 'Settings', action: 'open_settings' },
  ],
});

export const ENGINE_ACTIONS = [
  { value: 'new_game', label: 'New Game (new_game)' },
  { value: 'continue', label: 'Continue (continue)' },
  { value: 'open_settings', label: 'Open Settings (open_settings)' },
  { value: 'close_menu', label: 'Close Menu (close_menu)' },
  { value: 'resume', label: 'Resume (resume)' },
  { value: 'save_game', label: 'Save Game (save_game)' },
  { value: 'load_game', label: 'Load Game (load_game)' },
  { value: 'load_map', label: 'Load Map (load_map)' },
  { value: 'open_menu', label: 'Open Submenu (open_menu)' },
  { value: 'script:scripts/on_menu.pxs', label: 'Run PixoScript (script:…)' },
  { value: 'cutscene:cutscenes/intro.pxc', label: 'Play Cutscene (cutscene:…)' },
  { value: 'quit', label: 'Quit Game (quit)' },
];

export const SLUG = value => slugify(value, { separator: '-', fallback: 'item' });

export const DEFAULT_UI_THEME = { ...DEFAULT_HUD_THEME };

export function sanitizeMenuMeta(menu) {
  const meta = {};
  if (menu?.id && typeof menu.id === 'string') meta.id = menu.id;
  if (menu && typeof menu.transparent === 'boolean') meta.transparent = menu.transparent;
  if (menu && Number.isFinite(menu.z)) meta.z = menu.z;
  return meta;
}

export function sanitizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item, index) => ({
    id: item?.id || `item-${index + 1}`,
    label: item?.label || '',
    action: item?.action || '',
    ...(item?.enabled === false ? { enabled: false } : {}),
    ...(item?._zoneMeta ? { _zoneMeta: item._zoneMeta } : {}),
  }));
}

export function normalizeMenusDocument(raw) {
  if (!raw || typeof raw !== 'object') return { menus: { 'main-menu': BLANK_MENU() } };
  if (raw.menus && !Array.isArray(raw.menus) && typeof raw.menus === 'object') {
    const menus = {};
    for (const [id, menu] of Object.entries(raw.menus)) {
      menus[id] = {
        title: menu?.title || id,
        items: sanitizeItems(menu?.items),
        ...sanitizeMenuMeta(menu),
      };
    }
    return { menus: Object.keys(menus).length ? menus : { 'main-menu': BLANK_MENU() } };
  }
  if (Array.isArray(raw.menus)) {
    const menus = {};
    raw.menus.forEach((menu, index) => {
      const id = menu?.id || `menu-${index + 1}`;
      menus[id] = {
        title: menu?.title || id,
        items: sanitizeItems(menu?.items),
        ...sanitizeMenuMeta(menu),
      };
    });
    return { menus: Object.keys(menus).length ? menus : { 'main-menu': BLANK_MENU() } };
  }
  const entries = Object.entries(raw).filter(
    ([, val]) => val && typeof val === 'object' && ('text' in val || 'x' in val || 'trigger' in val)
  );
  if (entries.length > 0) {
    return {
      isZoneMenu: true,
      menus: {
        'zone-menu': {
          title: raw.start?.text || 'Zone Menu',
          items: entries.map(([id, section]) => ({
            id,
            label: section.text || id,
            action: typeof section.trigger === 'string' ? section.trigger : '',
            _zoneMeta: section,
          })),
        },
      },
    };
  }
  return { menus: { 'main-menu': BLANK_MENU() } };
}

export function uniqueItemId(items, base) {
  let id = base;
  let n = 1;
  const ids = new Set(items.map(item => item.id));
  while (ids.has(id)) id = `${base}-${++n}`;
  return id;
}
