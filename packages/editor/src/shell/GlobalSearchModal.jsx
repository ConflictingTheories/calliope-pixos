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
import './GlobalSearchModal.css';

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
     * Executes index package.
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
      <div className="ps-global-search__bar">
        <Search size={15} className="ps-global-search__icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search dialogue, functions, flags, tile names, or file paths…"
          aria-label="Search project content"
          className="ps-global-search__input"
        />
      </div>

      {!zip ? (
        <p className="ps-global-search__status">Open a package first to search across its files.</p>
      ) : indexing ? (
        <p className="ps-global-search__status">Indexing package files…</p>
      ) : results.length === 0 ? (
        <p className="ps-global-search__status">No matches found for “{query}”.</p>
      ) : (
        <ul role="listbox" aria-label="Search results" className="ps-global-search__list">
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
                  className={`ps-global-search__item${
                    isSelected ? ' ps-global-search__item--active' : ''
                  }`}
                >
                  <div className="ps-row-sm-text">
                    {getFileIcon(item.path)}
                    <strong className="ps-global-search__item-path">{item.path}</strong>
                    {item.lineNumber != null && (
                      <span className="ps-global-search__item-line">:{item.lineNumber}</span>
                    )}
                  </div>
                  <code className="ps-global-search__item-snippet">{item.snippet}</code>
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
