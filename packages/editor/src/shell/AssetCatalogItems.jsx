/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  Box,
  ChevronsDownUp,
  ChevronsUpDown,
  Code,
  Copy,
  Database,
  ExternalLink,
  FileCode,
  File as FileIcon,
  Film,
  Folder,
  FolderOpen,
  Gamepad2,
  Image as ImageIcon,
  Layers,
  Link2,
  Map as MapIcon,
  Music,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  User,
  Zap,
} from 'lucide-react';
import { ContextMenu, copyTextToClipboard } from '../shared/components/ContextMenu.jsx';
import { resolveToolForFile } from './toolRegistry.js';

export function CategoryIcon({ category, size = 15 }) {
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

export const matchesSearch = (search, ...fields) =>
  !search || fields.join(' ').toLowerCase().includes(search);

export function SyncDot({ sync }) {
  const state = sync || 'ok';
  const label = state === 'warn' ? 'Modified since export' : 'In sync with export';
  return <span className={`asset-catalog__sync ${state}`} title={label} aria-label={label} />;
}

export function AssetCatalogContextMenu({
  ctxMenu,
  onSelect,
  onOpenLink,
  onDelete,
  toggleFolder,
  handleExpandAll,
  handleCollapseAll,
  toggleCategory,
  onAdd,
  onImport,
  toast,
  onClose,
}) {
  if (!ctxMenu?.data) return null;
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
        onClose={onClose}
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
        onClose={onClose}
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
        onClose={onClose}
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
        onClose={onClose}
      />
    );
  }

  return null;
}
