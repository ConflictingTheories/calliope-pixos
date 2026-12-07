import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { Button } from '../ui';
import { keymap } from '../shell/commands/keymap.js';
import './RPGDatabaseEditor.css';

const TABLE_SCHEMAS = {
  classes: {
    label: 'Classes',
    defaultRow: () => ({
      id: `class_${Date.now()}`,
      name: 'New Class',
      type: 'humanoid',
      mv: 4,
      jm: 20,
      throwRange: 4,
      counter: 1,
      baseStats: { hp: 30, sp: 15, atk: 16, def: 12, int: 10, res: 10, hit: 14, spd: 12 },
    }),
  },
  skills: {
    label: 'Skills',
    defaultRow: () => ({
      id: `skill_${Date.now()}`,
      name: 'New Skill',
      spCost: 12,
      element: 'fire',
      powerGrade: 'C',
      aoePattern: 'cross',
      heightTolerance: 18,
      cutawayScript: 'cutscenes/skill.pxc',
    }),
  },
  items: {
    label: 'Items',
    defaultRow: () => ({
      id: `item_${Date.now()}`,
      name: 'New Item',
      category: 'weapon',
      equipSlot: 'weapon',
      rarity: 'Common',
      rank: 1,
      level: 0,
      weaponType: 'sword',
      usable: false,
      stats: { atk: 5 },
      overlayLayer: { slot: 'weapon', src: '', tint: '#ffffff' },
      statModifiers: [],
      statusOnUse: [],
      specialists: [{ name: 'Gladiator', stat: 'atk', value: 10, subdued: false }],
    }),
  },
  statuses: {
    label: 'Statuses',
    defaultRow: () => ({
      id: `status_${Date.now()}`,
      name: 'New Status',
      category: 'debuff',
      durationType: 'turns',
      defaultDuration: 3,
      maxStacks: 1,
      modifiers: [{ stat: 'def', op: 'mul', value: 0.85 }],
      tickEffect: { resource: 'hp', delta: -5, scaleByStacks: false },
      visualOverlay: { slot: 'aura', tint: '#72e354aa' },
    }),
  },
  outfits: {
    label: 'Outfits & Overlays',
    defaultRow: () => ({
      id: `outfit_${Date.now()}`,
      name: 'New Outfit',
      slot: 'outfit',
      src: 'sprites/overlays/outfit/new_outfit.png',
      tint: '#ffffff',
      rigProfileId: 'rig_96x128_8dir',
      tags: ['starter'],
    }),
  },
  bills: {
    label: 'Dark Assembly Bills',
    defaultRow: () => ({
      id: `bill_${Date.now()}`,
      title: 'New Bill',
      manaCost: 50,
      baseApproval: 50,
      tags: ['combat'],
    }),
  },
  stages: {
    label: 'Stages',
    defaultRow: () => ({
      id: `stage_${Date.now()}`,
      title: 'New Stage',
      mapId: 'zenon_vanguard',
      episode: 1,
      bonusGauge: ['Item x1', 'Potion', 'Starter Sword'],
    }),
  },
  senators: {
    label: 'Senators / Council',
    defaultRow: () => ({
      id: `senator_${Date.now()}`,
      name: 'New Councilor',
      faction: 'neutral',
      level: 10,
      disposition: 50,
    }),
  },
};

function detectTableKey(filePath, initialData) {
  const lower = String(filePath || '').toLowerCase();
  for (const key of Object.keys(TABLE_SCHEMAS)) {
    if (lower.includes(key)) return key;
  }
  if (initialData && typeof initialData === 'object' && !Array.isArray(initialData)) {
    for (const key of Object.keys(TABLE_SCHEMAS)) {
      if (Array.isArray(initialData[key])) return key;
    }
  }
  return 'classes';
}

