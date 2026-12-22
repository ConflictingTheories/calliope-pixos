/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – AssetCatalog
 * Spec-driven asset browser with live thumbnails, collapsible
 * folder tree navigation (Folders & Categories views), quick
 * status filters (All / Modified / Issues), validation badges,
 * and cross-asset linkage navigation.
 */

import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import './AssetCatalog.css';
import { preloadTool, resolveToolForFile } from './toolRegistry.js';
import {
  AlertCircle,
  AlertTriangle,
  Box,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Code,
  Copy,
  Database,
  ExternalLink,
  File as FileIcon,
  FileCode,
  Film,
  Folder,
  FolderOpen,
  FolderTree,
  Gamepad2,
  Image as ImageIcon,
  Layers,
  LayoutList,
  Link2,
  Map as MapIcon,
  Music,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
  Zap,
} from 'lucide-react';
import { buildAssetFolderTree, collectFolderKeys, getAncestorFolderKeys } from './assetTree.js';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../shared/components/ContextMenu.jsx';
import { useToast } from '../shared/components/Toast.jsx';

/**
 * @param {{ category: string, size?: number }} props - Component props.
 * @returns {JSX.Element}
 */
function CategoryIcon({ category, size = 15 }) {
  switch (category) {
    case 'maps':
      return <MapIcon size={size} />;
    case 'modes':
      return <Gamepad2 size={size} />;
    case 'characters':
      return <User size={size} />;
    case 'database':
      return <Database size={size} />;
    case 'vfx':
      return <Sparkles size={size} />;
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

/**
 * @param {string} search - Search.
 * @param {...*} fields - Fields.
 * @returns {boolean}
 */
const matchesSearch = (search, ...fields) =>
  !search || fields.join(' ').toLowerCase().includes(search);

/**
 * A small "modified since export" / "in sync" status dot.
 * @param {{ sync: string }} props - Component props.
 * @returns {JSX.Element}
 */
function SyncDot({ sync }) {
  const state = sync || 'ok';
  const label = state === 'warn' ? 'Modified since export' : 'In sync with export';
  return <span className={`asset-catalog__sync ${state}`} title={label} aria-label={label} />;
}

/**
 * @param {{ categories?: Array<any>, recentPaths?: Array<any>, selectedId: string, thumbnails?: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function AssetCatalog({
  categories = [],
  recentPaths = [],
  selectedId,
  thumbnails = null,
  issuesByPath = null,
  onSelect,
  onOpenLink,
  onAdd,
  onImport,
  onDelete,
  onClose,
  onDropFiles,
}) {
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
  const [dragOver, setDragOver] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [folderExpanded, setFolderExpanded] = useState({});
  const [managedOpen, setManagedOpen] = useState({});
  const [viewMode, setViewMode] = useState('categories'); // 'categories' | 'folders'
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'modified' | 'issues' | 'recent'
  const [showRawPaths, setShowRawPaths] = useState(false);
  const lastSelectedId = useRef(null);
  const recentSet = new Set(recentPaths);

  const [searchText, setSearchText] = useState('');
  const deferredSearchText = useDeferredValue(searchText);
  const normalizedSearch = deferredSearchText.trim().toLowerCase();

  const toggleCategory = key => {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  };
  const isExpanded = key =>
    expanded[key] === true || Boolean(normalizedSearch) || filterMode !== 'all';

  const isFolderOpen = (scopeKey, folderKey, defaultOpen) => {
    if (normalizedSearch || filterMode !== 'all') return true;
    const fullKey = `${scopeKey}:${folderKey}`;
    if (folderExpanded[fullKey] !== undefined) return Boolean(folderExpanded[fullKey]);
    return defaultOpen;
  };

  const toggleFolder = (scopeKey, folderKey, currentOpen) => {
    const fullKey = `${scopeKey}:${folderKey}`;
    setFolderExpanded(prev => ({ ...prev, [fullKey]: !currentOpen }));
  };

  const { modifiedTotal, issuesTotal, recentTotal, visibleCategories } = useMemo(() => {
    let modCount = 0;
    let issCount = 0;
    let recCount = 0;
    const isMod = item =>
      item.sync === 'warn' || (item.managedItems || []).some(m => m.sync === 'warn');
    const isIss = item => {
      if (!issuesByPath) return false;
      if (issuesByPath.has(item.path)) return true;
      return (item.managedItems || []).some(m => issuesByPath.has(m.path));
    };
    const isRec = item =>
      recentSet.has(item.path) || (item.managedItems || []).some(m => recentSet.has(m.path));
    for (const cat of categories) {
      for (const item of cat.items || []) {
        if (isMod(item)) modCount += 1;
        if (isIss(item)) issCount += 1;
        if (isRec(item)) recCount += 1;
      }
    }
    const vis = categories
      .map(category => ({
        ...category,
        items: (category.items || []).filter(item => {
          if (filterMode === 'modified' && !isMod(item)) return false;
          if (filterMode === 'issues' && !isIss(item)) return false;
          if (filterMode === 'recent' && !isRec(item)) return false;
          return matchesSearch(
            normalizedSearch,
            item.displayName || item.name,
            item.name,
            item.path,
            ...(item.managedItems || []).map(m => `${m.name} ${m.path}`)
          );
        }),
      }))
      .filter(category => category.items.length > 0);
    return {
      modifiedTotal: modCount,
      issuesTotal: issCount,
      recentTotal: recCount,
      visibleCategories: vis,
    };
  }, [categories, issuesByPath, recentSet, filterMode, normalizedSearch]);

  const allVisibleItems = useMemo(
    () => visibleCategories.flatMap(category => category.items || []),
    [visibleCategories]
  );

  const rootFolderTree = useMemo(
    () => buildAssetFolderTree(allVisibleItems, { stripPrefix: '' }),
    [allVisibleItems]
  );

  const categoryTrees = useMemo(() => {
    const map = new Map();
    for (const category of visibleCategories) {
      map.set(category.key, buildAssetFolderTree(category.items, { stripPrefix: category.key }));
    }
    return map;
  }, [visibleCategories]);

  // Auto-reveal the category, ancestor folders, and managed group that own the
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
      const catAncestors = getAncestorFolderKeys(parent.path, category.key);
      const rootAncestors = getAncestorFolderKeys(parent.path, '');
      if (catAncestors.length > 0 || rootAncestors.length > 0) {
        setFolderExpanded(prev => {
          const next = { ...prev };
          for (const fk of catAncestors) next[`${category.key}:${fk}`] = true;
          for (const fk of rootAncestors) next[`root:${fk}`] = true;
          return next;
        });
      }
      if (parent.path !== selectedId) {
        setManagedOpen(prev => (prev[parent.path] ? prev : { ...prev, [parent.path]: true }));
      }
      break;
    }
  }, [categories, selectedId]);

  const handleExpandAll = () => {
    if (viewMode === 'folders') {
      const next = {};
      for (const fk of collectFolderKeys(rootFolderTree)) next[`root:${fk}`] = true;
      setFolderExpanded(prev => ({ ...prev, ...next }));
      return;
    }
    const nextCats = {};
    const nextFolders = {};
    for (const category of visibleCategories) {
      nextCats[category.key] = true;
      const tree = categoryTrees.get(category.key);
      for (const fk of collectFolderKeys(tree)) nextFolders[`${category.key}:${fk}`] = true;
    }
    setExpanded(prev => ({ ...prev, ...nextCats }));
    setFolderExpanded(prev => ({ ...prev, ...nextFolders }));
  };

  const handleCollapseAll = () => {
    if (viewMode === 'folders') {
      const next = {};
      for (const fk of collectFolderKeys(rootFolderTree)) next[`root:${fk}`] = false;
      setFolderExpanded(prev => ({ ...prev, ...next }));
      return;
    }
    const nextCats = {};
    const nextFolders = {};
    for (const category of visibleCategories) {
      nextCats[category.key] = false;
      const tree = categoryTrees.get(category.key);
      for (const fk of collectFolderKeys(tree)) nextFolders[`${category.key}:${fk}`] = false;
    }
    setExpanded(prev => ({ ...prev, ...nextCats }));
    setFolderExpanded(prev => ({ ...prev, ...nextFolders }));
  };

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

  const renderAssetItem = item => {
    const isSelected = selectedId === item.path;
    const label = item.displayName || item.name;
    const managed = item.managedItems || [];
    const hasManaged = managed.length > 0;
    const managedExpanded =
      managedOpen[item.path] !== undefined
        ? Boolean(managedOpen[item.path])
        : Boolean(normalizedSearch);
    const thumbSrc =
      thumbnails?.get(item.path) ||
      (item.links || []).map(l => thumbnails?.get(l.target)).find(Boolean) ||
      null;
    const itemIssues = issuesByPath?.get(item.path) || [];
    const hasError = itemIssues.some(i => i.severity === 'error');
    const hasWarning = !hasError && itemIssues.length > 0;

    return (
      <div key={item.path} className={`asset-catalog__item${isSelected ? ' is-selected' : ''}`}>
        <button
          type="button"
          data-asset-path={item.path}
          className="asset-catalog__item-main"
          onClick={() => onSelect?.(item.path)}
          onContextMenu={e =>
            openContextMenu(e, { kind: 'asset', item, label, issues: itemIssues })
          }
          onMouseEnter={() => {
            const t = resolveToolForFile(item.path);
            if (t) preloadTool(t.id);
          }}
          title={item.path}
          aria-pressed={isSelected}
          aria-label={`${label}, ${item.path}, ${
            item.sync === 'warn' ? 'modified since export' : 'in sync with export'
          }`}
        >
          {thumbSrc ? (
            <span className="asset-catalog__item-thumb px-checkerboard" aria-hidden="true">
              <img src={thumbSrc} alt="" loading="lazy" decoding="async" />
            </span>
          ) : (
            <span className="asset-catalog__item-icon" aria-hidden="true">
              <CategoryIcon category={item.category} size={15} />
            </span>
          )}
          <span className="asset-catalog__item-label">
            <span className="asset-catalog__item-name">{label}</span>
            {showRawPaths && <code className="asset-catalog__item-path">{item.path}</code>}
          </span>
          {hasError && (
            <span
              className="asset-catalog__issue-icon is-error"
              title={itemIssues[0]?.message || 'Validation error'}
            >
              <AlertCircle size={12} />
            </span>
          )}
          {hasWarning && (
            <span
              className="asset-catalog__issue-icon is-warning"
              title={itemIssues[0]?.message || 'Validation warning'}
            >
              <AlertTriangle size={12} />
            </span>
          )}
          {hasManaged && (
            <span className="asset-catalog__item-badge" title={`${managed.length} managed files`}>
              {managed.length}
            </span>
          )}
          <SyncDot sync={item.sync} />
        </button>

        {/* Managed sidecars */}
        {hasManaged && (
          <div className="asset-catalog__managed-group">
            <button
              type="button"
              className="asset-catalog__managed-toggle"
              onClick={() => setManagedOpen(prev => ({ ...prev, [item.path]: !managedExpanded }))}
              aria-expanded={managedExpanded}
              aria-controls={`managed-${item.path}`}
              title="Show managed files"
            >
              <span
                className={`asset-catalog__managed-toggle-icon ${managedExpanded ? 'is-open' : ''}`}
                aria-hidden="true"
              >
                <ChevronRight size={12} />
              </span>
              <span className="asset-catalog__managed-toggle-label">Managed files</span>
              <span className="asset-catalog__managed-count">{managed.length}</span>
            </button>
            <div
              id={`managed-${item.path}`}
              className="asset-catalog__managed-items"
              hidden={!managedExpanded}
            >
              {managedExpanded &&
                managed.map(entry => {
                  const managedSelected = selectedId === entry.path;
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      className={`asset-catalog__managed-item${
                        managedSelected ? ' is-selected' : ''
                      }`}
                      onClick={() => onSelect?.(entry.path, { openRaw: true })}
                      onContextMenu={e =>
                        openContextMenu(e, { kind: 'managed', entry, parent: item })
                      }
                      title={`${entry.path} — edit by hand`}
                      aria-pressed={managedSelected}
                      aria-label={`${entry.displayName || entry.name}, ${entry.path}`}
                    >
                      <span className="asset-catalog__managed-item-icon" aria-hidden="true">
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
                        <code className="asset-catalog__managed-item-path">{entry.path}</code>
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
  };

  const renderFolderNode = (folder, scopeKey, defaultOpen, depth = 0) => {
    const open = isFolderOpen(scopeKey, folder.key, defaultOpen);
    return (
      <div
        key={`${scopeKey}:${folder.key}`}
        className="asset-catalog__folder"
        data-folder-path={folder.key}
      >
        <button
          type="button"
          className="asset-catalog__folder-header"
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          onClick={() => toggleFolder(scopeKey, folder.key, open)}
          onContextMenu={e => openContextMenu(e, { kind: 'folder', folder, scopeKey, open })}
          aria-expanded={open}
          title={`Folder: ${folder.key} (${folder.totalCount})`}
        >
          <span
            className={`asset-catalog__folder-toggle${open ? ' is-open' : ''}`}
            aria-hidden="true"
          >
            <ChevronRight size={12} />
          </span>
          <span className="asset-catalog__folder-icon" aria-hidden="true">
            {open ? <FolderOpen size={13} /> : <Folder size={13} />}
          </span>
          <span className="asset-catalog__folder-name">{folder.name}</span>
          <span className="asset-catalog__category-count">{folder.totalCount}</span>
        </button>
        {open && (
          <div className="asset-catalog__folder-children">
            {folder.folders.map(sub => renderFolderNode(sub, scopeKey, defaultOpen, depth + 1))}
            <div style={{ paddingLeft: `${8 + depth * 12}px` }}>
              {folder.items.map(renderAssetItem)}
            </div>
          </div>
        )}
      </div>
    );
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
        <div className="asset-catalog__header-actions">
          {categories.length > 0 && (
            <>
              <button
                type="button"
                className="asset-catalog__icon-btn"
                onClick={handleExpandAll}
                title="Expand all folders and categories"
                aria-label="Expand all folders"
              >
                <ChevronsUpDown size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="asset-catalog__icon-btn"
                onClick={handleCollapseAll}
                title="Collapse all folders and categories"
                aria-label="Collapse all folders"
              >
                <ChevronsDownUp size={13} aria-hidden="true" />
              </button>
            </>
          )}
          {onClose && (
            <button
              type="button"
              className="asset-catalog__close"
              onClick={onClose}
              title="Close panel"
              aria-label="Close assets panel"
            >
              <X className="asset-catalog__close-icon" size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="asset-catalog__actions">
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="asset-catalog__btn asset-catalog__btn--primary"
            title="Create a new package asset"
            aria-label="+ Add"
          >
            <Plus className="asset-catalog__btn-icon" size={13} aria-hidden="true" />
            Add
          </button>
        )}
        {onImport && (
          <button
            type="button"
            onClick={onImport}
            className="asset-catalog__btn"
            title="Import files into package"
          >
            <Upload className="asset-catalog__btn-icon" size={13} aria-hidden="true" />
            Import
          </button>
        )}
        {selectedId && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="asset-catalog__btn asset-catalog__btn--danger"
            title="Delete selected asset"
            aria-label="Delete selected asset"
          >
            <Trash2 className="asset-catalog__btn-icon" size={13} aria-hidden="true" />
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
            <Search className="asset-catalog__search-icon" size={13} aria-hidden="true" />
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
          <div className="asset-catalog__filters" role="group" aria-label="Filter assets">
            <button
              type="button"
              className={`asset-catalog__filter-chip${viewMode === 'categories' ? ' is-active' : ''}`}
              onClick={() => setViewMode('categories')}
              title="Group assets by category with collapsible subfolders"
              aria-pressed={viewMode === 'categories'}
            >
              <LayoutList size={11} aria-hidden="true" />
              Categories
            </button>
            <button
              type="button"
              className={`asset-catalog__filter-chip${viewMode === 'folders' ? ' is-active' : ''}`}
              onClick={() => setViewMode('folders')}
              title="Browse full package directory hierarchy"
              aria-pressed={viewMode === 'folders'}
            >
              <FolderTree size={11} aria-hidden="true" />
              Folders
            </button>
            {(modifiedTotal > 0 || issuesTotal > 0 || recentTotal > 0) && (
              <>
                <button
                  type="button"
                  className={`asset-catalog__filter-chip${filterMode === 'all' ? ' is-active' : ''}`}
                  onClick={() => setFilterMode('all')}
                >
                  All
                </button>
                {recentTotal > 0 && (
                  <button
                    type="button"
                    className={`asset-catalog__filter-chip${
                      filterMode === 'recent' ? ' is-active' : ''
                    }`}
                    onClick={() => setFilterMode(m => (m === 'recent' ? 'all' : 'recent'))}
                  >
                    Recent ({recentTotal})
                  </button>
                )}
                {modifiedTotal > 0 && (
                  <button
                    type="button"
                    className={`asset-catalog__filter-chip${
                      filterMode === 'modified' ? ' is-active' : ''
                    }`}
                    onClick={() => setFilterMode(m => (m === 'modified' ? 'all' : 'modified'))}
                  >
                    Modified ({modifiedTotal})
                  </button>
                )}
                {issuesTotal > 0 && (
                  <button
                    type="button"
                    className={`asset-catalog__filter-chip asset-catalog__filter-chip--issue${
                      filterMode === 'issues' ? ' is-active' : ''
                    }`}
                    onClick={() => setFilterMode(m => (m === 'issues' ? 'all' : 'issues'))}
                  >
                    Issues ({issuesTotal})
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              className={`asset-catalog__filter-chip${showRawPaths ? ' is-active' : ''}`}
              onClick={() => setShowRawPaths(v => !v)}
              title="Toggle raw file paths in the asset list"
              aria-pressed={showRawPaths}
            >
              Raw files
            </button>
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
            {normalizedSearch
              ? `No assets match “${searchText.trim()}”.`
              : `No ${filterMode} assets in package.`}
          </div>
        ) : viewMode === 'folders' ? (
          <div className="asset-catalog__folder-tree" role="tree" aria-label="Package folders">
            {rootFolderTree.folders.map(folder =>
              renderFolderNode(folder, 'root', allVisibleItems.length <= 20, 0)
            )}
            {rootFolderTree.items.map(renderAssetItem)}
          </div>
        ) : (
          visibleCategories.map(category => {
            const items = category.items || [];
            const open = isExpanded(category.key);
            const tree = categoryTrees.get(category.key);
            const hasFolders = Boolean(tree && tree.folders.length > 0);
            const defaultSubfoldersOpen = items.length <= 20;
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
                  onContextMenu={e =>
                    openContextMenu(e, { kind: 'category', category, open, count: items.length })
                  }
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
                    <CategoryIcon category={category.key} size={15} />
                  </span>
                  <span className="asset-catalog__category-title">{category.title}</span>
                  <span className="asset-catalog__category-count">{items.length}</span>
                </button>
                <div
                  className="asset-catalog__category-items"
                  id={`asset-category-${category.key}`}
                  hidden={!open}
                >
                  {open &&
                    (hasFolders ? (
                      <>
                        {tree.folders.map(folder =>
                          renderFolderNode(folder, category.key, defaultSubfoldersOpen, 0)
                        )}
                        {tree.items.map(renderAssetItem)}
                      </>
                    ) : (
                      items.map(renderAssetItem)
                    ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {ctxMenu?.data &&
        (() => {
          const data = ctxMenu.data;
          if (data.kind === 'asset') {
            const { item, label, issues } = data;
            const tool = resolveToolForFile(item.path);
            const links = item.links || [];
            const refs = item.referencedBy || [];
            const info = [
              { label: 'Editor', value: tool?.title || 'Raw Text' },
              { label: 'Sync', value: item.sync === 'warn' ? 'Modified since export' : 'In sync' },
            ];
            if (issues?.length) {
              info.push({
                label: 'Issues',
                value: `${issues.length} issue${issues.length === 1 ? '' : 's'}`,
              });
            }
            if (refs.length > 0) {
              info.push({
                label: 'Used By',
                value: `${refs.length} asset${refs.length === 1 ? '' : 's'}`,
              });
            }
            const menuItems = [
              {
                id: 'open-asset',
                label: `Open in ${tool?.title || 'Editor'}`,
                icon: <ExternalLink size={13} />,
                shortcut: 'Enter',
                onClick: () => onSelect?.(item.path),
              },
              {
                id: 'open-raw',
                label: 'Edit Raw File',
                icon: <FileCode size={13} />,
                onClick: () => onSelect?.(item.path, { openRaw: true }),
              },
              { type: 'separator' },
              {
                id: 'copy-path',
                label: 'Copy Asset Path',
                icon: <Copy size={13} />,
                onClick: () => copyTextToClipboard(item.path, toast, `Copied ${item.path}`),
              },
              {
                id: 'copy-name',
                label: 'Copy Asset Name',
                icon: <Copy size={13} />,
                onClick: () => copyTextToClipboard(label, toast, `Copied ${label}`),
              },
            ];
            if (links.length > 0 && onOpenLink) {
              menuItems.push({ type: 'separator' });
              menuItems.push({ type: 'section', label: 'Linked Assets' });
              links.slice(0, 4).forEach(link => {
                menuItems.push({
                  id: `link-${link.target}`,
                  label: link.label || link.target,
                  meta: link.type,
                  icon: <Link2 size={13} />,
                  onClick: () => onOpenLink(link.target, link.label),
                });
              });
            }
            if (onDelete) {
              menuItems.push({ type: 'separator' });
              menuItems.push({
                id: 'delete-asset',
                label: 'Delete Asset…',
                icon: <Trash2 size={13} />,
                shortcut: 'Del',
                danger: true,
                onClick: () => onDelete(item.path),
              });
            }
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`Actions for ${label}`}
                header={{
                  title: label,
                  subtitle: item.path,
                  badge: item.category,
                  icon: <CategoryIcon category={item.category} size={13} />,
                }}
                info={info}
                items={menuItems}
                onClose={closeContextMenu}
              />
            );
          }
          if (data.kind === 'managed') {
            const { entry } = data;
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`Actions for ${entry.name}`}
                header={{
                  title: entry.name,
                  subtitle: entry.path,
                  badge: entry.label || 'Sidecar',
                  icon: <FileIcon size={13} />,
                }}
                info={[{ label: 'Sync', value: entry.sync === 'warn' ? 'Modified' : 'In sync' }]}
                items={[
                  {
                    id: 'open-raw',
                    label: 'Edit Raw File',
                    icon: <FileCode size={13} />,
                    onClick: () => onSelect?.(entry.path, { openRaw: true }),
                  },
                  {
                    id: 'copy-path',
                    label: 'Copy Path',
                    icon: <Copy size={13} />,
                    onClick: () => copyTextToClipboard(entry.path, toast, `Copied ${entry.path}`),
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          if (data.kind === 'folder') {
            const { folder, scopeKey, open } = data;
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`Folder actions for ${folder.name}`}
                header={{
                  title: folder.name,
                  subtitle: folder.key,
                  badge: `${folder.totalCount} items`,
                  icon: open ? <FolderOpen size={13} /> : <Folder size={13} />,
                }}
                items={[
                  {
                    id: 'toggle-folder',
                    label: open ? 'Collapse Folder' : 'Expand Folder',
                    icon: open ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />,
                    onClick: () => toggleFolder(scopeKey, folder.key, open),
                  },
                  {
                    id: 'expand-all',
                    label: 'Expand All',
                    icon: <ChevronsUpDown size={13} />,
                    onClick: handleExpandAll,
                  },
                  {
                    id: 'collapse-all',
                    label: 'Collapse All',
                    icon: <ChevronsDownUp size={13} />,
                    onClick: handleCollapseAll,
                  },
                  { type: 'separator' },
                  {
                    id: 'copy-folder',
                    label: 'Copy Folder Path',
                    icon: <Copy size={13} />,
                    onClick: () => copyTextToClipboard(folder.key, toast, `Copied ${folder.key}`),
                  },
                  {
                    id: 'add-asset',
                    label: 'New Asset…',
                    icon: <Plus size={13} />,
                    hidden: !onAdd,
                    onClick: () => onAdd?.(),
                  },
                  {
                    id: 'import-files',
                    label: 'Import Files…',
                    icon: <Upload size={13} />,
                    hidden: !onImport,
                    onClick: () => onImport?.(),
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          if (data.kind === 'category') {
            const { category, open, count } = data;
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`Category actions for ${category.title}`}
                header={{
                  title: category.title,
                  badge: `${count} items`,
                  icon: <CategoryIcon category={category.key} size={13} />,
                }}
                items={[
                  {
                    id: 'toggle-cat',
                    label: open ? 'Collapse Category' : 'Expand Category',
                    icon: open ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />,
                    onClick: () => toggleCategory(category.key),
                  },
                  {
                    id: 'expand-all',
                    label: 'Expand All',
                    icon: <ChevronsUpDown size={13} />,
                    onClick: handleExpandAll,
                  },
                  {
                    id: 'collapse-all',
                    label: 'Collapse All',
                    icon: <ChevronsDownUp size={13} />,
                    onClick: handleCollapseAll,
                  },
                  { type: 'separator' },
                  {
                    id: 'add-asset',
                    label: 'New Asset…',
                    icon: <Plus size={13} />,
                    hidden: !onAdd,
                    onClick: () => onAdd?.(),
                  },
                  {
                    id: 'import-files',
                    label: 'Import Files…',
                    icon: <Upload size={13} />,
                    hidden: !onImport,
                    onClick: () => onImport?.(),
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          return null;
        })()}
    </div>
  );
}

export const MemoAssetCatalog = memo(AssetCatalog);
MemoAssetCatalog.displayName = 'AssetCatalog';

export default MemoAssetCatalog;
