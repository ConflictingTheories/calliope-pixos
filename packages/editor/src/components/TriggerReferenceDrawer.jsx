/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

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
import { Button } from '@pixospritz/ui/studio';
import { scanProjectTriggers } from '../core/validation/triggerIndex.js';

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
    <aside
      aria-label="Project Triggers & References"
      style={{
        position: 'fixed',
        top: 44,
        right: 0,
        bottom: 0,
        width: 420,
        maxWidth: '92vw',
        background: 'var(--color-bg-elevated, #151923)',
        borderLeft: '1px solid var(--color-border-strong, #2d3548)',
        boxShadow: '-8px 0 28px rgba(0,0,0,0.45)',
        zIndex: 950,
        display: 'flex',
        flexDirection: 'column',
        color: 'var(--color-text-primary, #e6edf3)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          borderBottom: '1px solid var(--color-border-default, #252c3d)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Triggers &amp; References</strong>
          <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
            {refs.length} wired
          </span>
          {brokenCount > 0 && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '1px 6px',
                borderRadius: 10,
                background: 'rgba(248, 81, 73, 0.16)',
                color: '#f85149',
              }}
            >
              {brokenCount} broken
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <Button size="xs" appearance="ghost" onClick={refresh} title="Rescan project">
            <RefreshCw size={12} />
          </Button>
          <Button size="xs" appearance="ghost" onClick={onClose} title="Close drawer">
            <X size={14} />
          </Button>
        </div>
      </div>

      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--color-border-default, #252c3d)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search
            size={13}
            style={{ position: 'absolute', left: 9, color: 'var(--color-text-tertiary)' }}
          />
          <input
            type="search"
            className="ps-input"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Filter by map, entity, hook, or script path…"
            style={{ width: '100%', paddingLeft: 28, fontSize: 12 }}
          />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            ['all', `All (${refs.length})`],
            ['broken', `Broken (${brokenCount})`],
            ['script', 'Scripts'],
            ['cutscene', 'Cutscenes'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                fontSize: 11,
                cursor: 'pointer',
                border: '1px solid var(--color-border-default, #2d3548)',
                background: filter === id ? 'var(--color-brand-primary, #38bdf8)' : 'transparent',
                color: filter === id ? '#09101a' : 'var(--color-text-secondary)',
                fontWeight: filter === id ? 600 : 400,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {loading && (
          <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
            Scanning maps and wired triggers…
          </div>
        )}
        {!loading && filtered.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', padding: 12 }}>
            {refs.length === 0
              ? 'No triggers or cutscenes wired in this package yet.'
              : 'No references match your current filter.'}
          </div>
        )}
        {filtered.map(item => (
          <div
            key={item.id}
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              background: item.broken ? 'rgba(248, 81, 73, 0.08)' : 'var(--color-bg-base, #0e1118)',
              border: `1px solid ${
                item.broken ? 'rgba(248, 81, 73, 0.45)' : 'var(--color-border-default, #252c3d)'
              }`,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
              }}
            >
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {item.broken ? (
                  <AlertTriangle size={13} color="#f85149" />
                ) : item.kind === 'cutscene' ? (
                  <Film size={13} color="#c084fc" />
                ) : (
                  <FileCode2 size={13} color="#38bdf8" />
                )}
                <span>{item.ownerId}</span>
                <span style={{ fontSize: 10, opacity: 0.7, fontWeight: 400 }}>
                  ({item.mapId} · {item.hook})
                </span>
              </span>
              {!item.broken && <CheckCircle2 size={12} color="#3fb950" />}
            </div>

            <div
              style={{
                fontFamily: 'monospace',
                fontSize: 11,
                color: item.broken ? '#ff7b72' : 'var(--color-text-secondary)',
                wordBreak: 'break-all',
              }}
            >
              {item.ref}
              {item.broken ? ' (missing file)' : ''}
            </div>

            <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
              <Button
                size="xs"
                appearance="ghost"
                onClick={() => onOpenFile?.(item.mapPath)}
                title={`Open ${item.mapPath}`}
              >
                <ExternalLink size={11} /> Map
              </Button>
              {item.resolvedPath && (
                <Button
                  size="xs"
                  appearance="subtle"
                  onClick={() => onOpenFile?.(item.resolvedPath)}
                  title={`Open ${item.resolvedPath}`}
                >
                  <ExternalLink size={11} /> Open {item.kind}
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
