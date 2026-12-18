/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Film,
  FileCode2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Badge, Button, Input } from '@pixospritz/ui';
import { scanProjectTriggers } from '../core/validation/triggerIndex.js';
import './TriggerReferenceDrawer.css';

/**
 * Project-Wide Trigger & Reference Drawer (M2-05).
 * Lists every wired script and cutscene across all maps with instant search,
 * broken-path highlights, and click-to-open navigation.
 * @param {{ open: boolean, zip: Record<string, any>, onClose: Function, onOpenFile: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function TriggerReferenceDrawer({ open, zip, onClose, onOpenFile }) {
  const [refs, setRefs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all'); // all | broken | script | cutscene

  const refresh = async () => {
    if (!zip) {
      setRefs([]);
      return;
    }
    setLoading(true);
    try {
      const list = await scanProjectTriggers(zip);
      setRefs(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) refresh();
  }, [open, zip]);

  const brokenCount = useMemo(() => refs.filter(r => r.broken).length, [refs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return refs.filter(r => {
      if (filter === 'broken' && !r.broken) return false;
      if (filter === 'script' && r.kind !== 'script') return false;
      if (filter === 'cutscene' && r.kind !== 'cutscene') return false;
      if (!q) return true;
      return `${r.mapId} ${r.ownerId} ${r.hook} ${r.ref} ${r.resolvedPath || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [refs, query, filter]);

  if (!open) return null;

  return (
    <aside aria-label="Project Triggers & References" className="trigger-drawer">
      <div className="trigger-drawer__header">
        <div className="ps-row">
          <strong className="trigger-drawer__title">Triggers &amp; References</strong>
          <span className="trigger-drawer__count">{refs.length} wired</span>
          {brokenCount > 0 && <Badge variant="danger">{brokenCount} broken</Badge>}
        </div>
        <div className="ps-row-tight">
          <Button
            size="xs"
            appearance="ghost"
            onClick={refresh}
            title="Rescan project"
            aria-label="Rescan project triggers"
          >
            <RefreshCw size={12} aria-hidden="true" />
          </Button>
          <Button
            size="xs"
            appearance="ghost"
            onClick={onClose}
            title="Close drawer"
            aria-label="Close triggers drawer"
          >
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="trigger-drawer__filters">
        <div className="trigger-drawer__search-wrap">
          <Search size={13} className="trigger-drawer__search-icon" aria-hidden="true" />
          <Input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Filter by map, entity, hook, or script path…"
            aria-label="Filter triggers and references"
            className="trigger-drawer__search-input"
          />
        </div>
        <div className="trigger-drawer__filter-row">
          {[
            ['all', `All (${refs.length})`],
            ['broken', `Broken (${brokenCount})`],
            ['script', 'Scripts'],
            ['cutscene', 'Cutscenes'],
          ].map(([id, label]) => (
            <Button
              key={id}
              size="xs"
              variant={filter === id ? 'primary' : 'secondary'}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="trigger-drawer__list">
        {loading && <div className="trigger-drawer__status">Scanning maps and wired triggers…</div>}
        {!loading && filtered.length === 0 && (
          <div className="trigger-drawer__empty">
            {refs.length === 0
              ? 'No triggers or cutscenes wired in this package yet.'
              : 'No references match your current filter.'}
          </div>
        )}
        {filtered.map(item => (
          <div key={item.id} className={`trigger-drawer__item${item.broken ? ' is-broken' : ''}`}>
            <div className="trigger-drawer__item-head">
              <span className="trigger-drawer__item-title">
                {item.broken ? (
                  <AlertTriangle
                    size={13}
                    className="trigger-drawer__icon--broken"
                    aria-hidden="true"
                  />
                ) : item.kind === 'cutscene' ? (
                  <Film size={13} className="trigger-drawer__icon--cutscene" aria-hidden="true" />
                ) : (
                  <FileCode2
                    size={13}
                    className="trigger-drawer__icon--script"
                    aria-hidden="true"
                  />
                )}
                <span>{item.ownerId}</span>
                <span className="trigger-drawer__item-meta">
                  ({item.mapId} · {item.hook})
                </span>
              </span>
              {!item.broken && (
                <CheckCircle2 size={12} className="trigger-drawer__icon--ok" aria-hidden="true" />
              )}
            </div>

            <div className={`trigger-drawer__path${item.broken ? ' is-broken' : ''}`}>
              {item.ref}
              {item.broken ? ' (missing file)' : ''}
            </div>

            <div className="trigger-drawer__item-actions">
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => onOpenFile?.(item.mapPath)}
                title={`Open ${item.mapPath}`}
              >
                <ExternalLink size={11} aria-hidden="true" /> Map
              </Button>
              {item.resolvedPath && (
                <Button
                  size="xs"
                  appearance="subtle"
                  onClick={() => onOpenFile?.(item.resolvedPath)}
                  title={`Open ${item.resolvedPath}`}
                >
                  <ExternalLink size={11} aria-hidden="true" /> Open {item.kind}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

TriggerReferenceDrawer.propTypes = {
  open: PropTypes.bool,
  zip: PropTypes.object,
  onClose: PropTypes.func,
  onOpenFile: PropTypes.func,
};
