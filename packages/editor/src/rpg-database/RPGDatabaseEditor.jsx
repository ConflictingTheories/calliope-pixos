import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { keymap } from '../shell/commands/keymap.js';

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
      rarity: 'Common',
      rank: 1,
      level: 0,
      weaponType: 'sword',
      specialists: [{ name: 'Gladiator', stat: 'atk', value: 10, subdued: false }],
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
      bonusGauge: ['HL x500', 'Mint Gum', 'Common Sword'],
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
  const [history, setHistory] = useState(() => [JSON.parse(JSON.stringify(initialRows))]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const rootRef = useRef(null);

  const selected = rows[selectedIndex] || null;

  const commitRows = useCallback(
    nextRows => {
      setRows(nextRows);
      setHistory(prev => {
        const trimmed = prev.slice(0, historyIndex + 1);
        const updated = [...trimmed, JSON.parse(JSON.stringify(nextRows))].slice(-40);
        setHistoryIndex(updated.length - 1);
        return updated;
      });
      setDirty(true);
    },
    [historyIndex]
  );

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setRows(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setRows(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('rpgdb.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('rpgdb.redo', 'ctrl+shift+z', () => redoRef.current?.(), { when: isActive }),
      keymap.register('rpgdb.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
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

  const handleDeleteRow = () => {
    if (!selected) return;
    const next = rows.filter((_, idx) => idx !== selectedIndex);
    commitRows(next);
    setSelectedIndex(Math.max(0, selectedIndex - 1));
  };

  const handleSave = useCallback(() => {
    const serialized = JSON.stringify(rows, null, 2);
    if (typeof onSave === 'function') onSave(serialized);
    setDirty(false);
  }, [rows, onSave]);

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
    if (field === 'cutawayScript' || field === 'script') {
      const exists = Array.isArray(packageFiles) ? packageFiles.includes(val) : null;
      return { targetPath: val, exists };
    }
    if (field === 'mapId') {
      const targetPath = `maps/${val}/map.json`;
      const exists = Array.isArray(packageFiles) ? packageFiles.includes(targetPath) : null;
      return { targetPath, exists };
    }
    return null;
  };

  return (
    <div
      ref={rootRef}
      className="rpg-db-editor"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        padding: 12,
        gap: 12,
        color: 'var(--color-text-primary)',
        background: 'var(--color-bg-base)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--color-border-default)',
          paddingBottom: 8,
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {Object.entries(TABLE_SCHEMAS).map(([key, schema]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTableKey(key)}
              style={{
                padding: '4px 10px',
                borderRadius: 4,
                border: '1px solid var(--color-border-default)',
                background:
                  tableKey === key
                    ? 'var(--color-brand-primary, #4f46e5)'
                    : 'var(--color-bg-surface)',
                color: tableKey === key ? '#fff' : 'var(--color-text-primary)',
                cursor: 'pointer',
              }}
            >
              {schema.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={historyIndex <= 0}
            onClick={undo}
            style={{
              padding: '4px 8px',
              background: 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              cursor: historyIndex <= 0 ? 'default' : 'pointer',
              opacity: historyIndex <= 0 ? 0.5 : 1,
            }}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={historyIndex >= history.length - 1}
            onClick={redo}
            style={{
              padding: '4px 8px',
              background: 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              cursor: historyIndex >= history.length - 1 ? 'default' : 'pointer',
              opacity: historyIndex >= history.length - 1 ? 0.5 : 1,
            }}
          >
            Redo
          </button>
          <button
            type="button"
            onClick={handleAddRow}
            style={{
              padding: '4px 10px',
              background: 'var(--color-success, #059669)',
              color: '#fff',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
            }}
          >
            + Add Entry
          </button>
          <button
            type="button"
            onClick={handleSave}
            style={{
              padding: '4px 12px',
              background: dirty
                ? 'var(--color-brand-primary, #2563eb)'
                : 'var(--color-bg-elevated)',
              color: dirty ? '#fff' : 'var(--color-text-primary)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 4,
              cursor: 'pointer',
            }}
          >
            {dirty ? 'Save*' : 'Saved'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flex: 1, gap: 12, minHeight: 0 }}>
        <div
          style={{
            width: 220,
            borderRight: '1px solid var(--color-border-default)',
            paddingRight: 8,
            overflowY: 'auto',
          }}
        >
          {rows.map((row, idx) => (
            <div
              key={row.id || idx}
              onClick={() => setSelectedIndex(idx)}
              style={{
                padding: '6px 8px',
                borderRadius: 4,
                marginBottom: 4,
                cursor: 'pointer',
                background:
                  idx === selectedIndex ? 'var(--color-bg-elevated)' : 'transparent',
              }}
            >
              <strong>{row.name || row.title || row.id || `Entry ${idx + 1}`}</strong>
            </div>
          ))}
          {rows.length === 0 && (
            <div style={{ color: 'var(--color-text-secondary)', fontSize: 12 }}>No entries yet.</div>
          )}
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {selected ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                gap: 10,
              }}
            >
              {Object.entries(selected).map(([field, val]) => {
                const isObj = val !== null && typeof val === 'object';
                const xref = !isObj ? resolveCrossRef(field, val) : null;
                return (
                  <label
                    key={field}
                    style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}
                  >
                    <span
                      style={{
                        color: 'var(--color-text-secondary)',
                        textTransform: 'uppercase',
                      }}
                    >
                      {field}
                    </span>
                    {isObj ? (
                      <textarea
                        rows={3}
                        value={JSON.stringify(val, null, 2)}
                        onChange={e => {
                          try {
                            updateRowField(field, JSON.parse(e.target.value));
                          } catch {
                            // Wait for valid JSON
                          }
                        }}
                        style={{
                          background: 'var(--color-bg-surface)',
                          color: 'var(--color-text-primary)',
                          border: '1px solid var(--color-border-default)',
                          borderRadius: 4,
                          padding: 6,
                          fontFamily: 'monospace',
                        }}
                      />
                    ) : (
                      <>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <input
                            type={typeof val === 'number' ? 'number' : 'text'}
                            value={val ?? ''}
                            onChange={e =>
                              updateRowField(
                                field,
                                typeof val === 'number' ? Number(e.target.value) : e.target.value
                              )
                            }
                            style={{
                              flex: 1,
                              minWidth: 0,
                              background: 'var(--color-bg-surface)',
                              color: 'var(--color-text-primary)',
                              border: '1px solid var(--color-border-default)',
                              borderRadius: 4,
                              padding: 6,
                            }}
                          />
                          {xref && onOpenAsset && (
                            <button
                              type="button"
                              onClick={() => onOpenAsset(xref.targetPath)}
                              style={{
                                padding: '5px 8px',
                                background: 'var(--color-bg-elevated)',
                                color: 'var(--color-text-primary)',
                                border: '1px solid var(--color-border-default)',
                                borderRadius: 4,
                                cursor: 'pointer',
                                fontSize: 11,
                              }}
                            >
                              Open
                            </button>
                          )}
                        </div>
                        {xref && xref.exists === false && (
                          <span style={{ color: 'var(--color-warning, #f59e0b)', fontSize: 11 }}>
                            Missing in package: {xref.targetPath}
                          </span>
                        )}
                      </>
                    )}
                  </label>
                );
              })}
              <div style={{ gridColumn: '1 / -1', marginTop: 8 }}>
                <button
                  type="button"
                  onClick={handleDeleteRow}
                  style={{
                    padding: '4px 10px',
                    background: 'var(--color-error, #b91c1c)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 4,
                    cursor: 'pointer',
                  }}
                >
                  Delete Entry
                </button>
              </div>
            </div>
          ) : (
            <div style={{ color: 'var(--color-text-secondary)' }}>
              Select or create an entry to edit.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

RPGDatabaseEditor.propTypes = {
  documentPath: PropTypes.string,
  filePath: PropTypes.string,
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.array, PropTypes.object]),
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  onOpenAsset: PropTypes.func,
  onSave: PropTypes.func,
};
