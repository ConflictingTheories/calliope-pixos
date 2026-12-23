/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Check, Code2, Copy, FileText, Save, Wrench, X, XCircle } from 'lucide-react';
import { ContextMenu, copyTextToClipboard } from '../shared/components/ContextMenu.jsx';
import { getTool, resolveToolForFile } from './toolRegistry.js';
import { formatShortcut } from './commands/keymap.js';

/**
 * Right-click context menu for open document/tool tabs in EditorShell.
 */
export default function EditorTabContextMenu({
  tabMenu,
  tabs,
  dirtyPaths,
  activeTabId,
  isDirty,
  onSelectTab,
  onSave,
  handleSave,
  onSaveAll,
  onOpenAsText,
  onCloseTab,
  toast,
  onClose,
}) {
  if (!tabMenu?.data?.tab) return null;

  const { tab, dirty, isToolTab } = tabMenu.data;
  const resolvedTool = isToolTab ? getTool(tab.id) : resolveToolForFile(tab.id);
  const otherTabs = tabs.filter(t => t.id !== tab.id);
  const savedTabs = tabs.filter(t => !dirtyPaths.includes(t.id));

  return (
    <ContextMenu
      x={tabMenu.x}
      y={tabMenu.y}
      ariaLabel={`Tab actions for ${tab.label}`}
      header={{
        title: tab.label,
        subtitle: tab.id,
        badge: dirty ? 'Unsaved' : isToolTab ? 'Tool' : 'Document',
        icon: isToolTab ? <Wrench size={13} /> : <FileText size={13} />,
      }}
      info={[
        {
          label: 'Editor',
          value: resolvedTool?.title || (isToolTab ? 'Workspace Tool' : 'Document'),
        },
        { label: 'Status', value: dirty ? 'Modified (unsaved)' : 'Saved' },
        { label: 'Open Tabs', value: `${tabs.length}` },
      ]}
      items={[
        {
          id: 'save-tab',
          label: 'Save Document',
          icon: <Save size={13} />,
          shortcut: formatShortcut('Ctrl+S'),
          disabled: !onSave || !dirty,
          onClick: () => {
            if (tab.id !== activeTabId) onSelectTab?.(tab.id);
            handleSave();
          },
        },
        {
          id: 'save-all',
          label: `Save All (${dirtyPaths.length})`,
          icon: <Save size={13} />,
          shortcut: formatShortcut('Ctrl+Shift+S'),
          hidden: !onSaveAll || !isDirty,
          onClick: () => onSaveAll?.(),
        },
        {
          id: 'open-raw',
          label: 'Open as Raw Text',
          icon: <Code2 size={13} />,
          hidden: isToolTab || !onOpenAsText,
          onClick: () => {
            if (tab.id !== activeTabId) onSelectTab?.(tab.id);
            onOpenAsText?.(tab.id);
          },
        },
        {
          id: 'copy-path',
          label: 'Copy Path',
          icon: <Copy size={13} />,
          onClick: () => copyTextToClipboard(tab.id, toast, `Copied ${tab.id}`),
        },
        { type: 'separator' },
        {
          id: 'close-tab',
          label: 'Close Tab',
          icon: <X size={13} />,
          shortcut: formatShortcut('Ctrl+W'),
          hidden: !onCloseTab,
          onClick: () => onCloseTab?.(tab.id),
        },
        {
          id: 'close-others',
          label: `Close Other Tabs (${otherTabs.length})`,
          icon: <XCircle size={13} />,
          hidden: !onCloseTab || otherTabs.length === 0,
          onClick: () => otherTabs.forEach(t => onCloseTab?.(t.id)),
        },
        {
          id: 'close-saved',
          label: `Close Saved Tabs (${savedTabs.length})`,
          icon: <Check size={13} />,
          hidden: !onCloseTab || savedTabs.length === 0,
          onClick: () => savedTabs.forEach(t => onCloseTab?.(t.id)),
        },
        {
          id: 'close-all',
          label: 'Close All Tabs',
          icon: <XCircle size={13} />,
          danger: true,
          hidden: !onCloseTab || tabs.length <= 1,
          onClick: () => tabs.forEach(t => onCloseTab?.(t.id)),
        },
      ]}
      onClose={onClose}
    />
  );
}
