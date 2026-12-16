/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Global Content Search (Ctrl+P)
 * ---------------------------------------------------------------
 * Searches across all text-based assets in the loaded package
 * (scripts, cutscenes, JSON configs, manifest) and opens matches.
 */

import { useState, useEffect, useRef, useMemo } from 'react';
import PropTypes from 'prop-types';
import { Search, FileCode2, FileText, Clapperboard, Map as MapIcon } from 'lucide-react';
import { Modal } from '@pixospritz/ui';

const SEARCHABLE_EXTS = ['.pxs', '.pxc', '.pxsl', '.json', '.lua', '.txt', '.js', '.tile'];

/**
 * Checks whether searchable path.
 * @param {string} path - Path.
 * @returns {boolean}
 */
function isSearchablePath(path) {
  const lower = (path || '').toLowerCase();
  if (lower.includes('__macosx') || lower.split('/').some(p => p.startsWith('._'))) return false;
  return SEARCHABLE_EXTS.some(ext => lower.endsWith(ext));
}

/**
 * Gets file icon.
 * @param {string} path - Path.
 * @returns {JSX.Element}
 */
function getFileIcon(path) {
  const lower = (path || '').toLowerCase();
  if (lower.endsWith('.pxs') || lower.endsWith('.lua') || lower.endsWith('.pxsl')) {
    return <FileCode2 size={14} aria-hidden="true" />;
  }
  if (lower.endsWith('.pxc')) return <Clapperboard size={14} aria-hidden="true" />;
  if (lower.endsWith('map.json')) return <MapIcon size={14} aria-hidden="true" />;
  return <FileText size={14} aria-hidden="true" />;
}

/**
 * Renders the GlobalSearchModal component.
 * @param {{ open: boolean, onClose: Function, zip: Record<string, any>, readText: Function, onSelectPath: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function GlobalSearchModal({ open, onClose, zip, readText, onSelectPath }) {
  const [query, setQuery] = useState('');
  const [indexedFiles, setIndexedFiles] = useState([]);
  const [indexing, setIndexing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || !zip || !readText) {
      setIndexedFiles([]);
      return;
    }
    let cancelled = false;
    /**
     * Handles index package.
     * @returns {Promise<void>}
     */
    async function indexPackage() {
      setIndexing(true);
      const entries = [];
      const walk = (node, prefix = '') => {
        for (const child of node?.children || []) {
          const path = child.fullName || (prefix ? `${prefix}/${child.name}` : child.name);
          if (child.directory) walk(child, path);
          else if (isSearchablePath(path)) entries.push({ path, entry: child });
        }
      };
      walk(zip.root || zip, '');

      const loaded = [];
      for (const item of entries.slice(0, 200)) {
        try {
          const text = await readText(item.entry);
          if (typeof text === 'string') {
            loaded.push({ path: item.path, lines: text.split(/\r?\n/) });
          }
        } catch {
          /* skip unreadable */
        }
      }
      if (!cancelled) {
        setIndexedFiles(loaded);
        setIndexing(false);
      }
    }
    indexPackage();
    return () => {
      cancelled = true;
    };
  }, [open, zip, readText]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return indexedFiles.slice(0, 20).map(f => ({
        path: f.path,
        lineNumber: null,
        snippet: `${f.lines.length} lines`,
      }));
    }
    const matches = [];
    for (const file of indexedFiles) {
      const pathMatch = file.path.toLowerCase().includes(q);
      let fileMatches = 0;
      for (let i = 0; i < file.lines.length; i++) {
        const line = file.lines[i];
        if (line.toLowerCase().includes(q)) {
          matches.push({
            path: file.path,
            lineNumber: i + 1,
            snippet: line.trim().slice(0, 120),
          });
          fileMatches++;
          if (fileMatches >= 4) break;
        }
      }
      if (pathMatch && fileMatches === 0) {
        matches.push({
          path: file.path,
          lineNumber: 1,
          snippet: 'Filename match',
        });
      }
      if (matches.length >= 60) break;
    }
    return matches;
  }, [query, indexedFiles]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = e => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, Math.max(0, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      onSelectPath?.(results[activeIndex].path, results[activeIndex].lineNumber);
      onClose?.();
    } else if (e.key === 'Escape') {
      onClose?.();
    }
  };

  if (!open) return null;

  return (
    <Modal
      title="Search Project Content (Ctrl+P)"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 560px)' }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 10px',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-border-default)',
          background: 'var(--color-bg-base)',
          marginBottom: 10,
        }}
      >
        <Search size={15} style={{ color: 'var(--color-text-secondary)' }} aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search dialogue, functions, flags, tile names, or file paths…"
          aria-label="Search project content"
          style={{
            flex: 1,
            border: 'none',
            background: 'transparent',
            color: 'var(--color-text-primary)',
            outline: 'none',
            fontFamily: 'inherit',
            fontSize: 13,
          }}
        />
      </div>

      {!zip ? (
        <p style={{ color: 'var(--color-text-secondary)', fontSize: 13, margin: 0 }}>
          Open a package first to search across its files.
        </p>
      ) : indexing ? (
        <p style={{ color: 'var(--color-text-secondary)', fontSize: 13, margin: 0 }}>
          Indexing package files…
        </p>
      ) : results.length === 0 ? (
        <p style={{ color: 'var(--color-text-secondary)', fontSize: 13, margin: 0 }}>
          No matches found for “{query}”.
        </p>
      ) : (
        <ul
          role="listbox"
          aria-label="Search results"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            maxHeight: 320,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {results.map((item, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <li key={`${item.path}:${item.lineNumber ?? 'f'}:${idx}`}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelectPath?.(item.path, item.lineNumber);
                    onClose?.();
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${isSelected ? 'var(--color-brand-secondary)' : 'transparent'}`,
                    background: isSelected ? 'var(--color-bg-active)' : 'var(--color-bg-elevated)',
                    color: 'var(--color-text-primary)',
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    {getFileIcon(item.path)}
                    <strong style={{ fontWeight: 600 }}>{item.path}</strong>
                    {item.lineNumber != null && (
                      <span style={{ color: 'var(--color-brand-secondary)', fontSize: 11 }}>
                        :{item.lineNumber}
                      </span>
                    )}
                  </div>
                  <code
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      color: 'var(--color-text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.snippet}
                  </code>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

GlobalSearchModal.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  zip: PropTypes.shape({
    root: PropTypes.object,
  }),
  readText: PropTypes.func,
  onSelectPath: PropTypes.func,
};
