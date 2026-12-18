import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { Button, ToolInspectorLayout } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import './RPGDatabaseEditor.css';

const DEFAULT_STAT_KEYS = ['hp', 'sp', 'atk', 'def', 'int', 'res', 'hit', 'spd'];

const TABLE_SCHEMAS = {
  flags: {
    label: 'Flags & Vars',
    group: 'Game State & Saves',
    fileName: 'data/flags.json',
    defaultRow: () => ({
      id: `flag_${Date.now()}`,
      name: 'New Flag',
      type: 'boolean',
      defaultValue: false,
      scope: 'save',
      persistInSave: true,
      category: 'progression',
      description: '',
      linkedCutscene: '',
      linkedScript: '',
    }),
  },
  'state-schema': {
    label: 'Save Links',
    group: 'Game State & Saves',
    fileName: 'data/state-schema.json',
    defaultRow: () => ({
      id: `bind_${Date.now()}`,
      name: 'New Save Binding',
      bindType: 'flag',
      targetRef: '',
      defaultValue: false,
      requiredForCheckpoint: true,
      description: '',
    }),
  },
  objects: {
    label: 'Object IDs',
    group: 'World & State',
    fileName: 'data/objects.json',
    defaultRow: () => ({
      id: `obj_${Date.now()}`,
      name: 'New Object',
      kind: 'prop',
      spriteId: '',
      modelPath: '',
      mapId: '',
      persistInSave: true,
      defaultState: { active: true, interacted: false },
      tags: [],
      script: '',
    }),
  },
  stages: {
    label: 'Scenes / Stages',
    group: 'World & State',
    fileName: 'data/stages.json',
    defaultRow: () => ({
      id: `stage_${Date.now()}`,
      title: 'New Scene',
      mapId: 'main',
      chapter: 1,
      unlockFlag: '',
      entryCutscene: '',
      rewards: [],
    }),
  },
  characters: {
    label: 'Characters (Roster)',
    group: 'RPG Systems',
    fileName: 'characters/',
    readOnlyRoster: true,
    defaultRow: () => ({}),
  },
  items: {
    label: 'Inventory / Items',
    group: 'RPG Systems',
    fileName: 'data/items.json',
    defaultRow: () => ({
      id: `item_${Date.now()}`,
      name: 'New Item',
      category: 'key_item',
      stackable: true,
      maxStack: 99,
      persistInSave: true,
      shareable: true,
      equipSlot: '',
      usable: false,
      stats: {},
      overlayLayer: { slot: '', src: '', tint: '#ffffff' },
      vfxScript: '',
      cutawayScript: '',
      description: '',
    }),
  },
  outfits: {
    label: 'Outfits & Overlays',
    group: 'RPG Systems',
    fileName: 'data/outfits.json',
    defaultRow: () => ({
      id: `outfit_${Date.now()}`,
      name: 'New Outfit',
      slot: 'outfit',
      src: 'sprites/overlays/outfit/new_outfit.png',
      tint: '#ffffff',
      rigProfileId: 'hd2d_96x128_8dir',
      tags: ['starter'],
    }),
  },
  classes: {
    label: 'Classes / Roles',
    group: 'RPG Systems',
    fileName: 'data/classes.json',
    defaultRow: () => ({
      id: `class_${Date.now()}`,
      name: 'New Class',
      type: 'humanoid',
      mv: 4,
      jm: 20,
      baseStats: { hp: 30, sp: 15, atk: 16, def: 12, int: 10, res: 10, hit: 14, spd: 12 },
    }),
  },
  skills: {
    label: 'Skills & VFX',
    group: 'RPG Systems',
    fileName: 'data/skills.json',
    defaultRow: () => ({
      id: `skill_${Date.now()}`,
      name: 'New Skill',
      spCost: 12,
      element: 'fire',
      powerGrade: 'C',
      aoePattern: 'cross',
      vfxScript: 'vfx/skill.vfx.json',
      cutawayScript: 'cutscenes/skill.pxc',
    }),
  },
  statuses: {
    label: 'Statuses',
    group: 'RPG Systems',
    fileName: 'data/statuses.json',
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
  factions: {
    label: 'Factions',
    group: 'RPG Systems',
    fileName: 'data/factions.json',
    defaultRow: () => ({
      id: `faction_${Date.now()}`,
      name: 'New Faction',
      disposition: 50,
      tags: ['neutral'],
    }),
  },
};

/**
 * Executes detect table key.
 * @param {string} filePath - File path.
 * @param {*} initialData - Initial data.
 * @returns {string}
 */
function detectTableKey(filePath, initialData) {
  const lower = String(filePath || '').toLowerCase();
  for (const key of Object.keys(TABLE_SCHEMAS)) {
    if (key === 'characters') continue;
    if (lower.includes(`/${key}.json`) || lower === `${key}.json` || lower.includes(key)) {
      return key;
    }
  }
  if (initialData && typeof initialData === 'object' && !Array.isArray(initialData)) {
    for (const key of Object.keys(TABLE_SCHEMAS)) {
      if (Array.isArray(initialData[key])) return key;
    }
  }
  return 'flags';
}

/**
 * Renders the StructuredObjectEditor component.
 * @param {{ field: string, value: any, onChange: Function, statKeys?: Array<any> }} props - Component props.
 * @returns {JSX.Element}
 */
function StructuredObjectEditor({ field, value, onChange, statKeys = DEFAULT_STAT_KEYS }) {
  const [rawMode, setRawMode] = useState(false);
  const [rawDraft, setRawDraft] = useState('');
  const [rawError, setRawError] = useState(null);
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');

  if (rawMode) {
    const text = rawDraft !== '' ? rawDraft : JSON.stringify(value, null, 2);
    return (
      <div className="ps-flex-col-xs">
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            size="small"
            variant="ghost"
            onClick={() => {
              setRawMode(false);
              setRawDraft('');
              setRawError(null);
            }}
          >
            Structured View
          </Button>
        </div>
        <textarea
          rows={4}
          className="ps-input ps-code"
          value={text}
          aria-invalid={Boolean(rawError)}
          onChange={e => {
            const nextText = e.target.value;
            setRawDraft(nextText);
            try {
              const parsed = JSON.parse(nextText);
              setRawError(null);
              onChange(parsed);
            } catch (err) {
              setRawError(err?.message || 'Invalid JSON');
            }
          }}
        />
        {rawError && <span className="rpg-db-editor__missing">{rawError}</span>}
      </div>
    );
  }

  // 1. Modifiers array: [{ stat, op, value }]
  if (field === 'modifiers' && Array.isArray(value)) {
    return (
      <div className="ps-flex-col-tight">
        <div className="ps-row-between">
          <Button
            size="small"
            variant="secondary"
            onClick={() =>
              onChange([...value, { stat: statKeys[0] || 'atk', op: 'add', value: 5 }])
            }
          >
            + Add Modifier
          </Button>
          <Button size="small" variant="ghost" onClick={() => setRawMode(true)}>
            Raw JSON
          </Button>
        </div>
        {value.map((mod, idx) => (
          <div
            key={idx}
            style={{ display: 'grid', gridTemplateColumns: '1fr 80px 80px auto', gap: 4 }}
          >
            <select
              className="ps-input"
              value={mod?.stat || 'atk'}
              onChange={e =>
                onChange(value.map((m, i) => (i === idx ? { ...m, stat: e.target.value } : m)))
              }
            >
              {Array.from(new Set([...statKeys, mod?.stat].filter(Boolean))).map(st => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              className="ps-input"
              value={mod?.op || 'add'}
              onChange={e =>
                onChange(value.map((m, i) => (i === idx ? { ...m, op: e.target.value } : m)))
              }
            >
              <option value="add">+ add</option>
              <option value="mul">× mul</option>
              <option value="set">= set</option>
            </select>
            <input
              type="number"
              step="0.05"
              className="ps-input"
              value={mod?.value ?? 0}
              onChange={e =>
                onChange(
                  value.map((m, i) =>
                    i === idx ? { ...m, value: Number(e.target.value) || 0 } : m
                  )
                )
              }
            />
            <Button
              size="small"
              variant="ghost"
              onClick={() => onChange(value.filter((_, i) => i !== idx))}
            >
              ×
            </Button>
          </div>
        ))}
      </div>
    );
  }

  // 2. String arrays (tags, rewards)
  if (Array.isArray(value) && value.every(v => typeof v === 'string')) {
    return (
      <div className="ps-flex-col-tight">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          {value.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '2px 8px',
                borderRadius: 99,
                background: 'rgba(99,102,241,0.18)',
                fontSize: 11,
              }}
            >
              {item}
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
                onClick={() => onChange(value.filter((_, i) => i !== idx))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="ps-row-tight">
          <input
            type="text"
            className="ps-input"
            placeholder="Add tag / entry…"
            value={newVal}
            onChange={e => setNewVal(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && newVal.trim()) {
                e.preventDefault();
                onChange([...value, newVal.trim()]);
                setNewVal('');
              }
            }}
          />
          <Button
            size="small"
            variant="secondary"
            onClick={() => {
              if (!newVal.trim()) return;
              onChange([...value, newVal.trim()]);
              setNewVal('');
            }}
          >
            Add
          </Button>
          <Button size="small" variant="ghost" onClick={() => setRawMode(true)}>
            Raw JSON
          </Button>
        </div>
      </div>
    );
  }

  // 3. Overlay / visualOverlay object: { slot, src, tint }
  if (
    (field === 'overlayLayer' || field === 'visualOverlay') &&
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    return (
      <div className="ps-flex-col-tight">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 90px auto', gap: 6 }}>
          <input
            type="text"
            className="ps-input"
            placeholder="slot (e.g. armor)"
            value={value.slot || ''}
            onChange={e => onChange({ ...value, slot: e.target.value })}
          />
          <input
            type="text"
            className="ps-input"
            placeholder="src (sprites/overlays/...)"
            value={value.src || ''}
            onChange={e => onChange({ ...value, src: e.target.value })}
          />
          <input
            type="text"
            className="ps-input"
            placeholder="#ffffff"
            value={value.tint || '#ffffff'}
            onChange={e => onChange({ ...value, tint: e.target.value })}
          />
          <Button size="small" variant="ghost" onClick={() => setRawMode(true)}>
            JSON
          </Button>
        </div>
      </div>
    );
  }

  // 4. Key-value maps (stats, baseStats, defaultState, tickEffect, or any plain object)
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value);
    const isNumericMap = field === 'stats' || field === 'baseStats';
    return (
      <div className="ps-flex-col-tight">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap: 6,
          }}
        >
          {entries.map(([k, v]) => (
            <div
              key={k}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 6px',
                border: '1px solid var(--color-border-subtle, #2d3748)',
                borderRadius: 4,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 600, minWidth: 42 }}>{k}</span>
              {typeof v === 'boolean' ? (
                <input
                  type="checkbox"
                  checked={v}
                  onChange={e => onChange({ ...value, [k]: e.target.checked })}
                />
              ) : (
                <input
                  type={typeof v === 'number' || isNumericMap ? 'number' : 'text'}
                  className="ps-input"
                  style={{ padding: '2px 4px', fontSize: 12, flex: 1, minWidth: 0 }}
                  value={v ?? ''}
                  onChange={e => {
                    const nextV =
                      typeof v === 'number' || isNumericMap
                        ? Number(e.target.value) || 0
                        : e.target.value;
                    onChange({ ...value, [k]: nextV });
                  }}
                />
              )}
              <button
                type="button"
                aria-label={`Remove ${k}`}
                style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer' }}
                onClick={() => {
                  const copy = { ...value };
                  delete copy[k];
                  onChange(copy);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="ps-row-tight">
          <input
            type="text"
            className="ps-input"
            list={isNumericMap ? 'rpgdb-stat-keys' : undefined}
            placeholder={isNumericMap ? 'stat (e.g. atk)' : 'key'}
            value={newKey}
            onChange={e => setNewKey(e.target.value)}
            style={{ flex: 1 }}
          />
          <input
            type={isNumericMap ? 'number' : 'text'}
            className="ps-input"
            placeholder={isNumericMap ? '0' : 'value'}
            value={newVal}
            onChange={e => setNewVal(e.target.value)}
            style={{ width: 90 }}
          />
          <Button
            size="small"
            variant="secondary"
            onClick={() => {
              const k = newKey.trim();
              if (!k) return;
              let parsedVal = newVal;
              if (isNumericMap) parsedVal = Number(newVal) || 0;
              else if (newVal === 'true') parsedVal = true;
              else if (newVal === 'false') parsedVal = false;
              else if (newVal !== '' && !Number.isNaN(Number(newVal))) parsedVal = Number(newVal);
              onChange({ ...value, [k]: parsedVal });
              setNewKey('');
              setNewVal('');
            }}
          >
            + Add
          </Button>
          <Button size="small" variant="ghost" onClick={() => setRawMode(true)}>
            Raw JSON
          </Button>
        </div>
      </div>
    );
  }

  // Fallback to raw JSON toggle
  return (
    <Button size="small" variant="ghost" onClick={() => setRawMode(true)}>
      Edit JSON
    </Button>
  );
}

StructuredObjectEditor.propTypes = {
  field: PropTypes.string.isRequired,
  value: PropTypes.any,
  onChange: PropTypes.func.isRequired,
  statKeys: PropTypes.arrayOf(PropTypes.string),
};

/**
 * Renders the RPGDatabaseEditor component.
 * @param {{ documentPath?: string, filePath?: string, content?: any, packageFiles?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function RPGDatabaseEditor({
  documentPath = null,
  filePath = 'data/classes.json',
  content = '[]',
  packageFiles = null,
  assets = null,
  onOpenAsset = null,
  onCreateAsset = null,
  onOpenTool = null,
  onOpenSaveSettings = null,
  onSelectTable = null,
  onSave,
  onRegisterUndoHandler = null,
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
  const {
    current: rows,
    index: historyIndex,
    entries: historyEntries,
    canUndo,
    canRedo,
    commit: commitHistory,
    reset: resetHistory,
    undo: historyUndo,
    redo: historyRedo,
  } = useUndoHistory(initialRows, { maxHistory: 50, debounceMs: 300 });

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    setTableKey(initialKey);
    resetHistory(initialRows);
    setSelectedIndex(0);
    setSaveError(null);
    setDirty(false);
  }, [filePath, initialKey, initialRows, resetHistory]);

  const safeRows = useMemo(() => (Array.isArray(rows) ? rows : []), [rows]);
  const selected = safeRows[selectedIndex] || null;

  const commitRows = useCallback(
    (nextRows, opts) => {
      commitHistory(nextRows, opts);
      setSaveError(null);
      setDirty(true);
    },
    [commitHistory]
  );

  const undo = useCallback(() => {
    if (!canUndo) return;
    historyUndo();
    setSaveError(null);
    setDirty(true);
  }, [canUndo, historyUndo]);

  const redo = useCallback(() => {
    if (!canRedo) return;
    historyRedo();
    setSaveError(null);
    setDirty(true);
  }, [canRedo, historyRedo]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const tableLabel = TABLE_SCHEMAS[tableKey]?.label || 'Database';
  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `rpgdb_u_${historyIndex - i}`,
        label: `${tableLabel} edit #${historyIndex - i}`,
      })),
    [historyIndex, tableLabel]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyEntries.length - 1 - historyIndex) }, (_, i) => ({
        id: `rpgdb_r_${historyIndex + 1 + i}`,
        label: `${tableLabel} edit #${historyIndex + 1 + i}`,
      })),
    [historyEntries.length, historyIndex, tableLabel]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: `State DB (${tableLabel})`,
    canUndo,
    canRedo,
    undoLabel: canUndo ? `${tableLabel} edit` : null,
    redoLabel: canRedo ? `${tableLabel} edit` : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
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
  }, [onRegisterUndoHandler]);

  const updateRowField = (field, value) => {
    const isTextLike = typeof value === 'string' || typeof value === 'number';
    commitRows(
      safeRows.map((row, idx) => (idx === selectedIndex ? { ...row, [field]: value } : row)),
      { debounced: isTextLike }
    );
  };

  const handleAddRow = () => {
    const schema = TABLE_SCHEMAS[tableKey] || TABLE_SCHEMAS.classes;
    const next = [...safeRows, schema.defaultRow()];
    commitRows(next);
    setSelectedIndex(next.length - 1);
  };

  const handleDuplicateRow = () => {
    if (!selected) return;
    const copy = JSON.parse(JSON.stringify(selected));
    const existingIds = new Set(safeRows.map(r => r?.id).filter(Boolean));
    const base = `${copy.id || 'entry'}_copy`;
    let candidate = base;
    let suffix = 2;
    while (existingIds.has(candidate)) {
      candidate = `${base}_${suffix++}`;
    }
    copy.id = candidate;
    if (copy.name) copy.name = `${copy.name} (Copy)`;
    if (copy.title) copy.title = `${copy.title} (Copy)`;
    const next = [...safeRows];
    next.splice(selectedIndex + 1, 0, copy);
    commitRows(next);
    setSelectedIndex(selectedIndex + 1);
  };

  const handleDeleteRow = () => {
    if (!selected) return;
    const next = safeRows.filter((_, idx) => idx !== selectedIndex);
    commitRows(next);
    setSelectedIndex(Math.max(0, selectedIndex - 1));
  };

  const handleSave = useCallback(async () => {
    const isWrappedObject =
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Array.isArray(parsed[initialKey]);
    const payload = isWrappedObject ? { ...parsed, [initialKey]: safeRows } : safeRows;
    const serialized = JSON.stringify(payload, null, 2);
    setSaveError(null);
    try {
      if (typeof onSave === 'function') await onSave(serialized, tableKey);
      setDirty(false);
    } catch (err) {
      setSaveError(err?.message || 'Failed to save database entries.');
    }
  }, [parsed, initialKey, safeRows, onSave, tableKey]);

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
    if (
      field === 'cutawayScript' ||
      field === 'vfxScript' ||
      field === 'script' ||
      field === 'linkedCutscene' ||
      field === 'linkedScript' ||
      field === 'entryCutscene' ||
      field === 'modelPath'
    ) {
      const exists = Array.isArray(packageFiles) ? packageFiles.includes(val) : null;
      return { targetPath: val, exists };
    }
    if (field === 'unlockFlag') {
      const exists = Array.isArray(packageFiles) ? packageFiles.includes('data/flags.json') : null;
      return { targetPath: 'data/flags.json', exists };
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
      characters: files.filter(p => /^characters\/[^/]+\.json$/i.test(p)).sort(),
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

  const assetUriByPath = useMemo(() => {
    const map = new Map();
    for (const a of Array.isArray(assets) ? assets : []) {
      if (a?.path && a?.uri) map.set(a.path, a.uri);
    }
    return map;
  }, [assets]);

  const resolvePreviewUri = (field, val) => {
    if (!val || typeof val !== 'string' || assetUriByPath.size === 0) return null;
    if (field === 'src' || field === 'portraitSrc') {
      return assetUriByPath.get(val) || assetUriByPath.get(`textures/${val}`) || null;
    }
    if (field === 'sprite' || field === 'spriteId') {
      const clean = val.replace(/^sprites\//, '').replace(/\.json$/i, '');
      return (
        assetUriByPath.get(`textures/sprites/${clean}.png`) ||
        assetUriByPath.get(`sprites/${clean}.png`) ||
        null
      );
    }
    return null;
  };

  const findQuickFixTarget = (field, val) => {
    const pool =
      field === 'mapId'
        ? pkgSuggestions.mapId
        : field === 'sprite' || field === 'spriteId'
          ? pkgSuggestions.sprite
          : field === 'src' || field === 'portraitSrc'
            ? pkgSuggestions.src
            : pkgSuggestions.script;
    if (!pool.length) return null;
    const base = String(val || '')
      .split('/')
      .pop()
      .toLowerCase();
    return pool.find(p => p.toLowerCase().endsWith(base)) || pool[0] || null;
  };

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return safeRows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        if (!q) return true;
        return `${row.name || ''} ${row.title || ''} ${row.id || ''}`.toLowerCase().includes(q);
      });
  }, [safeRows, filterText]);

  const isGameStateTable = tableKey === 'flags' || tableKey === 'state-schema';
  const isRosterView = tableKey === 'characters';

  const topbar = (
    <div className="rpg-db-editor__topbar">
      <div className="rpg-db-editor__tabs" role="tablist" aria-label="Database tables">
        {Object.entries(TABLE_SCHEMAS).map(([key, schema]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tableKey === key}
            title={schema.group}
            className={`rpg-db-editor__tab${tableKey === key ? ' is-active' : ''}`}
            onClick={() => {
              if (key === 'characters') {
                setTableKey('characters');
              } else if (typeof onSelectTable === 'function') {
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
        {isGameStateTable && (onOpenSaveSettings || onOpenTool) && (
          <Button
            size="small"
            variant="secondary"
            onClick={() =>
              onOpenSaveSettings ? onOpenSaveSettings() : onOpenTool?.('project-settings')
            }
            title="Configure runtime player save slots and autosave interval"
          >
            Game Save Settings
          </Button>
        )}
        {onOpenTool &&
          ['characters', 'classes', 'items', 'statuses', 'outfits', 'skills'].includes(
            tableKey
          ) && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenTool('character-builder')}
              title="Open Character Builder"
            >
              Character Designer
            </Button>
          )}
        {!isRosterView && (
          <>
            <Button size="small" variant="ghost" disabled={!canUndo} onClick={undo}>
              Undo
            </Button>
            <Button size="small" variant="ghost" disabled={!canRedo} onClick={redo}>
              Redo
            </Button>
            <Button size="small" variant="secondary" onClick={handleAddRow}>
              + Add Entry
            </Button>
            <Button size="small" variant={dirty ? 'primary' : 'secondary'} onClick={handleSave}>
              {dirty ? 'Save*' : 'Saved'}
            </Button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="rpg-db-editor">
      <ToolInspectorLayout
        header={topbar}
        stage={
          <>
            {isGameStateTable && (
              <div
                style={{
                  padding: '6px 12px',
                  fontSize: 11,
                  background: 'rgba(99,102,241,0.1)',
                  borderBottom: '1px solid var(--color-border-subtle, #2d3748)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>
                  <strong>Game State &amp; Saves:</strong> Flags (<code>data/flags.json</code>) and
                  Save Links (<code>data/state-schema.json</code>) define what persists in player
                  save slots.
                </span>
              </div>
            )}

            {saveError && (
              <div
                role="alert"
                className="rpg-db-editor__missing"
                style={{ padding: '6px 12px', fontSize: 12 }}
              >
                {saveError}
              </div>
            )}

            {isRosterView ? (
              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="ps-row-between">
                  <h3 className="ps-m-0">
                    Project Characters Roster ({pkgSuggestions.characters.length})
                  </h3>
                  {onOpenTool && (
                    <Button
                      size="small"
                      variant="primary"
                      onClick={() => onOpenTool('character-builder')}
                    >
                      Open Character Builder
                    </Button>
                  )}
                </div>
                {pkgSuggestions.characters.length === 0 ? (
                  <div className="rpg-db-editor__empty">
                    No character files found in <code>characters/*.json</code> yet. Use Character
                    Builder to create your first hero or NPC.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {pkgSuggestions.characters.map(cf => {
                      const id = cf.replace(/^characters\//, '').replace(/\.json$/i, '');
                      return (
                        <div
                          key={cf}
                          style={{
                            padding: 10,
                            borderRadius: 6,
                            border: '1px solid var(--color-border-subtle, #2d3748)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <div>
                            <strong>{id}</strong>
                            <div className="ps-text-xs-muted">{cf}</div>
                          </div>
                          {onOpenAsset && (
                            <Button
                              size="small"
                              variant="secondary"
                              onClick={() => onOpenAsset(cf)}
                            >
                              Edit
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="rpg-db-editor__workspace">
                <aside className="rpg-db-editor__sidebar">
                  <div className="rpg-db-editor__sidebar-head">
                    <div className="rpg-db-editor__sidebar-title">
                      <span>{TABLE_SCHEMAS[tableKey]?.label || 'Entries'}</span>
                      <span>{safeRows.length}</span>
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
                    {safeRows.length === 0 && (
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
                        <h3>
                          {selected.name || selected.title || selected.id || 'Selected Entry'}
                        </h3>
                        <div className="ps-row-gap-md">
                          <Button size="small" variant="secondary" onClick={handleDuplicateRow}>
                            Duplicate
                          </Button>
                          <Button size="small" variant="danger" onClick={handleDeleteRow}>
                            Delete Entry
                          </Button>
                        </div>
                      </div>
                      <div className="rpg-db-editor__fields">
                        {Object.entries(selected).map(([field, val]) => {
                          const isObj = val !== null && typeof val === 'object';
                          const xref = !isObj ? resolveCrossRef(field, val) : null;
                          return (
                            <div
                              key={field}
                              className={`rpg-db-editor__field${isObj ? ' rpg-db-editor__field--wide' : ''}`}
                            >
                              <span className="rpg-db-editor__field-label">{field}</span>
                              {isObj ? (
                                <StructuredObjectEditor
                                  field={field}
                                  value={val}
                                  onChange={nextVal => updateRowField(field, nextVal)}
                                />
                              ) : typeof val === 'boolean' ? (
                                <input
                                  type="checkbox"
                                  checked={val}
                                  onChange={e => updateRowField(field, e.target.checked)}
                                />
                              ) : (
                                <>
                                  <div className="rpg-db-editor__xref-row">
                                    {resolvePreviewUri(field, val) && (
                                      <img
                                        src={resolvePreviewUri(field, val)}
                                        alt={`${field} preview`}
                                        width={28}
                                        height={28}
                                        style={{
                                          objectFit: 'contain',
                                          imageRendering: 'pixelated',
                                          borderRadius: 4,
                                          border: '1px solid var(--color-border-subtle)',
                                          background: 'var(--color-bg-base)',
                                          flexShrink: 0,
                                        }}
                                      />
                                    )}
                                    <input
                                      type={typeof val === 'number' ? 'number' : 'text'}
                                      className="ps-input"
                                      list={
                                        field === 'mapId'
                                          ? 'rpgdb-list-mapId'
                                          : field === 'cutawayScript' ||
                                              field === 'vfxScript' ||
                                              field === 'script' ||
                                              field === 'linkedCutscene' ||
                                              field === 'linkedScript' ||
                                              field === 'entryCutscene'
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
                                            const num = Number(raw);
                                            if (Number.isFinite(num)) updateRowField(field, num);
                                          }
                                        } else {
                                          updateRowField(field, e.target.value);
                                        }
                                      }}
                                    />
                                    {xref && onOpenAsset && (
                                      <Button
                                        size="small"
                                        variant="ghost"
                                        onClick={() => onOpenAsset(xref.targetPath)}
                                      >
                                        Open
                                      </Button>
                                    )}
                                    {xref &&
                                      xref.exists === false &&
                                      findQuickFixTarget(field, val) && (
                                        <Button
                                          size="small"
                                          variant="secondary"
                                          title={`Replace broken reference with ${findQuickFixTarget(field, val)}`}
                                          onClick={() =>
                                            updateRowField(field, findQuickFixTarget(field, val))
                                          }
                                        >
                                          Quick Fix
                                        </Button>
                                      )}
                                    {xref && xref.exists === false && onCreateAsset && (
                                      <Button
                                        size="small"
                                        variant="ghost"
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
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="rpg-db-editor__empty">Select or create an entry to edit.</div>
                  )}
                </div>
              </div>
            )}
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
            <datalist id="rpgdb-stat-keys">
              {DEFAULT_STAT_KEYS.map(st => (
                <option key={st} value={st} />
              ))}
            </datalist>
          </>
        }
      />
    </div>
  );
}

RPGDatabaseEditor.propTypes = {
  documentPath: PropTypes.string,
  filePath: PropTypes.string,
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.array, PropTypes.object]),
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  assets: PropTypes.arrayOf(PropTypes.shape({ path: PropTypes.string, uri: PropTypes.string })),
  onOpenAsset: PropTypes.func,
  onCreateAsset: PropTypes.func,
  onOpenTool: PropTypes.func,
  onOpenSaveSettings: PropTypes.func,
  onSave: PropTypes.func,
  onSelectTable: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