export default function RPGDatabaseEditor({
  documentPath = null,
  filePath = 'data/classes.json',
  content = '[]',
  packageFiles = null,
  onOpenAsset = null,
  onCreateAsset = null,
  onOpenTool = null,
  onSelectTable = null,
  onSave,
}) {
  const parsed = useMemo(() => {
    try {
      return typeof content === 'string' ? JSON.parse(content) : content;
    } catch {
      return [];
    }
  }, [content]);

  const initialKey = detectTableKey(filePath, parsed);
  const initialRows = useMemo(() => {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed[initialKey])) return parsed[initialKey];
    return [];
  }, [parsed, initialKey]);

  const [tableKey, setTableKey] = useState(initialKey);
  const [rows, setRows] = useState(initialRows);
  const [historyState, setHistoryState] = useState(() => ({
    entries: [JSON.parse(JSON.stringify(initialRows))],
    index: 0,
  }));
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [jsonDrafts, setJsonDrafts] = useState({});
  const [saveError, setSaveError] = useState(null);
  const rootRef = useRef(null);

  // Keep rows synced when switching tables or reloading file content
  useEffect(() => {
    setTableKey(initialKey);
    setRows(initialRows);
    setHistoryState({
      entries: [JSON.parse(JSON.stringify(initialRows))],
      index: 0,
    });
    setSelectedIndex(0);
    setJsonDrafts({});
    setSaveError(null);
    setDirty(false);
  }, [filePath, initialKey, initialRows]);

  useEffect(() => {
    setJsonDrafts({});
  }, [selectedIndex]);

  const selected = rows[selectedIndex] || null;
  const history = historyState.entries;
  const historyIndex = historyState.index;

  const commitRows = useCallback(nextRows => {
    setRows(nextRows);
    setSaveError(null);
    setHistoryState(prev => {
      const trimmed = prev.entries.slice(0, prev.index + 1);
      const updated = [...trimmed, JSON.parse(JSON.stringify(nextRows))].slice(-40);
      return { entries: updated, index: updated.length - 1 };
    });
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setRows(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryState(prev => ({ ...prev, index: nextIdx }));
    setJsonDrafts({});
    setSaveError(null);
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setRows(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryState(prev => ({ ...prev, index: nextIdx }));
    setJsonDrafts({});
    setSaveError(null);
    setDirty(true);
  }, [history, historyIndex]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('rpgdb.undo', 'ctrl+z', () => undoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('rpgdb.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('rpgdb.redo-alt', 'ctrl+y', () => redoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
    ];
    return () => offs.forEach(off => off());
  }, []);

  const updateRowField = (field, value) => {
    commitRows(rows.map((row, idx) => (idx === selectedIndex ? { ...row, [field]: value } : row)));
  };

  const handleAddRow = () => {
    const schema = TABLE_SCHEMAS[tableKey] || TABLE_SCHEMAS.classes;
    const next = [...rows, schema.defaultRow()];
    commitRows(next);
    setSelectedIndex(next.length - 1);
  };

  const handleDuplicateRow = () => {
    if (!selected) return;
    const copy = JSON.parse(JSON.stringify(selected));
    const existingIds = new Set(rows.map(r => r?.id).filter(Boolean));
    const base = `${copy.id || 'entry'}_copy`;
    let candidate = base;
    let suffix = 2;
    while (existingIds.has(candidate)) {
      candidate = `${base}_${suffix++}`;
    }
    copy.id = candidate;
    if (copy.name) copy.name = `${copy.name} (Copy)`;
    if (copy.title) copy.title = `${copy.title} (Copy)`;
    const next = [...rows];
    next.splice(selectedIndex + 1, 0, copy);
    commitRows(next);
    setSelectedIndex(selectedIndex + 1);
  };

  const handleDeleteRow = () => {
    if (!selected) return;
    const next = rows.filter((_, idx) => idx !== selectedIndex);
    commitRows(next);
    setSelectedIndex(Math.max(0, selectedIndex - 1));
  };

  const handleSave = useCallback(async () => {
    const serialized = JSON.stringify(rows, null, 2);
    setSaveError(null);
    try {
      if (typeof onSave === 'function') await onSave(serialized, tableKey);
      setDirty(false);
    } catch (err) {
      setSaveError(err?.message || 'Failed to save database entries.');
    }
  }, [rows, onSave, tableKey]);

  const effectivePath = documentPath || filePath;

  useEffect(() => {
    if (!effectivePath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: effectivePath, dirty } })
    );
  }, [effectivePath, dirty]);

  useEffect(() => {
    const onShellSave = e => {
      const tabId = e?.detail?.tabId;
      if (tabId && effectivePath && tabId !== effectivePath) return;
      if (dirty) handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, effectivePath, handleSave]);

  const resolveCrossRef = (field, val) => {
    if (!val || typeof val !== 'string') return null;
    if (field === 'cutawayScript' || field === 'vfxScript' || field === 'script') {
      const exists = Array.isArray(packageFiles) ? packageFiles.includes(val) : null;
      return { targetPath: val, exists };
    }
    if (field === 'mapId') {
      const targetPath = `maps/${val}/map.json`;
      const exists = Array.isArray(packageFiles) ? packageFiles.includes(targetPath) : null;
      return { targetPath, exists };
    }
    if (field === 'sprite' || field === 'spriteId') {
      const targetPath = val.startsWith('sprites/') ? val : `sprites/${val}.json`;
      const exists = Array.isArray(packageFiles) ? packageFiles.includes(targetPath) : null;
      return { targetPath, exists };
    }
    if (field === 'portraitSrc' || field === 'src') {
      const alt = val.startsWith('textures/') ? val : `textures/${val}`;
      const match = Array.isArray(packageFiles)
        ? packageFiles.includes(val)
          ? val
          : packageFiles.includes(alt)
            ? alt
            : val
        : val;
      const exists = Array.isArray(packageFiles) ? packageFiles.includes(match) : null;
      return { targetPath: match, exists };
    }
    if (field === 'classId') {
      const exists = Array.isArray(packageFiles)
        ? packageFiles.includes('data/classes.json')
        : null;
      return { targetPath: 'data/classes.json', exists };
    }
    if (field === 'statusId') {
      const exists = Array.isArray(packageFiles)
        ? packageFiles.includes('data/statuses.json')
        : null;
      return { targetPath: 'data/statuses.json', exists };
    }
    return null;
  };

  const pkgSuggestions = useMemo(() => {
    const files = Array.isArray(packageFiles) ? packageFiles : [];
    return {
      mapId: files.filter(p => /^maps\/[^/]+\/map\.json$/i.test(p)).map(p => p.split('/')[1]),
      script: files.filter(
        p => p.endsWith('.vfx.json') || p.endsWith('.pxc') || p.endsWith('.pxs')
      ),
      sprite: files
        .filter(p => /^sprites\/.*\.json$/i.test(p))
        .map(p => p.replace(/^sprites\//, '').replace(/\.json$/i, '')),
      src: files.filter(
        p =>
          /\.(png|jpg|jpeg|gif|json)$/i.test(p) &&
          (p.startsWith('textures/') || p.startsWith('sprites/'))
      ),
    };
  }, [packageFiles]);

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return rows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        if (!q) return true;
        return `${row.name || ''} ${row.title || ''} ${row.id || ''}`.toLowerCase().includes(q);
      });
  }, [rows, filterText]);

  return (
    <div ref={rootRef} className="rpg-db-editor">
      <div className="rpg-db-editor__topbar">
        <div className="rpg-db-editor__tabs" role="tablist" aria-label="Database tables">
          {Object.entries(TABLE_SCHEMAS).map(([key, schema]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tableKey === key}
              className={`rpg-db-editor__tab${tableKey === key ? ' is-active' : ''}`}
              onClick={() => {
                if (typeof onSelectTable === 'function') {
                  onSelectTable(key);
                } else {
                  setTableKey(key);
                }
              }}
            >
              {schema.label}
            </button>
          ))}
        </div>
        <div className="rpg-db-editor__actions">
          {onOpenTool &&
            ['classes', 'items', 'statuses', 'outfits', 'skills'].includes(tableKey) && (
              <Button
                size="sm"
                appearance="subtle"
                onClick={() => onOpenTool('character-builder')}
                title="Open Character Builder"
              >
                Character Designer
              </Button>
            )}
          <Button size="sm" appearance="subtle" disabled={historyIndex <= 0} onClick={undo}>
            Undo
          </Button>
          <Button
            size="sm"
            appearance="subtle"
            disabled={historyIndex >= history.length - 1}
            onClick={redo}
          >
            Redo
          </Button>
          <Button size="sm" appearance="default" onClick={handleAddRow}>
            + Add Entry
          </Button>
          <Button size="sm" appearance={dirty ? 'primary' : 'subtle'} onClick={handleSave}>
            {dirty ? 'Save*' : 'Saved'}
          </Button>
        </div>
      </div>

      {saveError && (
        <div
          role="alert"
          className="rpg-db-editor__missing"
          style={{ padding: '6px 12px', fontSize: 12 }}
        >
          {saveError}
        </div>
      )}

      <div className="rpg-db-editor__workspace">
        <aside className="rpg-db-editor__sidebar">
          <div className="rpg-db-editor__sidebar-head">
            <div className="rpg-db-editor__sidebar-title">
              <span>{TABLE_SCHEMAS[tableKey]?.label || 'Entries'}</span>
              <span>{rows.length}</span>
            </div>
            <input
              type="search"
              value={filterText}
              onChange={e => setFilterText(e.target.value)}
              placeholder="Filter entries…"
              aria-label="Filter database entries"
              className="ps-input"
              style={{ padding: '5px 8px', fontSize: 12 }}
            />
          </div>
          <div className="rpg-db-editor__list">
            {filteredRows.map(({ row, idx }) => (
              <button
                key={row.id || idx}
                type="button"
                className={`rpg-db-editor__row${idx === selectedIndex ? ' is-selected' : ''}`}
                onClick={() => setSelectedIndex(idx)}
              >
                <span className="rpg-db-editor__row-title">
                  {row.name || row.title || row.id || `Entry ${idx + 1}`}
                </span>
                {row.id && <span className="rpg-db-editor__row-sub">{row.id}</span>}
              </button>
            ))}
            {rows.length === 0 && (
              <div className="rpg-db-editor__empty">
                No entries yet. Click + Add Entry to begin.
              </div>
            )}
          </div>
        </aside>

        <div className="rpg-db-editor__detail">
          {selected ? (
            <div className="rpg-db-editor__detail-card">
              <div className="rpg-db-editor__detail-header">
                <h3>{selected.name || selected.title || selected.id || 'Selected Entry'}</h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button size="sm" appearance="subtle" onClick={handleDuplicateRow}>
                    Duplicate
                  </Button>
                  <Button size="sm" appearance="primary" color="red" onClick={handleDeleteRow}>
                    Delete Entry
                  </Button>
                </div>
              </div>
              <div className="rpg-db-editor__fields">
                {Object.entries(selected).map(([field, val]) => {
                  const isObj = val !== null && typeof val === 'object';
                  const xref = !isObj ? resolveCrossRef(field, val) : null;
                  return (
                    <label
                      key={field}
                      className={`rpg-db-editor__field${isObj ? ' rpg-db-editor__field--wide' : ''}`}
                    >
                      <span className="rpg-db-editor__field-label">{field}</span>
                      {isObj ? (
                        <>
                          <textarea
                            rows={4}
                            className="ps-input ps-code"
                            value={
                              jsonDrafts[field] !== undefined
                                ? jsonDrafts[field].text
                                : JSON.stringify(val, null, 2)
                            }
                            aria-invalid={Boolean(jsonDrafts[field]?.error)}
                            onChange={e => {
                              const text = e.target.value;
                              try {
                                const nextParsed = JSON.parse(text);
                                setJsonDrafts(prev => ({
                                  ...prev,
                                  [field]: { text, error: null },
                                }));
                                updateRowField(field, nextParsed);
                              } catch (err) {
                                setJsonDrafts(prev => ({
                                  ...prev,
                                  [field]: { text, error: err?.message || 'Invalid JSON' },
                                }));
                              }
                            }}
                            onBlur={() => {
                              if (!jsonDrafts[field]?.error) {
                                setJsonDrafts(prev => {
                                  const copy = { ...prev };
                                  delete copy[field];
                                  return copy;
                                });
                              }
                            }}
                          />
                          {jsonDrafts[field]?.error && (
                            <span className="rpg-db-editor__missing">
                              {jsonDrafts[field].error}
                            </span>
                          )}
                        </>
                      ) : typeof val === 'boolean' ? (
                        <input
                          type="checkbox"
                          checked={val}
                          onChange={e => updateRowField(field, e.target.checked)}
                        />
                      ) : (
                        <>
                          <div className="rpg-db-editor__xref-row">
                            <input
                              type={typeof val === 'number' ? 'number' : 'text'}
                              className="ps-input"
                              list={
                                field === 'mapId'
                                  ? 'rpgdb-list-mapId'
                                  : field === 'cutawayScript' ||
                                      field === 'vfxScript' ||
                                      field === 'script'
                                    ? 'rpgdb-list-script'
                                    : field === 'sprite' || field === 'spriteId'
                                      ? 'rpgdb-list-sprite'
                                      : field === 'src' || field === 'portraitSrc'
                                        ? 'rpgdb-list-src'
                                        : undefined
                              }
                              value={
                                typeof val === 'number'
                                  ? Number.isFinite(val)
                                    ? val
                                    : ''
                                  : (val ?? '')
                              }
                              onChange={e => {
                                if (typeof val === 'number') {
                                  const raw = e.target.value;
                                  if (raw === '') {
                                    updateRowField(field, 0);
                                  } else {
                                    const parsed = Number(raw);
                                    if (Number.isFinite(parsed)) updateRowField(field, parsed);
                                  }
                                } else {
                                  updateRowField(field, e.target.value);
                                }
                              }}
                            />
                            {xref && onOpenAsset && (
                              <Button
                                size="sm"
                                appearance="subtle"
                                onClick={() => onOpenAsset(xref.targetPath)}
                              >
                                Open
                              </Button>
                            )}
                            {xref && xref.exists === false && onCreateAsset && (
                              <Button
                                size="sm"
                                appearance="subtle"
                                onClick={() => onCreateAsset(xref.targetPath, selected)}
                              >
                                Create &amp; Open
                              </Button>
                            )}
                          </div>
                          {xref && xref.exists === false && (
                            <span className="rpg-db-editor__missing">
                              Missing in package: {xref.targetPath}
                            </span>
                          )}
                        </>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rpg-db-editor__empty">Select or create an entry to edit.</div>
          )}
        </div>
      </div>
      <datalist id="rpgdb-list-mapId">
        {pkgSuggestions.mapId.map(m => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="rpgdb-list-script">
        {pkgSuggestions.script.map(s => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="rpgdb-list-sprite">
        {pkgSuggestions.sprite.map(sp => (
          <option key={sp} value={sp} />
        ))}
      </datalist>
      <datalist id="rpgdb-list-src">
        {pkgSuggestions.src.map(srcPath => (
          <option key={srcPath} value={srcPath} />
        ))}
      </datalist>
    </div>
  );
}

RPGDatabaseEditor.propTypes = {
  documentPath: PropTypes.string,
  filePath: PropTypes.string,
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.array, PropTypes.object]),
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  onOpenAsset: PropTypes.func,
  onCreateAsset: PropTypes.func,
  onOpenTool: PropTypes.func,
  onSave: PropTypes.func,
  onSelectTable: PropTypes.func,
};
