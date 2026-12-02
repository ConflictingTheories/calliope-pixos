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
 * Props mirror the old AssetsPanel where sensible (onSelect,
 * onImport, onDelete, onClose, onDropFiles) plus onOpenLink for
 * following cross-asset references.
 */

import React, { useEffect, useRef, useState } from 'react';
import './AssetCatalog.css';
import { Button } from '../ui';

const DEFAULT_EXPANDED_CATEGORIES = new Set(['maps']);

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
  const [search, setSearch] = useState('');
  const lastSelectedId = useRef(null);

  const toggleCategory = key => {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  };
  const isExpanded = key => expanded[key] === true;
  const normalizedSearch = search.trim().toLowerCase();
  const visibleCategories = categories
    .map(category => ({
      ...category,
      items: (category.items || []).filter(
        item =>
          !normalizedSearch || `${item.name} ${item.path}`.toLowerCase().includes(normalizedSearch)
      ),
    }))
    .filter(category => category.items.length > 0);

  useEffect(() => {
    if (!selectedId || selectedId === lastSelectedId.current) return;
    lastSelectedId.current = selectedId;
    const selectedCategory = categories.find(category =>
      category.items?.some(item => item.path === selectedId)
    );
    if (selectedCategory && !isExpanded(selectedCategory.key)) {
      setExpanded(previous => ({ ...previous, [selectedCategory.key]: true }));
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
            className="asset-catalog__close"
            onClick={onClose}
            title="Close panel"
            aria-label="Close assets panel"
          >
            ✕
          </button>
        )}
      </div>

      <div className="asset-catalog__actions">
        {onAdd && (
          <button onClick={onAdd} className="asset-catalog__btn" title="Create a new package file">
            + Add
          </button>
        )}
        {onImport && (
          <button onClick={onImport} className="asset-catalog__btn" title="Import files">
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
            🗑 Del
          </button>
        )}
      </div>

      {categories.length > 0 && (
        <div className="asset-catalog__search">
          <label className="asset-catalog__search-label" htmlFor="asset-catalog-search">
            Find in package
          </label>
          <input
            id="asset-catalog-search"
            className="asset-catalog__search-input"
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Name or path…"
            aria-label="Search assets by name or path"
          />
        </div>
      )}

      <div className="asset-catalog__list">
        {categories.length === 0 ? (
          <div className="asset-catalog__empty">
            No assets yet.
            <br />
            Drop files here
            <br />
            or use Add and Import to begin.
          </div>
        ) : visibleCategories.length === 0 ? (
          <div className="asset-catalog__empty" role="status">
            No assets match “{search.trim()}”.
          </div>
        ) : (
          visibleCategories.map(category => {
            const items = category.items || [];
            const open = Boolean(normalizedSearch) || isExpanded(category.key);
            return (
              <div key={category.key} className="asset-catalog__category" data-category={category.key}>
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
                    {open ? '▾' : '▸'}
                  </span>
                  <span className="asset-catalog__category-icon" aria-hidden="true">
                    {category.icon}
                  </span>
                  <span className="asset-catalog__category-title">{category.title}</span>
                  <span className="asset-catalog__category-count">({items.length})</span>
                </button>
                <div
                  className="asset-catalog__category-items"
                  id={`asset-category-${category.key}`}
                  hidden={!open}
                >
                  {items.map(item => {
                    const isSelected = selectedId === item.path;
                    return (
                      <div
                        key={item.path}
                        className={`asset-catalog__item${isSelected ? ' is-selected' : ''} ${item.sync ? ` sync-${item.sync}` : ''}`}
                      >
                        <button
                          type="button"
                          data-asset-path={item.path}
                          className="asset-catalog__item-main"
                          onClick={() => onSelect?.(item.path)}
                          title={item.path}
                          aria-pressed={isSelected}
                          aria-label={`${item.name}, ${item.path}, ${item.sync === 'warn' ? 'modified since export' : 'in sync with export'}`}
                        >
                          <span className="asset-catalog__item-icon" aria-hidden="true">
                            {item.icon}
                          </span>
                          <span className="asset-catalog__item-label">
                            <span className="asset-catalog__item-name">{item.name}</span>
                            <code className="asset-catalog__item-path">{item.path}</code>
                          </span>
                          <span
                            className={`asset-catalog__sync ${item.sync || 'ok'}`}
                            title={
                              item.sync === 'warn' ? 'Modified since export' : 'In sync with export'
                            }
                            aria-label={
                              item.sync === 'warn' ? 'Modified since export' : 'In sync with export'
                            }
                          />
                        </button>

                        {/* Links to (what this asset references) */}
                        {item.links && item.links.length > 0 && (
                          <div className="asset-catalog__links">
                            <span className="asset-catalog__links__label">→</span>
                            {item.links.map((link, i) => (
                              <button
                                type="button"
                                key={i}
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
                            {item.referencedBy.map((ref, i) => (
                              <button
                                type="button"
                                key={i}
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
