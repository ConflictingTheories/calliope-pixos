/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Code2, Copy, List, Settings, Trash2 } from 'lucide-react';
import { Input } from '@pixospritz/ui';
import { ContextMenu, copyTextToClipboard } from '../../shared/components/ContextMenu.jsx';

export function MenuIdField({ value, onCommit }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => onCommit(draft);
  return (
    <Input
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        }
      }}
      placeholder="main-menu"
    />
  );
}

export function MenuEditorContextMenu({
  ctxMenu,
  menuIds,
  menu,
  setSelectedMenuId,
  setSelectedItem,
  setPreviewSelection,
  duplicateMenu,
  removeMenu,
  duplicateItem,
  moveItem,
  removeItem,
  toast,
  onClose,
}) {
  if (!ctxMenu?.data) return null;
  const data = ctxMenu.data;

  if (data.kind === 'menu') {
    const { id, menu: targetMenu } = data;
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel={`Menu actions for ${targetMenu.title || id}`}
        header={{
          title: targetMenu.title || id,
          subtitle: id,
          badge: `${targetMenu.items?.length || 0} items`,
          icon: <List size={13} />,
        }}
        items={[
          {
            id: 'select-menu',
            label: 'Open Menu',
            icon: <List size={13} />,
            onClick: () => {
              setSelectedMenuId(id);
              setSelectedItem(0);
              setPreviewSelection(0);
            },
          },
          {
            id: 'dup-menu',
            label: 'Duplicate Menu',
            icon: <Copy size={13} />,
            onClick: () => {
              setSelectedMenuId(id);
              duplicateMenu();
            },
          },
          { type: 'separator' },
          {
            id: 'copy-menu-id',
            label: `Copy Menu ID (${id})`,
            icon: <Copy size={13} />,
            onClick: () => copyTextToClipboard(id, toast, `Copied ${id}`),
          },
          {
            id: 'copy-menu-pxs',
            label: 'Copy PixoScript Call',
            icon: <Code2 size={13} />,
            onClick: () =>
              copyTextToClipboard(
                `pixos.open_menu("${id}")`,
                toast,
                `Copied pixos.open_menu("${id}")`
              ),
          },
          { type: 'separator' },
          {
            id: 'del-menu',
            label: 'Delete Menu',
            icon: <Trash2 size={13} />,
            danger: true,
            disabled: menuIds.length <= 1,
            onClick: () => {
              setSelectedMenuId(id);
              removeMenu();
            },
          },
        ]}
        onClose={onClose}
      />
    );
  }

  if (data.kind === 'item') {
    const { row, index } = data;
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel={`Menu item actions for ${row.label || row.id}`}
        header={{
          title: row.label || '(untitled)',
          subtitle: row.id || undefined,
          badge: `Item #${index + 1}`,
          icon: <List size={13} />,
        }}
        info={[{ label: 'Action', value: row.action || 'none' }]}
        items={[
          {
            id: 'select-item',
            label: 'Select & Edit Item',
            icon: <Settings size={13} />,
            onClick: () => setSelectedItem(index),
          },
          {
            id: 'dup-item',
            label: 'Duplicate Item',
            icon: <Copy size={13} />,
            shortcut: 'Ctrl+D',
            onClick: () => duplicateItem(index),
          },
          {
            id: 'move-up',
            label: 'Move Up',
            icon: <ArrowUp size={13} />,
            disabled: index <= 0,
            onClick: () => moveItem(index, -1),
          },
          {
            id: 'move-down',
            label: 'Move Down',
            icon: <ArrowDown size={13} />,
            disabled: index >= (menu?.items?.length || 1) - 1,
            onClick: () => moveItem(index, 1),
          },
          { type: 'separator' },
          {
            id: 'copy-item-json',
            label: 'Copy Item JSON',
            icon: <Code2 size={13} />,
            onClick: () =>
              copyTextToClipboard(JSON.stringify(row, null, 2), toast, 'Copied item JSON'),
          },
          { type: 'separator' },
          {
            id: 'del-item',
            label: 'Remove Item',
            icon: <Trash2 size={13} />,
            shortcut: 'Del',
            danger: true,
            onClick: () => removeItem(index),
          },
        ]}
        onClose={onClose}
      />
    );
  }

  return null;
}
