/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Code2, Copy, Database, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { ContextMenu, copyTextToClipboard } from '../../shared/components/ContextMenu.jsx';
import { humanizeField } from './gameDatabaseSchemas.js';

/**
 * Project Characters Roster card grid (characters/*.json).
 */
export function GameDatabaseRosterView({ characters, resolvePreviewUri, onOpenTool, onOpenAsset }) {
  return (
    <div className="game-db__panel-pad">
      <div className="ps-row-between">
        <h3 className="ps-m-0">Project Characters Roster ({characters.length})</h3>
        {onOpenTool && (
          <Button size="small" variant="primary" onClick={() => onOpenTool('character-builder')}>
            Open Character Designer
          </Button>
        )}
      </div>
      {characters.length === 0 ? (
        <div className="game-db-editor__empty">
          No character files found in <code>characters/*.json</code> yet. Use Character Designer to
          create your first hero or NPC.
        </div>
      ) : (
        <div className="game-db__cards-grid">
          {characters.map(cf => {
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
                  <Button size="small" variant="secondary" onClick={() => onOpenAsset(cf)}>
                    Edit
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Spreadsheet Table View for scalar database columns.
 */
export function GameDatabaseTableView({
  filterText,
  setFilterText,
  filteredRows,
  totalCount,
  tableColumns,
  selectedIndex,
  setSelectedIndex,
  updateRowFieldAt,
  setViewMode,
}) {
  return (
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
          Showing {filteredRows.length} of {totalCount} entries · Click any row to open full
          Inspector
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
                              typeof val === 'number' ? Number(e.target.value) || 0 : e.target.value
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
  );
}

/**
 * Right-click context menu for database rows in GameDatabaseEditor.
 */
export function GameDatabaseContextMenu({
  ctxMenu,
  tableKey,
  activeSchemaLabel,
  totalCount,
  setSelectedIndex,
  handleDuplicateRow,
  handleDeleteRow,
  toast,
  onClose,
}) {
  if (!ctxMenu?.data?.row) return null;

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
        badge: activeSchemaLabel,
        icon: <Database size={13} />,
      }}
      info={[
        { label: 'Row', value: `#${idx + 1} of ${totalCount}` },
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
          onClick: () => copyTextToClipboard(scriptSnippet, toast, `Copied ${scriptSnippet}`),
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
      onClose={onClose}
    />
  );
}
