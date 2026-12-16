import { useState, useCallback, useEffect, useRef } from 'react';
import { revokePreviewUrl } from '../blobUrls.js';
import { resolveToolForFile } from '../../shell/toolRegistry.js';
import { ALL_WORKSPACE_TOOL_IDS, getPerspectiveForTool } from '../../shell/perspectives.js';
import { commands } from '../../shell/commands/commands.js';

/**
 * Manages multi-document workspace tabs, dirty-tab close confirmation,
 * per-tab preview Blob URL cleanup, active tool / Studio Perspective sync,
 * asset drawer visibility, recent assets, and keyboard tab cycling (ED-01).
 * @param {{ dirtyPathsRef: any, clearDirtyPath: string, setDirectDirtyPaths: Array, hasZip?: boolean }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function useWorkspaceTabs({
  dirtyPathsRef,
  clearDirtyPath,
  setDirectDirtyPaths,
  hasZip = false,
} = {}) {
  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [pendingCloseTab, setPendingCloseTab] = useState(null);
  const [activeTool, setActiveTool] = useState('map-editor');
  const [perspective, setPerspective] = useState(
    () => getPerspectiveForTool('map-editor') || 'world'
  );
  const [assetsOpen, setAssetsOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 900
  );
  const [recentAssets, setRecentAssets] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pixospritz_recent_assets') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const tabsRef = useRef([]);
  const activeTabIdRef = useRef(null);
  const previewUrlsRef = useRef(new Map());

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  useEffect(() => {
    const next = getPerspectiveForTool(activeTool);
    if (next) setPerspective(next);
  }, [activeTool]);

  useEffect(() => {
    const wide = typeof window === 'undefined' || window.innerWidth > 900;
    setAssetsOpen(Boolean(hasZip) && wide);
  }, [hasZip]);

  useEffect(() => {
    if (activeTabId === 'project-overview') {
      setActiveTool('world-overview');
      return;
    }
    if (!activeTabId) return;
    const tool = resolveToolForFile(activeTabId);
    if (tool) {
      setActiveTool(tool.id);
      return;
    }
    const nonFileTools = new Set([
      ...ALL_WORKSPACE_TOOL_IDS,
      'settings',
      'skybox-editor',
      'portal-editor',
      'behavior-editor',
      'light-editor',
    ]);
    if (nonFileTools.has(activeTabId)) {
      setActiveTool(activeTabId);
    }
  }, [activeTabId]);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls.values()) revokePreviewUrl(url);
      urls.clear();
    };
  }, []);

  const recordRecentAsset = useCallback(path => {
    if (!path) return;
    setRecentAssets(prev => {
      const next = [path, ...prev.filter(p => p !== path)].slice(0, 20);
      try {
        localStorage.setItem('pixospritz_recent_assets', JSON.stringify(next));
      } catch {
        /* storage may be unavailable */
      }
      return next;
    });
  }, []);

  const openTab = useCallback((id, label, element, kind = 'document') => {
    setTabs(prev => {
      const idx = prev.findIndex(t => t.id === id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], label, element: element || updated[idx].element, kind };
        return updated;
      }
      return [...prev, { id, label, element, kind }];
    });
    setActiveTabId(id);
  }, []);

  const doCloseTab = useCallback(
    id => {
      setTabs(prev => {
        const remaining = prev.filter(t => t.id !== id);
        setActiveTabId(curr => {
          if (curr === id) {
            return remaining.length > 0 ? remaining[remaining.length - 1].id : null;
          }
          return curr;
        });
        return remaining;
      });
      clearDirtyPath?.(id);
      setDirectDirtyPaths?.(prev => prev.filter(p => p !== id));
      const url = previewUrlsRef.current.get(id);
      if (url) {
        revokePreviewUrl(url);
        previewUrlsRef.current.delete(id);
      }
    },
    [clearDirtyPath, setDirectDirtyPaths]
  );

  const closeTab = useCallback(
    id => {
      const isDirty = dirtyPathsRef?.current?.includes(id);
      if (isDirty) {
        setPendingCloseTab(id);
        return;
      }
      doCloseTab(id);
    },
    [dirtyPathsRef, doCloseTab]
  );

  const cycleTab = useCallback(direction => {
    setTabs(currentTabs => {
      if (currentTabs.length <= 1) return currentTabs;
      setActiveTabId(currentActive => {
        const idx = currentTabs.findIndex(t => t.id === currentActive);
        if (idx === -1) return currentTabs[0].id;
        const nextIdx = (idx + direction + currentTabs.length) % currentTabs.length;
        return currentTabs[nextIdx].id;
      });
      return currentTabs;
    });
  }, []);

  // Tab keyboard shortcuts: ctrl+tab / ctrl+shift+tab cycle, ctrl+w closes active tab.
  useEffect(() => {
    const offNext = commands.register({
      id: 'shell.next-tab',
      title: 'Next open document',
      group: 'shell',
      shortcut: 'ctrl+tab',
      run: () => cycleTab(1),
    });
    const offPrev = commands.register({
      id: 'shell.prev-tab',
      title: 'Previous open document',
      group: 'shell',
      shortcut: 'ctrl+shift+tab',
      run: () => cycleTab(-1),
    });
    const offClose = commands.register({
      id: 'shell.close-tab',
      title: 'Close active document',
      group: 'shell',
      shortcut: 'ctrl+w',
      run: () => {
        if (activeTabIdRef.current) closeTab(activeTabIdRef.current);
      },
    });
    return () => {
      offNext();
      offPrev();
      offClose();
    };
  }, [cycleTab, closeTab]);

  return {
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    tabsRef,
    activeTabIdRef,
    previewUrlsRef,
    pendingCloseTab,
    setPendingCloseTab,
    activeTool,
    setActiveTool,
    perspective,
    setPerspective,
    assetsOpen,
    setAssetsOpen,
    recentAssets,
    recordRecentAsset,
    openTab,
    doCloseTab,
    closeTab,
    cycleTab,
  };
}

export default useWorkspaceTabs;
