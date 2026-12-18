/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – GroupedEntityList
 * ---------------------------------------------------------------
 * Collapsible folder/type grouped list for Map Editor entities
 * (sprites, objects, portals, animated tiles, lights) with search
 * and Expand All / Collapse All controls.
 */

import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { ChevronRight, Folder, FolderOpen } from 'lucide-react';

/**
 * Extracts a folder/group label from a slash-delimited asset path or type.
 * @param {string} rawPath - Asset path or type string (e.g. "models/nature/oak").
 * @param {string} [fallback='Ungrouped'] - Fallback folder label when no slash exists.
 * @returns {string}
 */
export function extractAssetFolder(rawPath, fallback = 'Ungrouped') {
  const clean = String(rawPath || '').replace(/^\/+|\/+$/g, '');
  const idx = clean.lastIndexOf('/');
  return idx > 0 ? clean.slice(0, idx) : fallback;
}

/**
 * Groups a flat array of asset items by folder path for `<optgroup>` or folder UI.
 * @param {Array<any>} items - Items to group.
 * @param {(item: any) => string} getPath - Accessor returning the path/type string.
 * @param {string} [fallback='Root'] - Label for items without a folder segment.
 * @returns {Array<{ folder: string, items: Array<any> }>}
 */
export function groupAssetsByFolder(items, getPath, fallback = 'Root') {
  const map = new Map();
  for (const item of items || []) {
    const folder = extractAssetFolder(getPath(item), fallback);
    if (!map.has(folder)) map.set(folder, []);
    map.get(folder).push(item);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => {
      if (a === fallback) return 1;
      if (b === fallback) return -1;
      return a.localeCompare(b);
    })
    .map(([folder, groupItems]) => ({ folder, items: groupItems }));
}

/**
 * Renders a searchable, folder-grouped collapsible list of placed map entities.
 * @param {{ items: Array<any>, getGroupKey: Function, getSearchText: Function, renderItem: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function GroupedEntityList({
  items = [],
  getGroupKey,
  getSearchText,
  renderItem,
  filterValue = '',
  onFilterChange = null,
  filterPlaceholder = 'Filter…',
  emptyText = 'Nothing placed yet — click the map to add one.',
  selectedIndex = null,
  getOriginalIndex = (_, idx) => idx,
}) {
  const [localFilter, setLocalFilter] = useState('');
  const [collapsed, setCollapsed] = useState({});

  const query = (onFilterChange ? filterValue : localFilter).trim().toLowerCase();
  const handleQueryChange = val => {
    if (onFilterChange) onFilterChange(val);
    else setLocalFilter(val);
  };

  const indexed = useMemo(
    () =>
      items
        .map((item, i) => ({ item, originalIndex: getOriginalIndex(item, i) }))
        .filter(({ item }) => !query || getSearchText(item).toLowerCase().includes(query)),
    [items, query, getSearchText, getOriginalIndex]
  );

  const groups = useMemo(() => {
    const map = new Map();
    for (const entry of indexed) {
      const key = getGroupKey(entry.item) || 'Ungrouped';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(entry);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, entries]) => ({ name, entries }));
  }, [indexed, getGroupKey]);

  // Auto-expand the group containing the currently selected item
  useEffect(() => {
    if (selectedIndex == null) return;
    const owner = groups.find(g => g.entries.some(e => e.originalIndex === selectedIndex));
    if (!owner) return;
    setCollapsed(prev => (prev[owner.name] ? { ...prev, [owner.name]: false } : prev));
  }, [selectedIndex, groups]);

  const defaultCollapsed = groups.length > 1 && items.length > 12;
  const isGroupOpen = name => {
    if (query) return true;
    if (collapsed[name] !== undefined) return !collapsed[name];
    return !defaultCollapsed;
  };

  const toggleGroup = name => {
    setCollapsed(prev => ({ ...prev, [name]: isGroupOpen(name) }));
  };

  const expandAll = () => {
    const next = {};
    for (const g of groups) next[g.name] = false;
    setCollapsed(next);
  };

  const collapseAll = () => {
    const next = {};
    for (const g of groups) next[g.name] = true;
    setCollapsed(next);
  };

  return (
    <div className="map-entity-groups">
      {items.length > 2 && (
        <div className="map-entity-groups__controls">
          <input
            type="search"
            className="map-toolbar__filter"
            value={onFilterChange ? filterValue : localFilter}
            onChange={e => handleQueryChange(e.target.value)}
            placeholder={filterPlaceholder}
            aria-label={filterPlaceholder}
          />
          {groups.length > 1 && (
            <div className="map-entity-groups__bulk">
              <button
                type="button"
                className="map-entity-groups__bulk-btn"
                onClick={expandAll}
                title="Expand all groups"
              >
                Expand
              </button>
              <button
                type="button"
                className="map-entity-groups__bulk-btn"
                onClick={collapseAll}
                title="Collapse all groups"
              >
                Collapse
              </button>
            </div>
          )}
        </div>
      )}

      <div className="map-editor__scroll-list">
        {items.length === 0 ? (
          <div className="map-editor__hint">{emptyText}</div>
        ) : groups.length === 0 ? (
          <div className="map-editor__hint">No items match “{query}”.</div>
        ) : groups.length === 1 && groups[0].name === 'Ungrouped' ? (
          groups[0].entries.map(({ item, originalIndex }) => renderItem(item, originalIndex))
        ) : (
          groups.map(group => {
            const open = isGroupOpen(group.name);
            return (
              <div key={group.name} className="map-entity-group">
                <button
                  type="button"
                  className="map-entity-group__header"
                  onClick={() => toggleGroup(group.name)}
                  aria-expanded={open}
                  title={`Toggle folder group ${group.name}`}
                >
                  <ChevronRight
                    size={12}
                    className={`map-entity-group__chevron${open ? ' is-open' : ''}`}
                    aria-hidden="true"
                  />
                  {open ? (
                    <FolderOpen size={12} className="map-entity-group__icon" aria-hidden="true" />
                  ) : (
                    <Folder size={12} className="map-entity-group__icon" aria-hidden="true" />
                  )}
                  <span className="map-entity-group__name">{group.name}</span>
                  <span className="map-editor__count-badge">{group.entries.length}</span>
                </button>
                {open && (
                  <div className="map-entity-group__items">
                    {group.entries.map(({ item, originalIndex }) =>
                      renderItem(item, originalIndex)
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

GroupedEntityList.propTypes = {
  items: PropTypes.array,
  getGroupKey: PropTypes.func.isRequired,
  getSearchText: PropTypes.func.isRequired,
  renderItem: PropTypes.func.isRequired,
  filterValue: PropTypes.string,
  onFilterChange: PropTypes.func,
  filterPlaceholder: PropTypes.string,
  emptyText: PropTypes.string,
  selectedIndex: PropTypes.number,
  getOriginalIndex: PropTypes.func,
};

export default GroupedEntityList;
