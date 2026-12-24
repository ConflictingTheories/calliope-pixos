/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Menu Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2020-2026 Kyle Derby MacInnis
 *
 * A first-class, package-backed Menu editor (the engine's
 * `core/ui/MenuManager.js` renders menus from
 * `{ id, title, items: [{ id, label, action }] }`). This tool edits a
 * whole menus document — `{ menus: { [id]: menu } }` — instead of a
 * single transient object, so it fits the editor's save pipeline.
 *
 * Layout: a menu list rail, a structured item editor, and a close-to-
 * truth live preview (selection state, keyboard navigation). Tabs split
 * the item list from menu-level settings so small screens stay usable.
 * Existing data is migrated on load: a bare `{ id, title, items }` or a
 * `{ menus: [...] }` array is normalised into the canonical shape.
 */
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, List, Palette, Settings, X } from 'lucide-react';
import { Button, Input, Tabs, ToolInspectorLayout } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { useContextMenu } from '../../shared/components/ContextMenu.jsx';
import './menu-editor.css';
import {
  ENGINE_ACTIONS,
  SLUG,
  DEFAULT_UI_THEME,
  normalizeMenusDocument,
  uniqueItemId,
} from './menuDocumentModel.js';
import { MenuEditorContextMenu, MenuIdField } from './MenuEditorContextMenus.jsx';

export { normalizeMenusDocument };

import { stripThemePresetMeta } from '@pixospritz/ui/runtime';
import MenuPreviewPanel from './MenuPreviewPanel.jsx';
import ThemeControlsPanel from '../hud-editor/ThemeControlsPanel.jsx';
import '@pixospritz/ui/runtime/TacticalHudOverlay.css';

