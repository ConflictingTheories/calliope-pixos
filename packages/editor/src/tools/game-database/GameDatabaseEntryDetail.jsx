/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { CUSTOM_FIELD_TYPES, FIELD_ENUM_OPTIONS, humanizeField } from './gameDatabaseSchemas.js';
import StructuredObjectEditor from './StructuredObjectEditor.jsx';

export default function GameDatabaseEntryDetail({
  selected,
  addingField,
  setAddingField,
  handleDuplicateRow,
  handleDeleteRow,
  customFieldName,
  setCustomFieldName,
  customFieldType,
  setCustomFieldType,
  applyFieldToAll,
  setApplyFieldToAll,
  handleCommitCustomField,
  handleRemoveField,
  resolveCrossRef,
  activeStatKeys,
  updateRowField,
  resolvePreviewUri,
  onOpenAsset,
  findQuickFixTarget,
  onCreateAsset,
}) {
  return (
    <div className="game-db-editor__detail">
      {selected ? (
        <div className="game-db-editor__detail-card">
          <div className="game-db-editor__detail-header">
            <div>
              <h3>
                {selected.name || selected.title || selected.key || selected.id || 'Selected Entry'}
              </h3>
              {selected.id && <span className="game-db-editor__row-sub">{selected.id}</span>}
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
              <Button size="small" variant="primary" onClick={handleCommitCustomField}>
                Add
              </Button>
              <Button size="small" variant="ghost" onClick={() => setAddingField(false)}>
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
                        {xref && xref.exists === false && findQuickFixTarget(field, val) && (
                          <Button
                            size="small"
                            variant="secondary"
                            title={`Replace broken reference with ${findQuickFixTarget(field, val)}`}
                            onClick={() => updateRowField(field, findQuickFixTarget(field, val))}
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
  );
}
