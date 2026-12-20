/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState } from 'react';
import { Button, Input } from '@pixospritz/ui';
import { BYOC_POLICIES } from 'pixospritz-specs';

export const BYOC_PRESET_INFO = [
  {
    id: BYOC_POLICIES.BASE_ONLY,
    label: 'Level-1 Base',
    desc: 'Visuals & shareable wardrobe only. Resets visitors to Level 1 and blocks outside items/skills.',
  },
  {
    id: BYOC_POLICIES.UNIVERSE,
    label: 'Shared Universe',
    desc: 'Allows items, skills, wardrobe, and progression earned within this universe or allowed universes.',
  },
  {
    id: BYOC_POLICIES.UNRESTRICTED,
    label: 'Unrestricted Sandbox',
    desc: 'Players can bring their entire accumulated arsenal, skills, outfits, and stats from any game.',
  },
  {
    id: BYOC_POLICIES.CUSTOM,
    label: 'Custom Rules',
    desc: 'Fine-tune every cross-world carryover rule, level cap, stat cap, and tag filter manually.',
  },
];

export const FIELD_DEFS = [
  {
    key: 'title',
    label: 'Game Title',
    type: 'text',
    required: true,
    validate: v => (v && v.trim().length > 0 ? null : 'Title is required'),
  },
  {
    key: 'version',
    label: 'Version',
    type: 'text',
    required: true,
    placeholder: '1.0.0',
    validate: v => (/^\d+\.\d+\.\d+$/.test(v || '') ? null : 'Use format like 1.0.0'),
  },
  {
    key: 'author',
    label: 'Author / Studio',
    type: 'text',
    placeholder: 'Studio or creator name',
    validate: () => null,
  },
  {
    key: 'license',
    label: 'License',
    type: 'text',
    placeholder: 'e.g. Proprietary, MIT, CC-BY-NC-SA-4.0',
    validate: () => null,
  },
  {
    key: 'website',
    label: 'Website / Store URL',
    type: 'text',
    placeholder: 'https://...',
    validate: () => null,
  },
  {
    key: 'description',
    label: 'Description',
    type: 'textarea',
    validate: () => null,
  },
  {
    key: 'genre',
    label: 'Genre',
    type: 'text',
    placeholder: 'e.g. RPG, Tactics, Adventure',
    validate: () => null,
  },
  {
    key: 'tags',
    label: 'Tags',
    type: 'list',
    hint: 'Searchable tags for cartridge discovery',
    validate: () => null,
  },
  {
    key: 'initialZones',
    label: 'Starting Maps',
    type: 'list',
    hint: 'Maps the player starts in',
    validate: v => (v && v.length > 0 ? null : 'Need at least one starting map'),
  },
  {
    key: 'modes',
    label: 'Game Modes',
    type: 'list',
    hint: 'e.g. explore, battle, tactics',
    validate: v => (v && v.length > 0 ? null : 'Need at least one mode'),
  },
];

/**
 * @param {{ items: Array<any>, onChange: Function, onBlur?: Function, hasError?: boolean }} props - Component props.
 * @returns {JSX.Element}
 */
export function ListEditor({ items, onChange, onBlur, hasError }) {
  const [input, setInput] = useState('');

  const add = () => {
    const v = input.trim();
    if (v && !items.includes(v)) {
      onChange([...items, v]);
      setInput('');
    }
  };

  const remove = idx => {
    onChange(items.filter((_, i) => i !== idx));
  };

  return (
    <div className={`ps-list-editor ${hasError ? 'ps-input-error' : ''}`}>
      <div className="ps-list-items">
        {items.map((item, i) => (
          <span key={i} className="ps-chip">
            {item}
            <button type="button" onClick={() => remove(i)} aria-label={`Remove ${item}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="ps-list-add">
        <Input
          type="text"
          value={input}
          placeholder="Add item..."
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={onBlur}
        />
        <Button variant="secondary" onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}

/**
 * @param {{ map: Record<string, any>, onChange: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export function StatMapEditor({ map, onChange }) {
  const [statKey, setStatKey] = useState('');
  const [statVal, setStatVal] = useState('');
  const entries = Object.entries(map || {});

  const add = () => {
    const k = statKey.trim();
    const n = Number(statVal);
    if (!k || !Number.isFinite(n)) return;
    onChange({ ...(map || {}), [k]: n });
    setStatKey('');
    setStatVal('');
  };

  const remove = key => {
    const next = { ...(map || {}) };
    delete next[key];
    onChange(next);
  };

  return (
    <div className="ps-list-editor">
      <div className="ps-list-items">
        {entries.map(([k, v]) => (
          <span key={k} className="ps-chip">
            {k}: {v}
            <button type="button" onClick={() => remove(k)} aria-label={`Remove ${k}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="ps-list-add ps-row-gap-sm">
        <Input
          type="text"
          value={statKey}
          placeholder="stat (e.g. hp)"
          onChange={e => setStatKey(e.target.value)}
          className="ps-flex-1"
        />
        <Input
          type="number"
          value={statVal}
          placeholder="100"
          onChange={e => setStatVal(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          className="project-settings__stat-val"
        />
        <Button variant="secondary" onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}