/**
 * @param {{ content: string, onSave: Function, tabId?: string, documentPath?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function MenuEditor({
  content,
  onSave,
  tabId = null,
  documentPath = null,
  theme = null,
  onSaveTheme = null,
  onOpenHudStudio = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
  const effectiveTabId = tabId || documentPath;
  const {
    current: menus,
    index: historyIndex,
    entries: historyEntries,
    canUndo,
    canRedo,
    commit: commitMenus,
    reset: resetMenus,
    undo: historyUndo,
    redo: historyRedo,
  } = useUndoHistory(null, { maxHistory: 50, debounceMs: 300 });
  const [selectedMenuId, setSelectedMenuId] = useState('');
  const [selectedItem, setSelectedItem] = useState(0);
  const [tab, setTab] = useState('items');
  const [dirty, setDirty] = useState(false);
  const [themeDraft, setThemeDraft] = useState(() => stripThemePresetMeta(theme));
  const [themeDirty, setThemeDirty] = useState(false);

  useEffect(() => {
    setThemeDraft(stripThemePresetMeta(theme));
    setThemeDirty(false);
  }, [theme]);
  const [error, setError] = useState('');
  const [previewSelection, setPreviewSelection] = useState(0);
  const rootRef = useRef(null);

  useEffect(() => {
    try {
      const parsed = content ? JSON.parse(content) : null;
      const doc = normalizeMenusDocument(parsed);
      resetMenus(doc.menus);
      setSelectedMenuId(previous =>
        previous && doc.menus[previous] ? previous : Object.keys(doc.menus)[0] || ''
      );
      setSelectedItem(0);
      setPreviewSelection(0);
      setDirty(false);
      setError('');
    } catch (cause) {
      setError(`Invalid menu JSON: ${cause.message}`);
    }
  }, [content, resetMenus]);

  const menu = menus?.[selectedMenuId];

  const mut = useCallback(
    (updater, { debounced = false } = {}) => {
      commitMenus(
        current => {
          if (!current) return current;
          return updater(current);
        },
        { debounced }
      );
      setDirty(true);
    },
    [commitMenus]
  );

  const undo = useCallback(() => {
    if (!canUndo) return;
    historyUndo();
    setDirty(true);
  }, [canUndo, historyUndo]);

  const redo = useCallback(() => {
    if (!canRedo) return;
    historyRedo();
    setDirty(true);
  }, [canRedo, historyRedo]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `menu_u_${historyIndex - i}`,
        label: `Menu edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyEntries.length - 1 - historyIndex) }, (_, i) => ({
        id: `menu_r_${historyIndex + 1 + i}`,
        label: `Menu edit #${historyIndex + 1 + i}`,
      })),
    [historyEntries.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Menu Editor',
    canUndo,
    canRedo,
    undoLabel: canUndo ? 'Menu edit' : null,
    redoLabel: canRedo ? 'Menu edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('menu.undo', 'ctrl+z', () => undoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('menu.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('menu.redo-alt', 'ctrl+y', () => redoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  const updateMenu = (patch, opts) =>
    mut(
      current => ({
        ...current,
        [selectedMenuId]: { ...(current[selectedMenuId] || {}), ...patch },
      }),
      opts
    );

  const updateItem = (index, patch) =>
    mut(
      current => {
        const curMenu = current[selectedMenuId] || { items: [] };
        return {
          ...current,
          [selectedMenuId]: {
            ...curMenu,
            items: (curMenu.items || []).map((item, i) =>
              i === index ? { ...item, ...patch } : item
            ),
          },
        };
      },
      { debounced: true }
    );

  const addItem = () => {
    const id = uniqueItemId(menu.items, 'item');
    updateMenu({ items: [...menu.items, { id, label: 'New Item', action: '' }] });
    setSelectedItem(menu.items.length);
    setPreviewSelection(menu.items.length);
  };

  const removeItem = index => {
    updateMenu({ items: menu.items.filter((_, i) => i !== index) });
    setSelectedItem(Math.max(0, index - 1));
    setPreviewSelection(Math.max(0, index - 1));
  };

  const moveItem = (index, dir) => {
    const next = index + dir;
    if (next < 0 || next >= menu.items.length) return;
    const items = [...menu.items];
    [items[index], items[next]] = [items[next], items[index]];
    updateMenu({ items });
    setSelectedItem(next);
    setPreviewSelection(next);
  };

  const duplicateItem = index => {
    const src = menu.items[index];
    if (!src) return;
    const id = uniqueItemId(menu.items, `${src.id}-copy`);
    const copy = { ...src, id, label: `${src.label || 'Item'} (Copy)` };
    const nextItems = [...menu.items];
    nextItems.splice(index + 1, 0, copy);
    updateMenu({ items: nextItems });
    setSelectedItem(index + 1);
    setPreviewSelection(index + 1);
  };

  const addMenu = (preset = null) => {
    let baseId = preset?.id || 'menu-2';
    let id = baseId;
    let n = 2;
    while (menus[id]) id = `${baseId.replace(/-\d+$/, '')}-${++n}`;
    const nextMenu = preset
      ? { title: preset.title, items: structuredClone(preset.items) }
      : { title: 'New Menu', items: [] };
    mut(current => ({ ...current, [id]: nextMenu }));
    setSelectedMenuId(id);
    setSelectedItem(0);
    setPreviewSelection(0);
  };

  const duplicateMenu = () => {
    if (!menu || !selectedMenuId) return;
    let id = `${selectedMenuId}-copy`;
    let n = 2;
    while (menus[id]) id = `${selectedMenuId}-copy-${n++}`;
    mut(current => ({
      ...current,
      [id]: {
        ...structuredClone(menu),
        title: `${menu.title || selectedMenuId} (Copy)`,
      },
    }));
    setSelectedMenuId(id);
    setSelectedItem(0);
    setPreviewSelection(0);
  };

  // The menu id is a *key*, so renaming happens once (on blur / Enter) —
  // slugging on every keystroke made typing a new id impossible ("main-m"
  // collapsed to "m" as each character was stripped).
  const commitRename = raw => {
    const clean = SLUG(raw);
    if (!clean || clean === selectedMenuId) return;
    if (menus[clean]) {
      setError(`Menu "${clean}" already exists`);
      return;
    }
    // Rename the KEY while preserving the value from the *current* state,
    // so a same-tick title edit is not lost to a stale closure.
    mut(current => {
      const renamed = {};
      for (const [id, value] of Object.entries(current)) {
        renamed[id === selectedMenuId ? clean : id] = value;
      }
      return renamed;
    });
    setSelectedMenuId(clean);
    setError('');
  };

  const removeMenu = () => {
    if (Object.keys(menus).length <= 1) return;
    mut(current => {
      const next = { ...current };
      delete next[selectedMenuId];
      return next;
    });
    const remaining = Object.keys(menus).filter(id => id !== selectedMenuId);
    setSelectedMenuId(remaining[0] || '');
    setSelectedItem(0);
  };

  const handleSave = () => {
    if (!onSave) return;
    // Normalize on save (not on every keystroke): IDs must be engine-safe
    // slugs, but slugging mid-edit erases what the user is typing
    // ("new-game" → "n" → …). Dedupe so two items can never collide.
    const normalized = {};
    for (const [id, value] of Object.entries(menus)) {
      const used = new Set();
      const items = (value.items || []).map(row => {
        const base = SLUG(row.id || row.label);
        let next = base;
        let n = 1;
        while (used.has(next)) next = `${base}-${++n}`;
        used.add(next);
        return { ...row, id: next };
      });
      normalized[id] = { ...value, items };
    }
    onSave({ menus: normalized });
    resetMenus(normalized);
    setDirty(false);
    setError('');
    toast.success(documentPath ? `Saved ${documentPath}` : 'Saved menus');
  };

  const hasUnsavedChanges = dirty || themeDirty;

  useEffect(() => {
    if (!effectiveTabId) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', {
        detail: { path: effectiveTabId, dirty: hasUnsavedChanges },
      })
    );
  }, [effectiveTabId, hasUnsavedChanges]);

  useShellSave(effectiveTabId, async () => {
    if (dirty) await handleSave();
    if (themeDirty && onSaveTheme) {
      await onSaveTheme(stripThemePresetMeta(themeDraft));
      setThemeDirty(false);
    }
  });

  useEffect(() => {
    const onAddMenu = () => {
      if (!rootRef.current?.offsetParent || !menus) return;
      let id = 'new-menu';
      let n = 2;
      while (menus[id]) id = `new-menu-${n++}`;
      mut(current => ({
        ...current,
        [id]: { title: 'New Menu', items: [{ id: 'ok', label: 'OK', action: 'close' }] },
      }));
      setSelectedMenuId(id);
      setSelectedItem(0);
    };
    document.addEventListener('px:menu-add', onAddMenu);
    return () => document.removeEventListener('px:menu-add', onAddMenu);
  }, [menus]);

  // Keyboard navigation in the live preview mirrors MenuManager.moveSelection.
  const onPreviewKeyDown = event => {
    if (!menu) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setPreviewSelection(s => (s - 1 + menu.items.length) % menu.items.length);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setPreviewSelection(s => (s + 1) % menu.items.length);
    }
  };

  const menuIds = useMemo(() => Object.keys(menus || {}), [menus]);

  // Keep the preview cursor inside the current menu when items shrink or
  // the menu changes; a stale index would show "Selected: undefined".
  useEffect(() => {
    if (!menu) return;
    const max = Math.max(0, menu.items.length - 1);
    setPreviewSelection(s => Math.min(s, max));
    setSelectedItem(s => Math.min(s, max));
  }, [menu]);

  if (!menus) {
    return (
      <div className="ps-menu-editor__fatal" role="alert">
        {error || 'Loading menus…'}
      </div>
    );
  }

  const item = menu?.items[selectedItem];

  const tabs = [
    {
      key: 'items',
      label: 'Items',
      icon: <List size={13} aria-hidden="true" />,
      badge: menu?.items.length || 0,
    },
    { key: 'settings', label: 'Menu', icon: <Settings size={13} aria-hidden="true" /> },
    { key: 'theme', label: 'UI Theme', icon: <Palette size={13} aria-hidden="true" /> },
  ];

  const header = (
    <header className="ps-menu-editor__header">
      <div>
        <h2>Menus</h2>
        <p>Define title, pause, inventory and dialog menus. Each item maps to an engine action.</p>
      </div>
      <div className="ps-menu-editor__header-actions">
        <Button size="sm" variant="ghost" disabled={!canUndo} onClick={undo}>
          Undo
        </Button>
        <Button size="sm" variant="ghost" disabled={!canRedo} onClick={redo}>
          Redo
        </Button>
        <span
          className={`ps-menu-editor__dirty${hasUnsavedChanges ? ' is-dirty' : ''}`}
          role="status"
        >
          {hasUnsavedChanges ? '● Unsaved' : '✓ Saved'}
        </span>
        <Button
          variant="primary"
          disabled={!hasUnsavedChanges}
          onClick={async () => {
            if (dirty) handleSave();
            if (themeDirty && onSaveTheme) {
              await onSaveTheme(stripThemePresetMeta(themeDraft));
              setThemeDirty(false);
            }
          }}
        >
          Save menus
        </Button>
      </div>
    </header>
  );

  return (
    <div className="ps-menu-editor" ref={rootRef}>
      <ToolInspectorLayout
        header={header}
        stage={
          <>
            {error && (
              <p role="alert" className="ps-menu-editor__error">
                {error}
              </p>
            )}

            <div className="ps-menu-editor__body">
              {/* Menu list rail */}
              <nav className="ps-menu-editor__rail" aria-label="Menus">
                {menuIds.map(id => (
                  <button
                    key={id}
                    type="button"
                    className={`ps-menu-editor__rail-item${id === selectedMenuId ? ' is-active' : ''}`}
                    onClick={() => {
                      setSelectedMenuId(id);
                      setSelectedItem(0);
                      setPreviewSelection(0);
                    }}
                    onContextMenu={e => openContextMenu(e, { kind: 'menu', id, menu: menus[id] })}
                  >
                    <span className="ps-menu-editor__rail-title">{menus[id].title || id}</span>
                    <small>{menus[id].items.length} items</small>
                  </button>
                ))}
                <Button size="sm" variant="ghost" onClick={() => addMenu()}>
                  + Add menu
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    addMenu({
                      id: 'pause-menu',
                      title: 'Paused',
                      items: [
                        { id: 'resume', label: 'Resume', action: 'resume' },
                        { id: 'save', label: 'Save Game', action: 'save_game' },
                        { id: 'settings', label: 'Settings', action: 'open_settings' },
                        { id: 'quit', label: 'Quit to Title', action: 'quit' },
                      ],
                    })
                  }
                >
                  + Pause preset
                </Button>
                <Button size="xs" variant="ghost" onClick={duplicateMenu}>
                  Duplicate menu
                </Button>
              </nav>

              {/* Editor */}
              <section className="ps-menu-editor__editor" aria-label="Menu editor">
                <Tabs tabs={tabs} activeKey={tab} onChange={setTab} ariaLabel="Menu sections" />

                {tab === 'items' && (
                  <>
                    <div className="ps-menu-editor__toolbar">
                      <strong>Items</strong>
                      <Button size="sm" variant="primary" onClick={addItem}>
                        + Add item
                      </Button>
                    </div>
                    <ol className="ps-menu-editor__item-list">
                      {menu.items.map((row, index) => (
                        <li
                          key={index}
                          className={`ps-menu-editor__item${index === selectedItem ? ' is-selected' : ''}`}
                          onContextMenu={e => openContextMenu(e, { kind: 'item', row, index })}
                        >
                          <button
                            type="button"
                            className="ps-menu-editor__item-main"
                            onClick={() => setSelectedItem(index)}
                          >
                            <span className="ps-menu-editor__item-label">
                              {row.label || '(untitled)'}
                            </span>
                            <span className="ps-menu-editor__item-meta">
                              {row.action || 'no action'} · {row.id}
                            </span>
                          </button>
                          <div className="ps-menu-editor__item-actions">
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => moveItem(index, -1)}
                              disabled={index === 0}
                              aria-label="Move up"
                              title="Move up"
                            >
                              <ArrowUp size={12} aria-hidden="true" />
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => moveItem(index, 1)}
                              disabled={index === menu.items.length - 1}
                              aria-label="Move down"
                              title="Move down"
                            >
                              <ArrowDown size={12} aria-hidden="true" />
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => duplicateItem(index)}
                              aria-label="Duplicate item"
                              title="Duplicate item"
                            >
                              <Copy size={12} aria-hidden="true" />
                            </Button>
                            <Button
                              size="xs"
                              variant="danger"
                              onClick={() => removeItem(index)}
                              aria-label="Remove item"
                              title="Remove item"
                            >
                              <X size={12} aria-hidden="true" />
                            </Button>
                          </div>
                        </li>
                      ))}
                      {menu.items.length === 0 && (
                        <li className="ps-menu-editor__empty">
                          No items yet — add one to build this menu.
                        </li>
                      )}
                    </ol>

                    {item && (
                      <div className="ps-menu-editor__item-editor" aria-label="Item properties">
                        <label>
                          <span>Label</span>
                          <Input
                            value={item.label}
                            onChange={e => updateItem(selectedItem, { label: e.target.value })}
                          />
                        </label>
                        <label>
                          <span>ID</span>
                          <Input
                            value={item.id}
                            onChange={e => updateItem(selectedItem, { id: e.target.value })}
                          />
                          {SLUG(item.id) !== item.id && (
                            <small className="ps-menu-editor__warn">
                              Will save as <code>{SLUG(item.id)}</code> (lower-case slug)
                            </small>
                          )}
                          {menu.items.some(
                            (other, i) => i !== selectedItem && other.id === item.id
                          ) && <small className="ps-menu-editor__warn">Duplicate item ID</small>}
                        </label>
                        <label>
                          <span>Action</span>
                          <div className="ps-row-sm">
                            <Input
                              value={item.action}
                              onChange={e => updateItem(selectedItem, { action: e.target.value })}
                              placeholder="e.g. new_game, open_settings"
                            />
                            <select
                              aria-label="Choose engine action preset"
                              className="ps-input ps-menu-editor__action-select"
                              value={
                                ENGINE_ACTIONS.some(a => a.value === item.action) ? item.action : ''
                              }
                              onChange={event => {
                                if (event.target.value) {
                                  updateItem(selectedItem, { action: event.target.value });
                                }
                              }}
                            >
                              <option value="">Presets…</option>
                              {ENGINE_ACTIONS.map(act => (
                                <option key={act.value} value={act.value}>
                                  {act.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </label>
                        <label className="ps-menu-editor__inline-check">
                          <input
                            type="checkbox"
                            checked={item.enabled !== false}
                            onChange={event =>
                              updateItem(
                                selectedItem,
                                event.target.checked ? { enabled: true } : { enabled: false }
                              )
                            }
                          />
                          Enabled
                        </label>
                      </div>
                    )}
                  </>
                )}

                {tab === 'settings' && (
                  <div className="ps-menu-editor__settings">
                    <label>
                      <span>Menu ID</span>
                      <MenuIdField value={selectedMenuId} onCommit={commitRename} />
                      <small>
                        Lower-case slug; referenced from scripts via MenuManager.show(id).
                      </small>
                    </label>
                    <label>
                      <span>Title</span>
                      <Input
                        value={menu?.title ?? ''}
                        onChange={e => {
                          const value = e.target.value;
                          const patch = { title: value };
                          updateMenu(patch);
                          // A freshly-added menu keeps a placeholder key (menu-2…).
                          // Let the title drive a readable key until the user has
                          // explicitly renamed it in the Menu ID field.
                          if (/^menu-\d+$/.test(selectedMenuId)) {
                            const candidate = SLUG(value);
                            if (candidate && candidate !== selectedMenuId && !menus[candidate]) {
                              commitRename(candidate);
                            }
                          }
                        }}
                        placeholder="Main Menu"
                      />
                    </label>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={removeMenu}
                      disabled={menuIds.length <= 1}
                    >
                      Delete this menu
                    </Button>
                  </div>
                )}

                {tab === 'theme' && (
                  <div className="ps-menu-editor__theme-studio">
                    <div className="ps-menu-editor__theme-head">
                      <strong>Manifest UI &amp; HUD Theme (manifest.json → theme)</strong>
                      <div className="ps-menu-editor__theme-actions">
                        {onOpenHudStudio && (
                          <Button size="sm" variant="ghost" onClick={onOpenHudStudio}>
                            Open Full HUD &amp; Layout Studio →
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setThemeDraft({ ...DEFAULT_UI_THEME });
                            setThemeDirty(true);
                          }}
                        >
                          Reset Default
                        </Button>
                        {onSaveTheme && (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={!themeDirty}
                            onClick={async () => {
                              await onSaveTheme(stripThemePresetMeta(themeDraft));
                              setThemeDirty(false);
                            }}
                          >
                            {themeDirty ? 'Save Theme to Manifest' : 'Theme Saved'}
                          </Button>
                        )}
                      </div>
                    </div>

                    <ThemeControlsPanel
                      value={themeDraft}
                      onChange={next => {
                        setThemeDraft(next);
                        setThemeDirty(true);
                      }}
                    />
                  </div>
                )}
              </section>

              {/* Live preview */}
              <MenuPreviewPanel
                menu={menu}
                themeDraft={themeDraft}
                previewSelection={previewSelection}
                onSelectPreview={setPreviewSelection}
                onSelectItem={setSelectedItem}
                onPreviewKeyDown={onPreviewKeyDown}
              />
            </div>
          </>
        }
      />

      <MenuEditorContextMenu
        ctxMenu={ctxMenu}
        menuIds={menuIds}
        menu={menu}
        setSelectedMenuId={setSelectedMenuId}
        setSelectedItem={setSelectedItem}
        setPreviewSelection={setPreviewSelection}
        duplicateMenu={duplicateMenu}
        removeMenu={removeMenu}
        duplicateItem={duplicateItem}
        moveItem={moveItem}
        removeItem={removeItem}
        toast={toast}
        onClose={closeContextMenu}
      />
    </div>
  );
}
