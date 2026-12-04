/*
 * ---------------------------------------------------------------
 *             PixoSpritz – Editor – AssetCatalog
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Spec-driven asset browser that replaces the legacy AssetsPanel.
 *
 * Renders assets grouped by manifest category (maps, tilesets,
 * sprites, objects, textures, models, cutscenes, audio, shaders,
 * scripts, other) and surfaces cross-asset linkages so designers
 * can navigate the package graph instead of hunting through folders:
 *
 *   Each asset row shows "links to" (what it references) and
 *   "used by" (what references it). Clicking a link opens that
 *   asset in its registered editor.
 *
 * Grouped assets
 * --------------
 * A map or tileset document owns its sidecars (cells.json, heights.json,
 * tiles.json, geometry.json). Those files are folded under the parent as
 * a collapsible "Managed files" section — they are managed by the GUI and
 * are only opened by hand when something needs a manual edit. Each child
 * carries its `item` object so its sync state is shown correctly.
 *
 * Props mirror the old AssetsPanel where sensible (onSelect,
 * onImport, onDelete, onClose, onDropFiles) plus onOpenLink for
 * following cross-asset references.
 */

import { useEffect, useRef, useState } from 'react';
import './AssetCatalog.css';
import {
  ChevronRight,
  Code,
  File as FileIcon,
  Image as ImageIcon,
  Box,
  Map as MapIcon,
  Music,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  Zap,
  Film,
  Layers,
} from 'lucide-react';

function CategoryIcon({ category, size = 16 }) {
  switch (category) {
    case 'maps':
      return <MapIcon size={size} />;
    case 'tilesets':
      return <Layers size={size} />;
    case 'sprites':
      return <ImageIcon size={size} />;
    case 'objects':
    case 'models':
      return <Box size={size} />;
    case 'textures':
      return <ImageIcon size={size} />;
    case 'cutscenes':
      return <Film size={size} />;
    case 'audio':
      return <Music size={size} />;
    case 'shaders':
      return <Zap size={size} />;
    case 'scripts':
      return <Code size={size} />;
    default:
      return <FileIcon size={size} />;
  }
}

const matchesSearch = (search, ...fields) =>
  !search || fields.join(' ').toLowerCase().includes(search);

/** A small "modified since export" / "in sync" status dot. */
function SyncDot({ sync }) {
  const state = sync || 'ok';
  const label = state === 'warn' ? 'Modified since export' : 'In sync with export';
  return <span className={`asset-catalog__sync ${state}`} title={label} aria-label={label} />;
}

