import { useState, useMemo, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';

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
  const [tableKey, setTableKey] = useState(initialKey);
  const [rows, setRows] = useState(() => {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed[initialKey])) return parsed[initialKey];
    return [];
  });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [dirty, setDirty] = useState(false);

  const selected = rows[selectedIndex] || null;

  const updateRowField = (field, value) => {
    setRows(prev =>
      prev.map((row, idx) => (idx === selectedIndex ? { ...row, [field]: value } : row))
    );
    setDirty(true);
  };

  const handleAddRow = () => {
    const schema = TABLE_SCHEMAS[tableKey] || TABLE_SCHEMAS.classes;
    const next = [...rows, schema.defaultRow()];
    setRows(next);
    setSelectedIndex(next.length - 1);
    setDirty(true);
  };

  const handleDeleteRow = () => {
    if (!selected) return;
    const next = rows.filter((_, idx) => idx !== selectedIndex);
    setRows(next);
    setSelectedIndex(Math.max(0, selectedIndex - 1));
    setDirty(true);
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

  return (
    <div
      className="rpg-db-editor"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        padding: 12,
        gap: 12,
        color: '#e5e7eb',
        background: '#111827',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #374151',
          paddingBottom: 8,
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
                border: '1px solid #4b5563',
                background: tableKey === key ? '#4f46e5' : '#1f2937',
                color: '#fff',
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
            onClick={handleAddRow}
            style={{
              padding: '4px 10px',
              background: '#059669',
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
              background: dirty ? '#2563eb' : '#374151',
              color: '#fff',
              border: 'none',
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
            borderRight: '1px solid #374151',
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
                background: idx === selectedIndex ? '#374151' : 'transparent',
              }}
            >
              <strong>{row.name || row.title || row.id || `Entry ${idx + 1}`}</strong>
            </div>
          ))}
          {rows.length === 0 && (
            <div style={{ color: '#9ca3af', fontSize: 12 }}>No entries yet.</div>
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
                return (
                  <label
                    key={field}
                    style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}
                  >
                    <span style={{ color: '#9ca3af', textTransform: 'uppercase' }}>{field}</span>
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
                          background: '#1f2937',
                          color: '#e5e7eb',
                          border: '1px solid #4b5563',
                          borderRadius: 4,
                          padding: 6,
                          fontFamily: 'monospace',
                        }}
                      />
                    ) : (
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
                          background: '#1f2937',
                          color: '#e5e7eb',
                          border: '1px solid #4b5563',
                          borderRadius: 4,
                          padding: 6,
                        }}
                      />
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
                    background: '#b91c1c',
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
            <div style={{ color: '#9ca3af' }}>Select or create an entry to edit.</div>
          )}
        </div>
      </div>
    </div>
  );
}

RPGDatabaseEditor.propTypes = {
  filePath: PropTypes.string,
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.array, PropTypes.object]),
  onSave: PropTypes.func,
};
