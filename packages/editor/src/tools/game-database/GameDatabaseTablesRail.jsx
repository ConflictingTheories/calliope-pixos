/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Plus } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { TABLE_GROUPS, TABLE_SCHEMAS, humanizeField } from './gameDatabaseSchemas.js';

/**
 * Left grouped tables navigation rail for GameDatabaseEditor.
 */
export default function GameDatabaseTablesRail({
  tableKey,
  selectTable,
  packageFiles,
  charactersCount,
  creatingTable,
  setCreatingTable,
  newTableSlug,
  setNewTableSlug,
  handleCreateCustomTable,
  customTableKeys,
}) {
  return (
    <nav className="game-db-editor__rail" role="tablist" aria-label="Database tables">
      {TABLE_GROUPS.map(group => {
        const items = Object.entries(TABLE_SCHEMAS).filter(([, s]) => s.groupId === group.id);
        return (
          <div key={group.id} className="game-db-editor__rail-group">
            <div className="game-db-editor__rail-heading">{group.label}</div>
            {items.map(([key, schema]) => {
              const hasFile =
                key === 'characters'
                  ? charactersCount > 0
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
                  {hasFile && <span className="game-db-editor__rail-dot" title="In project" />}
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
  );
}
