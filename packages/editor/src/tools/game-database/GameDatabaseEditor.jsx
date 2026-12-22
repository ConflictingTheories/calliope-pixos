import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Copy,
  Database,
  ExternalLink,
  Plus,
  Table2,
  SlidersHorizontal,
  Code2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button, SegmentedControl, ToolInspectorLayout } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToast } from '../../shared/components/Toast.jsx';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../../shared/components/ContextMenu.jsx';
import './GameDatabaseEditor.css';

import {
  GENRE_SCHEMA_PRESETS,
  TABLE_GROUPS,
  TABLE_SCHEMAS,
  FIELD_ENUM_OPTIONS,
  CUSTOM_FIELD_TYPES,
  humanizeField,
  detectTableKey,
} from './gameDatabaseSchemas.js';
import StructuredObjectEditor from './StructuredObjectEditor.jsx';

/**
 * @param {{ documentPath?: string, filePath?: string, content?: any, packageFiles?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function GameDatabaseEditor({
  documentPath = null,
  filePath = 'data/flags.json',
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
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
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

  const [schemaPresetId, setSchemaPresetId] = useState('general');
  const [viewMode, setViewMode] = useState('inspector'); // 'inspector' | 'table' | 'json'
  const [rawJsonDraft, setRawJsonDraft] = useState('');
  const [rawJsonError, setRawJsonError] = useState(null);

  // Custom field builder state
  const [addingField, setAddingField] = useState(false);
  const [customFieldName, setCustomFieldName] = useState('');
  const [customFieldType, setCustomFieldType] = useState('text');
  const [applyFieldToAll, setApplyFieldToAll] = useState(true);

  // Custom table creator state
  const [creatingTable, setCreatingTable] = useState(false);
  const [newTableSlug, setNewTableSlug] = useState('');

  const activePreset = GENRE_SCHEMA_PRESETS[schemaPresetId] || GENRE_SCHEMA_PRESETS.general;
  const activeStatKeys = activePreset.statKeys;
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [onlyBrokenRefs, setOnlyBrokenRefs] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    setTableKey(initialKey);
    resetHistory(initialRows);
    setSelectedIndex(0);
    setSaveError(null);
    setRawJsonDraft('');
    setRawJsonError(null);
    setDirty(false);
  }, [filePath, initialKey, initialRows, resetHistory]);

  const safeRows = useMemo(() => (Array.isArray(rows) ? rows : []), [rows]);
  const selected = safeRows[selectedIndex] || null;

  // Discover custom data/*.json tables in packageFiles not in built-in TABLE_SCHEMAS
  const customTableKeys = useMemo(() => {
    const files = Array.isArray(packageFiles) ? packageFiles : [];
    const builtIns = new Set([...Object.keys(TABLE_SCHEMAS), 'character-schema']);
    const found = [];
    for (const p of files) {
      const m = p.match(/^data\/([a-z0-9_-]+)\.json$/i);
      if (m && !builtIns.has(m[1])) found.push(m[1]);
    }
    if (!builtIns.has(tableKey) && !found.includes(tableKey)) found.push(tableKey);
    return found.sort();
  }, [packageFiles, tableKey]);

  const activeSchema = useMemo(() => {
    if (TABLE_SCHEMAS[tableKey]) return TABLE_SCHEMAS[tableKey];
    const pretty = humanizeField(tableKey);
    return {
      label: pretty,
      groupId: 'custom',
      group: 'Custom Tables',
      fileName: `data/${tableKey}.json`,
      description: `Custom data table stored in data/${tableKey}.json. Add any fields you need for your game.`,
      defaultRow: () => ({
        id: `${tableKey}_${Date.now()}`,
        name: `New ${pretty} Entry`,
        tags: [],
        notes: '',
      }),
    };
  }, [tableKey]);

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

  const tableLabel = activeSchema.label || 'Database';
  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `gamedb_u_${historyIndex - i}`,
        label: `${tableLabel} edit #${historyIndex - i}`,
      })),
    [historyIndex, tableLabel]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyEntries.length - 1 - historyIndex) }, (_, i) => ({
        id: `gamedb_r_${historyIndex + 1 + i}`,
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
      keymap.register('gamedb.undo', 'ctrl+z', () => undoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('gamedb.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
      keymap.register('gamedb.redo-alt', 'ctrl+y', () => redoRef.current?.(), {
        when: isActive,
        priority: 10,
      }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  const updateRowFieldAt = (rowIdx, field, value) => {
    const isTextLike = typeof value === 'string' || typeof value === 'number';
    commitRows(
      safeRows.map((row, idx) => (idx === rowIdx ? { ...row, [field]: value } : row)),
      { debounced: isTextLike }
    );
  };

  const updateRowField = (field, value) => updateRowFieldAt(selectedIndex, field, value);

  const handleRemoveField = field => {
    if (!selected || field === 'id') return;
    commitRows(
      safeRows.map((row, idx) => {
        if (idx !== selectedIndex) return row;
        const next = { ...row };
        delete next[field];
        return next;
      })
    );
    toast.info(`Removed field "${field}" — press Ctrl+Z to undo`);
  };

  const handleCommitCustomField = () => {
    const cleanKey = customFieldName
      .trim()
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .replace(/^_+/, '');
    if (!cleanKey) return;
    const typeSpec =
      CUSTOM_FIELD_TYPES.find(t => t.id === customFieldType) || CUSTOM_FIELD_TYPES[0];
    const makeInitial = () => structuredClone(typeSpec.initial);

    const nextRows = safeRows.map((row, idx) => {
      if (!applyFieldToAll && idx !== selectedIndex) return row;
      if (Object.prototype.hasOwnProperty.call(row, cleanKey)) return row;
      return { ...row, [cleanKey]: makeInitial() };
    });
    commitRows(nextRows);
    setCustomFieldName('');
    setAddingField(false);
    toast.success(
      applyFieldToAll
        ? `Added custom field "${cleanKey}" to all ${safeRows.length} entries`
        : `Added custom field "${cleanKey}"`
    );
  };

  const handleCreateCustomTable = () => {
    const slug = newTableSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!slug) return;
    setNewTableSlug('');
    setCreatingTable(false);
    if (typeof onSelectTable === 'function') {
      onSelectTable(slug);
    } else {
      setTableKey(slug);
      resetHistory([]);
      setSelectedIndex(0);
    }
  };

  const handleAddRow = () => {
    const baseRow = activeSchema.defaultRow(activePreset);
    // Preserve any custom fields already defined on existing rows in this table
    const templateRow = { ...baseRow };
    if (safeRows.length > 0 && typeof safeRows[0] === 'object') {
      for (const [k, v] of Object.entries(safeRows[0])) {
        if (!Object.prototype.hasOwnProperty.call(templateRow, k)) {
          templateRow[k] =
            typeof v === 'boolean'
              ? false
              : typeof v === 'number'
                ? 0
                : Array.isArray(v)
                  ? []
                  : v && typeof v === 'object'
                    ? {}
                    : '';
        }
      }
    }
    const next = [...safeRows, templateRow];
    commitRows(next);
    setSelectedIndex(next.length - 1);
  };

  const handleDuplicateRow = explicitIndex => {
    const targetIdx = typeof explicitIndex === 'number' ? explicitIndex : selectedIndex;
    const targetRow = safeRows[targetIdx];
    if (!targetRow) return;
    const copy = structuredClone(targetRow);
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
    next.splice(targetIdx + 1, 0, copy);
    commitRows(next);
    setSelectedIndex(targetIdx + 1);
  };

  const handleDeleteRow = explicitIndex => {
    const targetIdx = typeof explicitIndex === 'number' ? explicitIndex : selectedIndex;
    const targetRow = safeRows[targetIdx];
    if (!targetRow) return;
    const label = targetRow.name || targetRow.title || targetRow.key || targetRow.id || 'entry';
    const next = safeRows.filter((_, idx) => idx !== targetIdx);
    commitRows(next);
    setSelectedIndex(Math.max(0, targetIdx - 1));
    toast.info(`Deleted "${label}" — press Ctrl+Z to undo`);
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
      toast.success(`Saved ${activeSchema.label || tableKey}`);
    } catch (err) {
      const msg = err?.message || 'Failed to save database entries.';
      setSaveError(msg);
      toast.error(msg);
    }
  }, [parsed, initialKey, safeRows, onSave, tableKey, activeSchema.label, toast]);

  const effectivePath = documentPath || filePath;

  useEffect(() => {
    if (!effectivePath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: effectivePath, dirty } })
    );
  }, [effectivePath, dirty]);

  useShellSave(effectivePath, () => (dirty ? handleSave() : undefined));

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

  const countRowBrokenRefs = row => {
    if (!row || typeof row !== 'object' || !Array.isArray(packageFiles)) return 0;
    let broken = 0;
    for (const [f, v] of Object.entries(row)) {
      if (v && typeof v === 'string') {
        const ref = resolveCrossRef(f, v);
        if (ref && ref.exists === false) broken += 1;
      }
    }
    return broken;
  };

  const resolveRowThumb = row => {
    if (!row || typeof row !== 'object' || assetUriByPath.size === 0) return null;
    for (const f of ['portraitSrc', 'src', 'sprite', 'spriteId']) {
      const uri = resolvePreviewUri(f, row[f]);
      if (uri) return uri;
    }
    if (row.overlayLayer?.src) {
      const uri = resolvePreviewUri('src', row.overlayLayer.src);
      if (uri) return uri;
    }
    return null;
  };

  const brokenRowsTotal = safeRows.reduce(
    (acc, row) => acc + (countRowBrokenRefs(row) > 0 ? 1 : 0),
    0
  );

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return safeRows
      .map((row, idx) => ({ row, idx, brokenCount: countRowBrokenRefs(row) }))
      .filter(({ row, brokenCount }) => {
        if (onlyBrokenRefs && brokenCount === 0) return false;
        if (!q) return true;
        return `${row.name || ''} ${row.title || ''} ${row.id || ''} ${row.key || ''}`
          .toLowerCase()
          .includes(q);
      });
  }, [safeRows, filterText, onlyBrokenRefs, packageFiles]);

  // Columns for spreadsheet Table View (up to 6 scalar fields)
  const tableColumns = useMemo(() => {
    const keys = [];
    for (const r of safeRows) {
      if (!r || typeof r !== 'object') continue;
      for (const [k, v] of Object.entries(r)) {
        if (v !== null && typeof v === 'object') continue;
        if (!keys.includes(k)) keys.push(k);
      }
    }
    return keys.slice(0, 6);
  }, [safeRows]);

  const isGameStateTable = tableKey === 'flags' || tableKey === 'state-schema';
  const isRosterView = tableKey === 'characters';
  const isCharacterMechanicTable = [
    'characters',
    'classes',
    'items',
    'statuses',
    'outfits',
    'skills',
  ].includes(tableKey);

  const selectTable = key => {
    if (key === 'characters') {
      setTableKey('characters');
    } else if (typeof onSelectTable === 'function') {
      onSelectTable(key);
    } else {
      setTableKey(key);
    }
  };

  const topbar = (
    <div className="game-db-editor__topbar">
      <div className="game-db-editor__brand">
        <Database size={15} aria-hidden="true" />
        <span className="game-db-editor__title">State &amp; Game Database</span>
        <span className="game-db-editor__file-pill">{activeSchema.fileName}</span>
      </div>

      <div className="game-db-editor__actions">
        {!isRosterView && (
          <SegmentedControl
            ariaLabel="Database view mode"
            value={viewMode}
            onChange={mode => {
              setViewMode(mode);
              if (mode === 'json') {
                setRawJsonDraft(JSON.stringify(safeRows, null, 2));
                setRawJsonError(null);
              }
            }}
            options={[
              { value: 'inspector', label: 'Inspector', icon: <SlidersHorizontal size={12} /> },
              { value: 'table', label: 'Table', icon: <Table2 size={12} /> },
              { value: 'json', label: 'JSON', icon: <Code2 size={12} /> },
            ]}
          />
        )}

        {!isRosterView && !isGameStateTable && (
          <select
            aria-label="Genre schema preset"
            title="Choose stat & entry template preset for new entries"
            className="ps-input game-db__compact-select"
            value={schemaPresetId}
            onChange={e => setSchemaPresetId(e.target.value)}
          >
            {Object.entries(GENRE_SCHEMA_PRESETS).map(([pid, p]) => (
              <option key={pid} value={pid}>
                Template: {p.label}
              </option>
            ))}
          </select>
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
              <Plus size={12} /> Add Entry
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
    <div ref={rootRef} className="game-db-editor">
      <ToolInspectorLayout
        header={topbar}
        stage={
          <div className="game-db-editor__shell">
            {/* Left Grouped Tables Rail */}
            <nav className="game-db-editor__rail" role="tablist" aria-label="Database tables">
              {TABLE_GROUPS.map(group => {
                const items = Object.entries(TABLE_SCHEMAS).filter(
                  ([, s]) => s.groupId === group.id
                );
                return (
                  <div key={group.id} className="game-db-editor__rail-group">
                    <div className="game-db-editor__rail-heading">{group.label}</div>
                    {items.map(([key, schema]) => {
                      const hasFile =
                        key === 'characters'
                          ? pkgSuggestions.characters.length > 0
                          : Array.isArray(packageFiles) && packageFiles.includes(schema.fileName);
                      return (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={tableKey === key}
                          className={`game-db-editor__rail-item${tableKey === key ? ' is-active' : ''}`}
                          onClick={() => selectTable(key)}
                        >
                          <span className="game-db-editor__rail-label">{schema.label}</span>
                          {hasFile && (
                            <span className="game-db-editor__rail-dot" title="In project" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}

              <div className="game-db-editor__rail-group">
                <div className="game-db-editor__rail-heading-row">
                  <span className="game-db-editor__rail-heading">Custom Tables</span>
                  <button
                    type="button"
                    className="game-db-editor__rail-add"
                    title="Create a custom data/*.json table"
                    onClick={() => setCreatingTable(v => !v)}
                  >
                    <Plus size={12} />
                  </button>
                </div>
                {creatingTable && (
                  <div className="game-db-editor__new-table-box">
                    <input
                      type="text"
                      className="ps-input"
                      aria-label="New table name"
                      placeholder="e.g. quests, recipes"
                      value={newTableSlug}
                      onChange={e => setNewTableSlug(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleCreateCustomTable();
                        if (e.key === 'Escape') setCreatingTable(false);
                      }}
                    />
                    <Button size="small" variant="primary" onClick={handleCreateCustomTable}>
                      Create
                    </Button>
                  </div>
                )}
                {customTableKeys.map(ck => (
                  <button
                    key={ck}
                    type="button"
                    role="tab"
                    aria-selected={tableKey === ck}
                    className={`game-db-editor__rail-item${tableKey === ck ? ' is-active' : ''}`}
                    onClick={() => selectTable(ck)}
                  >
                    <span className="game-db-editor__rail-label">{humanizeField(ck)}</span>
                  </button>
                ))}
                {customTableKeys.length === 0 && !creatingTable && (
                  <div className="game-db-editor__rail-empty">
                    Click + to add custom tables (quests, shops, recipes…)
                  </div>
                )}
              </div>
            </nav>

            {/* Right Main Content Area */}
            <div className="game-db-editor__main">
              {/* Contextual Mental-Model & Cross-Tool Connection Strip */}
              <div className="game-db-editor__banner">
                <div className="game-db-editor__banner-text">
                  <strong>{activeSchema.label}:</strong> {activeSchema.description}
                </div>
                <div className="game-db-editor__banner-links">
                  {isGameStateTable && (onOpenSaveSettings || onOpenTool) && (
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() =>
                        onOpenSaveSettings ? onOpenSaveSettings() : onOpenTool?.('project-settings')
                      }
                    >
                      Save Slots Settings
                    </Button>
                  )}
                  {isCharacterMechanicTable && onOpenTool && (
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() => onOpenTool('character-builder')}
                    >
                      <ExternalLink size={11} /> Character Designer
                    </Button>
                  )}
                  {isCharacterMechanicTable && onOpenAsset && (
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() => onOpenAsset('data/character-schema.json')}
                    >
                      <Sparkles size={11} /> Character Schema
                    </Button>
                  )}
                  {tableKey === 'skills' && onOpenTool && (
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() => onOpenTool('vfx-skill-editor')}
                    >
                      <ExternalLink size={11} /> VFX Editor
                    </Button>
                  )}
                </div>
              </div>

              {saveError && (
                <div role="alert" className="game-db-editor__missing game-db__compact-btn">
                  {saveError}
                </div>
              )}

              {isRosterView ? (
                <div className="game-db__panel-pad">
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
                        Open Character Designer
                      </Button>
                    )}
                  </div>
                  {pkgSuggestions.characters.length === 0 ? (
                    <div className="game-db-editor__empty">
                      No character files found in <code>characters/*.json</code> yet. Use Character
                      Designer to create your first hero or NPC.
                    </div>
                  ) : (
                    <div className="game-db__cards-grid">
                      {pkgSuggestions.characters.map(cf => {
                        const id = cf.replace(/^characters\//, '').replace(/\.json$/i, '');
                        const rosterThumb =
                          resolvePreviewUri('sprite', id) ||
                          resolvePreviewUri('src', `textures/portraits/${id}.png`);
                        return (
                          <div key={cf} className="game-db-editor__roster-card">
                            <div className="game-db-editor__roster-main">
                              {rosterThumb && (
                                <img
                                  src={rosterThumb}
                                  alt={`${id} thumbnail`}
                                  width={28}
                                  height={28}
                                  className="game-db-editor__thumb"
                                />
                              )}
                              <div>
                                <strong>{id}</strong>
                                <div className="ps-text-xs-muted">{cf}</div>
                              </div>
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
              ) : viewMode === 'json' ? (
                <div className="game-db-editor__json-view">
                  <textarea
                    aria-label="Raw table JSON"
                    className="ps-input ps-code game-db-editor__json-textarea"
                    value={rawJsonDraft || JSON.stringify(safeRows, null, 2)}
                    onChange={e => {
                      const nextText = e.target.value;
                      setRawJsonDraft(nextText);
                      try {
                        const nextParsed = JSON.parse(nextText);
                        if (!Array.isArray(nextParsed)) {
                          setRawJsonError('Table JSON must be a JSON array of objects.');
                          return;
                        }
                        setRawJsonError(null);
                        commitRows(nextParsed, { debounced: true });
                      } catch (err) {
                        setRawJsonError(err?.message || 'Invalid JSON');
                      }
                    }}
                  />
                  {rawJsonError && <div className="game-db-editor__missing">{rawJsonError}</div>}
                </div>
              ) : viewMode === 'table' ? (
                <div className="game-db-editor__table-view">
                  <div className="game-db-editor__table-toolbar">
                    <input
                      type="search"
                      value={filterText}
                      onChange={e => setFilterText(e.target.value)}
                      placeholder="Filter database entries…"
                      aria-label="Filter database entries"
                      className="ps-input game-db__compact-input"
                    />
                    <span className="ps-text-xs-muted">
                      Showing {filteredRows.length} of {safeRows.length} entries · Click any row to
                      open full Inspector
                    </span>
                  </div>
                  <div className="game-db-editor__table-scroll">
                    <table className="game-db-editor__grid-table">
                      <thead>
                        <tr>
                          {tableColumns.map(col => (
                            <th key={col}>{humanizeField(col)}</th>
                          ))}
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRows.map(({ row, idx }) => (
                          <tr
                            key={row.id || idx}
                            className={idx === selectedIndex ? 'is-selected' : ''}
                            onClick={() => setSelectedIndex(idx)}
                          >
                            {tableColumns.map(col => {
                              const val = row[col];
                              return (
                                <td key={col}>
                                  {typeof val === 'boolean' ? (
                                    <input
                                      type="checkbox"
                                      checked={val}
                                      onChange={e => updateRowFieldAt(idx, col, e.target.checked)}
                                    />
                                  ) : (
                                    <input
                                      type={typeof val === 'number' ? 'number' : 'text'}
                                      className="ps-input game-db-editor__cell-input"
                                      value={val ?? ''}
                                      onChange={e =>
                                        updateRowFieldAt(
                                          idx,
                                          col,
                                          typeof val === 'number'
                                            ? Number(e.target.value) || 0
                                            : e.target.value
                                        )
                                      }
                                    />
                                  )}
                                </td>
                              );
                            })}
                            <td>
                              <Button
                                size="small"
                                variant="ghost"
                                onClick={e => {
                                  e.stopPropagation();
                                  setSelectedIndex(idx);
                                  setViewMode('inspector');
                                }}
                              >
                                Inspect
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {filteredRows.length === 0 && (
                      <div className="game-db-editor__empty">
                        No entries match. Click + Add Entry to create one.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="game-db-editor__workspace">
                  <aside className="game-db-editor__sidebar">
                    <div className="game-db-editor__sidebar-head">
                      <div className="game-db-editor__sidebar-title">
                        <span>{activeSchema.label}</span>
                        <span>{safeRows.length}</span>
                      </div>
                      <input
                        type="search"
                        value={filterText}
                        onChange={e => setFilterText(e.target.value)}
                        placeholder="Filter entries…"
                        aria-label="Filter database entries"
                        className="ps-input game-db__compact-input"
                      />
                      {brokenRowsTotal > 0 && (
                        <button
                          type="button"
                          className={`game-db-editor__filter-chip${onlyBrokenRefs ? ' is-active' : ''}`}
                          onClick={() => setOnlyBrokenRefs(v => !v)}
                          aria-pressed={onlyBrokenRefs}
                          title="Show only entries with broken asset references"
                        >
                          Broken refs ({brokenRowsTotal})
                        </button>
                      )}
                    </div>
                    <div className="game-db-editor__list">
                      {filteredRows.map(({ row, idx, brokenCount }) => {
                        const rowThumb = resolveRowThumb(row);
                        return (
                          <button
                            key={row.id || idx}
                            type="button"
                            className={`game-db-editor__row${idx === selectedIndex ? ' is-selected' : ''}`}
                            onClick={() => setSelectedIndex(idx)}
                            onContextMenu={e => openContextMenu(e, { row, idx, brokenCount })}
                          >
                            <span className="game-db-editor__row-inner">
                              {rowThumb && (
                                <img
                                  src={rowThumb}
                                  alt=""
                                  width={24}
                                  height={24}
                                  className="game-db-editor__thumb"
                                />
                              )}
                              <span className="game-db-editor__row-text">
                                <span className="game-db-editor__row-title">
                                  {row.name || row.title || row.key || row.id || `Entry ${idx + 1}`}
                                </span>
                                {row.id && (
                                  <span className="game-db-editor__row-sub">{row.id}</span>
                                )}
                              </span>
                              {brokenCount > 0 && (
                                <span
                                  className="game-db-editor__broken-badge"
                                  title={`${brokenCount} broken reference${brokenCount > 1 ? 's' : ''}`}
                                >
                                  !{brokenCount}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                      {safeRows.length === 0 && (
                        <div className="game-db-editor__empty">
                          No entries yet. Click + Add Entry to begin.
                        </div>
                      )}
                    </div>
                  </aside>

                  <div className="game-db-editor__detail">
                    {selected ? (
                      <div className="game-db-editor__detail-card">
                        <div className="game-db-editor__detail-header">
                          <div>
                            <h3>
                              {selected.name ||
                                selected.title ||
                                selected.key ||
                                selected.id ||
                                'Selected Entry'}
                            </h3>
                            {selected.id && (
                              <span className="game-db-editor__row-sub">{selected.id}</span>
                            )}
                          </div>
                          <div className="ps-row-gap-md">
                            <Button
                              size="small"
                              variant={addingField ? 'primary' : 'secondary'}
                              onClick={() => setAddingField(v => !v)}
                            >
                              <Plus size={12} /> Add Field
                            </Button>
                            <Button size="small" variant="secondary" onClick={handleDuplicateRow}>
                              Duplicate
                            </Button>
                            <Button size="small" variant="danger" onClick={handleDeleteRow}>
                              Delete Entry
                            </Button>
                          </div>
                        </div>

                        {addingField && (
                          <div className="game-db-editor__custom-field-bar">
                            <input
                              type="text"
                              className="ps-input"
                              aria-label="Custom field key"
                              placeholder="Field name (e.g. rarity, cooldown, cost)"
                              value={customFieldName}
                              onChange={e => setCustomFieldName(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleCommitCustomField();
                                if (e.key === 'Escape') setAddingField(false);
                              }}
                            />
                            <select
                              aria-label="Custom field type"
                              className="ps-input game-db__compact-select"
                              value={customFieldType}
                              onChange={e => setCustomFieldType(e.target.value)}
                            >
                              {CUSTOM_FIELD_TYPES.map(t => (
                                <option key={t.id} value={t.id}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                            <label className="game-db-editor__inline-check">
                              <input
                                type="checkbox"
                                checked={applyFieldToAll}
                                onChange={e => setApplyFieldToAll(e.target.checked)}
                              />
                              Apply to all entries
                            </label>
                            <Button
                              size="small"
                              variant="primary"
                              onClick={handleCommitCustomField}
                            >
                              Add
                            </Button>
                            <Button
                              size="small"
                              variant="ghost"
                              onClick={() => setAddingField(false)}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}

                        <div className="game-db-editor__fields">
                          {Object.entries(selected).map(([field, val]) => {
                            const isObj = val !== null && typeof val === 'object';
                            const xref = !isObj ? resolveCrossRef(field, val) : null;
                            const enumOpts = FIELD_ENUM_OPTIONS[field] || null;
                            return (
                              <div
                                key={field}
                                className={`game-db-editor__field${isObj || field === 'description' ? ' game-db-editor__field--wide' : ''}`}
                              >
                                <div className="game-db-editor__field-head">
                                  <span className="game-db-editor__field-label" title={field}>
                                    {humanizeField(field)}
                                  </span>
                                  {field !== 'id' && (
                                    <button
                                      type="button"
                                      className="game-db-editor__field-remove"
                                      aria-label={`Remove field ${field}`}
                                      title={`Remove field "${field}" from this entry`}
                                      onClick={() => handleRemoveField(field)}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                                {isObj ? (
                                  <StructuredObjectEditor
                                    field={field}
                                    value={val}
                                    statKeys={activeStatKeys}
                                    onChange={nextVal => updateRowField(field, nextVal)}
                                    resolveThumb={resolvePreviewUri}
                                  />
                                ) : typeof val === 'boolean' ? (
                                  <label className="game-db-editor__bool-toggle">
                                    <input
                                      type="checkbox"
                                      checked={val}
                                      onChange={e => updateRowField(field, e.target.checked)}
                                    />
                                    <span>{val ? 'Enabled' : 'Disabled'}</span>
                                  </label>
                                ) : enumOpts ? (
                                  <select
                                    className="ps-input"
                                    aria-label={humanizeField(field)}
                                    value={String(val ?? '')}
                                    onChange={e => updateRowField(field, e.target.value)}
                                  >
                                    {!enumOpts.includes(String(val ?? '')) && val !== '' && (
                                      <option value={String(val)}>{String(val)}</option>
                                    )}
                                    {enumOpts.map(opt => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <>
                                    <div className="game-db-editor__xref-row">
                                      {resolvePreviewUri(field, val) && (
                                        <img
                                          src={resolvePreviewUri(field, val)}
                                          alt={`${field} preview`}
                                          width={28}
                                          height={28}
                                          className="game-db-editor__thumb"
                                        />
                                      )}
                                      <input
                                        type={typeof val === 'number' ? 'number' : 'text'}
                                        className="ps-input"
                                        list={
                                          field === 'mapId'
                                            ? 'gamedb-list-mapId'
                                            : field === 'cutawayScript' ||
                                                field === 'vfxScript' ||
                                                field === 'script' ||
                                                field === 'linkedCutscene' ||
                                                field === 'linkedScript' ||
                                                field === 'entryCutscene'
                                              ? 'gamedb-list-script'
                                              : field === 'sprite' || field === 'spriteId'
                                                ? 'gamedb-list-sprite'
                                                : field === 'src' || field === 'portraitSrc'
                                                  ? 'gamedb-list-src'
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
                                      <span className="game-db-editor__missing">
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
                      <div className="game-db-editor__empty">
                        Select an entry on the left or click + Add Entry to create one.
                      </div>
                    )}
                  </div>
                </div>
              )}

              <datalist id="gamedb-list-mapId">
                {pkgSuggestions.mapId.map(m => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <datalist id="gamedb-list-script">
                {pkgSuggestions.script.map(s => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <datalist id="gamedb-list-sprite">
                {pkgSuggestions.sprite.map(sp => (
                  <option key={sp} value={sp} />
                ))}
              </datalist>
              <datalist id="gamedb-list-src">
                {pkgSuggestions.src.map(srcPath => (
                  <option key={srcPath} value={srcPath} />
                ))}
              </datalist>
              <datalist id="gamedb-stat-keys">
                {activeStatKeys.map(st => (
                  <option key={st} value={st} />
                ))}
              </datalist>
            </div>
          </div>
        }
      />

      {ctxMenu?.data?.row &&
        (() => {
          const { row, idx, brokenCount } = ctxMenu.data;
          const entryTitle = row.name || row.title || row.key || row.id || `Entry ${idx + 1}`;
          const entryId = row.id || row.key || '';
          const scriptSnippet =
            tableKey === 'flags'
              ? `pixos.get_flag("${entryId}")`
              : tableKey === 'items'
                ? `pixos.give_item("${entryId}", 1)`
                : tableKey === 'skills'
                  ? `pixos.use_skill("${entryId}")`
                  : `"${entryId}"`;
          return (
            <ContextMenu
              x={ctxMenu.x}
              y={ctxMenu.y}
              ariaLabel={`Database entry actions for ${entryTitle}`}
              header={{
                title: entryTitle,
                subtitle: entryId || undefined,
                badge: activeSchema.label,
                icon: <Database size={13} />,
              }}
              info={[
                { label: 'Row', value: `#${idx + 1} of ${safeRows.length}` },
                ...(brokenCount > 0 ? [{ label: 'Broken Refs', value: `${brokenCount}` }] : []),
              ]}
              items={[
                {
                  id: 'select-entry',
                  label: 'Select & Edit Entry',
                  icon: <SlidersHorizontal size={13} />,
                  onClick: () => setSelectedIndex(idx),
                },
                {
                  id: 'dup-entry',
                  label: 'Duplicate Entry',
                  icon: <Copy size={13} />,
                  shortcut: 'Ctrl+D',
                  onClick: () => handleDuplicateRow(idx),
                },
                { type: 'separator' },
                {
                  id: 'copy-id',
                  label: `Copy ID (${entryId || 'none'})`,
                  icon: <Copy size={13} />,
                  disabled: !entryId,
                  onClick: () => copyTextToClipboard(entryId, toast, `Copied ${entryId}`),
                },
                {
                  id: 'copy-pxs',
                  label: 'Copy PixoScript Reference',
                  icon: <Code2 size={13} />,
                  disabled: !entryId,
                  onClick: () =>
                    copyTextToClipboard(scriptSnippet, toast, `Copied ${scriptSnippet}`),
                },
                {
                  id: 'copy-json',
                  label: 'Copy Entry JSON',
                  icon: <Code2 size={13} />,
                  onClick: () =>
                    copyTextToClipboard(JSON.stringify(row, null, 2), toast, 'Copied entry JSON'),
                },
                { type: 'separator' },
                {
                  id: 'del-entry',
                  label: 'Delete Entry',
                  icon: <Trash2 size={13} />,
                  shortcut: 'Del',
                  danger: true,
                  onClick: () => handleDeleteRow(idx),
                },
              ]}
              onClose={closeContextMenu}
            />
          );
        })()}
    </div>
  );
}