export function AssetCatalog({
  categories = [],
  selectedId,
  onSelect,
  onOpenLink,
  onAdd,
  onImport,
  onDelete,
  onClose,
  onDropFiles,
}) {
  const [dragOver, setDragOver] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [managedOpen, setManagedOpen] = useState({});
  const lastSelectedId = useRef(null);

  const [searchText, setSearchText] = useState('');
  const normalizedSearch = searchText.trim().toLowerCase();

  const toggleCategory = key => {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  };
  const isExpanded = key => expanded[key] === true || Boolean(normalizedSearch);

  const visibleCategories = categories
    .map(category => ({
      ...category,
      items: (category.items || []).filter(item =>
        matchesSearch(
          normalizedSearch,
          item.displayName || item.name,
          item.name,
          item.path,
          ...(item.managedItems || []).map(m => `${m.name} ${m.path}`)
        )
      ),
    }))
    .filter(category => category.items.length > 0);

  // Auto-reveal the category (and the managed group) that owns the
  // current selection, so opening a sidecar by any route stays oriented.
  useEffect(() => {
    if (!selectedId || selectedId === lastSelectedId.current) return;
    lastSelectedId.current = selectedId;
    for (const category of categories) {
      const parent = (category.items || []).find(
        item =>
          item.path === selectedId || (item.managedItems || []).some(m => m.path === selectedId)
      );
      if (!parent) continue;
      setExpanded(prev => (prev[category.key] ? prev : { ...prev, [category.key]: true }));
      if (parent.path !== selectedId) {
        setManagedOpen(prev => (prev[parent.path] ? prev : { ...prev, [parent.path]: true }));
      }
      break;
    }
  }, [categories, selectedId]);

  const handleDragOver = e => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  };
  const handleDragLeave = e => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  };
  const handleDrop = e => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (onDropFiles && e.dataTransfer?.files?.length) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  const handleLinkClick = (e, path, label) => {
    e.stopPropagation();
    e.preventDefault();
    onOpenLink?.(path, label);
  };

  return (
    <div
      className={`asset-catalog${dragOver ? ' is-drag-over' : ''}`}
      onDragOver={onDropFiles ? handleDragOver : undefined}
      onDragLeave={onDropFiles ? handleDragLeave : undefined}
      onDrop={onDropFiles ? handleDrop : undefined}
    >
      <div className="asset-catalog__header">
        <span className="asset-catalog__title">Assets</span>
        {onClose && (
          <button
            type="button"
            className="asset-catalog__close"
            onClick={onClose}
            title="Close panel"
            aria-label="Close assets panel"
          >
            <X className="asset-catalog__close-icon" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="asset-catalog__actions">
        {onAdd && (
          <button
            onClick={onAdd}
            className="asset-catalog__btn"
            title="Create a new package file"
            aria-label="+ Add"
          >
            <Plus className="asset-catalog__btn-icon" aria-hidden="true" />
            Add
          </button>
        )}
        {onImport && (
          <button onClick={onImport} className="asset-catalog__btn" title="Import files">
            <Upload className="asset-catalog__btn-icon" aria-hidden="true" />
            Import
          </button>
        )}
        {selectedId && onDelete && (
          <button
            onClick={onDelete}
            className="asset-catalog__btn asset-catalog__btn--danger"
            title="Delete selected asset"
            aria-label="Delete selected asset"
          >
            <Trash2 className="asset-catalog__btn-icon" aria-hidden="true" />
            Del
          </button>
        )}
      </div>

      {categories.length > 0 && (
        <div className="asset-catalog__search">
          <label className="asset-catalog__search-label" htmlFor="asset-catalog-search">
            Find in package
          </label>
          <div className="asset-catalog__search-field">
            <Search className="asset-catalog__search-icon" size={14} aria-hidden="true" />
            <input
              id="asset-catalog-search"
              className="asset-catalog__search-input"
              type="search"
              value={searchText}
              onChange={event => setSearchText(event.target.value)}
              placeholder="Name or path…"
              aria-label="Search assets by name or path"
            />
          </div>
        </div>
      )}

      <div className="asset-catalog__list">
        {categories.length === 0 ? (
          <div className="asset-catalog__empty">
            No assets yet.
            {onDropFiles && (
              <>
                <br />
                Drop files here
              </>
            )}{' '}
            {onAdd && onImport && 'or use Add and Import to begin.'}
          </div>
        ) : visibleCategories.length === 0 ? (
          <div className="asset-catalog__empty" role="status">
            No assets match “{searchText.trim()}”.
          </div>
        ) : (
          visibleCategories.map(category => {
            const items = category.items || [];
            const open = isExpanded(category.key);
            return (
              <div
                key={category.key}
                className="asset-catalog__category"
                data-category={category.key}
              >
                <button
                  type="button"
                  className="asset-catalog__category-header"
                  onClick={() => toggleCategory(category.key)}
                  aria-expanded={open}
                  aria-controls={`asset-category-${category.key}`}
                >
                  <span
                    className={`asset-catalog__category-toggle ${open ? 'is-open' : ''}`}
                    aria-hidden="true"
                  >
                    <ChevronRight size={14} />
                  </span>
                  <span className="asset-catalog__category-icon" aria-hidden="true">
                    <CategoryIcon category={category.key} size={16} />
                  </span>
                  <span className="asset-catalog__category-title">{category.title}</span>
                  <span className="asset-catalog__category-count">{items.length}</span>
                </button>
                <div
                  className="asset-catalog__category-items"
                  id={`asset-category-${category.key}`}
                  hidden={!open}
                >
                  {items.map(item => {
                    const isSelected = selectedId === item.path;
                    const label = item.displayName || item.name;
                    const managed = item.managedItems || [];
                    const hasManaged = managed.length > 0;
                    const managedExpanded =
                      Boolean(managedOpen[item.path]) || Boolean(normalizedSearch);

                    return (
                      <div
                        key={item.path}
                        className={`asset-catalog__item${isSelected ? ' is-selected' : ''}`}
                      >
                        <button
                          type="button"
                          data-asset-path={item.path}
                          className="asset-catalog__item-main"
                          onClick={() => onSelect?.(item.path)}
                          title={item.path}
                          aria-pressed={isSelected}
                          aria-label={`${label}, ${item.path}, ${
                            item.sync === 'warn' ? 'modified since export' : 'in sync with export'
                          }`}
                        >
                          <span className="asset-catalog__item-icon" aria-hidden="true">
                            <CategoryIcon category={item.category} size={16} />
                          </span>
                          <span className="asset-catalog__item-label">
                            <span className="asset-catalog__item-name">{label}</span>
                            <code className="asset-catalog__item-path">{item.path}</code>
                          </span>
                          {hasManaged && (
                            <span
                              className="asset-catalog__item-badge"
                              title={`${managed.length} managed files`}
                            >
                              {managed.length}
                            </span>
                          )}
                          <SyncDot sync={item.sync} />
                        </button>

                        {/* Managed sidecars — the GUI owns these; they are
                            only opened by hand to edit defensively. */}
                        {hasManaged && (
                          <div className="asset-catalog__managed-group">
                            <button
                              type="button"
                              className="asset-catalog__managed-toggle"
                              onClick={() =>
                                setManagedOpen(prev => ({ ...prev, [item.path]: !managedExpanded }))
                              }
                              aria-expanded={managedExpanded}
                              aria-controls={`managed-${item.path}`}
                              title="Show managed files"
                            >
                              <span
                                className={`asset-catalog__managed-toggle-icon ${
                                  managedExpanded ? 'is-open' : ''
                                }`}
                                aria-hidden="true"
                              >
                                <ChevronRight size={12} />
                              </span>
                              <span className="asset-catalog__managed-toggle-label">
                                Managed files
                              </span>
                              <span className="asset-catalog__managed-count">{managed.length}</span>
                            </button>
                            <div
                              id={`managed-${item.path}`}
                              className="asset-catalog__managed-items"
                              hidden={!managedExpanded}
                            >
                              {managed.map(entry => {
                                const managedSelected = selectedId === entry.path;
                                return (
                                  <button
                                    key={entry.path}
                                    type="button"
                                    className={`asset-catalog__managed-item${
                                      managedSelected ? ' is-selected' : ''
                                    }`}
                                    onClick={() => onSelect?.(entry.path)}
                                    title={`${entry.path} — edit by hand`}
                                    aria-pressed={managedSelected}
                                    aria-label={`${entry.displayName || entry.name}, ${entry.path}`}
                                  >
                                    <span
                                      className="asset-catalog__managed-item-icon"
                                      aria-hidden="true"
                                    >
                                      <FileIcon className="asset-catalog__managed-item-icon-svg" />
                                    </span>
                                    <span className="asset-catalog__managed-item-label">
                                      <span className="asset-catalog__managed-item-name">
                                        {entry.name}
                                        {entry.label ? (
                                          <span className="asset-catalog__managed-item-hint">
                                            {' '}
                                            · {entry.label}
                                          </span>
                                        ) : null}
                                      </span>
                                      <code className="asset-catalog__managed-item-path">
                                        {entry.path}
                                      </code>
                                    </span>
                                    <SyncDot sync={entry.sync} />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Links to (what this asset references) */}
                        {item.links && item.links.length > 0 && (
                          <div className="asset-catalog__links">
                            <span className="asset-catalog__links__label">→</span>
                            {item.links.map(link => (
                              <button
                                type="button"
                                key={`${link.type}:${link.target}`}
                                className="asset-catalog__link"
                                onClick={e => handleLinkClick(e, link.target, link.label)}
                                title={`Open linked ${link.type}: ${link.label}`}
                              >
                                {link.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Used by (reverse references) */}
                        {item.referencedBy && item.referencedBy.length > 0 && (
                          <div className="asset-catalog__usedby">
                            <span className="asset-catalog__usedby__label">↳ used by</span>
                            {item.referencedBy.map(ref => (
                              <button
                                type="button"
                                key={ref.path}
                                className="asset-catalog__link asset-catalog__link--usedby"
                                onClick={e => handleLinkClick(e, ref.path, ref.label)}
                                title={`Open ${ref.label} (references this asset)`}
                              >
                                {ref.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default AssetCatalog;
