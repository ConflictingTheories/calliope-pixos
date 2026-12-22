/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState } from 'react';
import { Button } from '@pixospritz/ui';
import { DEFAULT_STAT_KEYS } from './gameDatabaseSchemas.js';

/**
 * Structured inspector for nested object and array fields inside GameDatabaseEditor
 * (stat maps, modifier arrays, tag chips, overlay layers, and raw JSON toggle).
 */
export default function StructuredObjectEditor({
  field,
  value,
  onChange,
  statKeys = DEFAULT_STAT_KEYS,
  resolveThumb = null,
}) {
  const [rawMode, setRawMode] = useState(false);
  const [rawDraft, setRawDraft] = useState('');
  const [rawError, setRawError] = useState(null);
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');

  if (rawMode) {
    const text = rawDraft !== '' ? rawDraft : JSON.stringify(value, null, 2);
    return (
      <div className="ps-flex-col-xs">
        <div className="game-db__actions-end">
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
        {rawError && <span className="game-db-editor__missing">{rawError}</span>}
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
          <div key={idx} className="game-db__row-4col">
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
        <div className="game-db__row-wrap">
          {value.map((item, idx) => (
            <span key={`${item}-${idx}`} className="game-db-editor__tag">
              {item}
              <button
                type="button"
                className="game-db-editor__tag-remove"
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
    const overlayThumb = resolveThumb ? resolveThumb('src', value.src) : null;
    return (
      <div className="ps-flex-col-tight">
        <div className="game-db-editor__xref-row">
          {overlayThumb && (
            <img
              src={overlayThumb}
              alt={`${field} preview`}
              width={28}
              height={28}
              className="game-db-editor__thumb"
            />
          )}
          <div className="game-db__row-effect">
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
      </div>
    );
  }

  // 4. Key-value maps (stats, baseStats, defaultState, tickEffect, strings, or any plain object)
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value);
    const isNumericMap = field === 'stats' || field === 'baseStats';
    return (
      <div className="ps-flex-col-tight">
        <div className="game-db__stats-grid">
          {entries.map(([k, v]) => (
            <div key={k} className="game-db-editor__kv-card">
              <span className="game-db__stat-label">{k}</span>
              {typeof v === 'boolean' ? (
                <input
                  type="checkbox"
                  checked={v}
                  onChange={e => onChange({ ...value, [k]: e.target.checked })}
                />
              ) : (
                <input
                  type={typeof v === 'number' || isNumericMap ? 'number' : 'text'}
                  className="ps-input game-db__stat-input"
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
                className="game-db-editor__kv-remove"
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
            className="ps-flex-1 ps-input"
            list={isNumericMap ? 'gamedb-stat-keys' : undefined}
            placeholder={isNumericMap ? 'stat (e.g. atk)' : 'key'}
            value={newKey}
            onChange={e => setNewKey(e.target.value)}
          />
          <input
            type={isNumericMap ? 'number' : 'text'}
            className="game-db__w-90 ps-input"
            placeholder={isNumericMap ? '0' : 'value'}
            value={newVal}
            onChange={e => setNewVal(e.target.value)}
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

  return (
    <Button size="small" variant="ghost" onClick={() => setRawMode(true)}>
      Edit JSON
    </Button>
  );
}
