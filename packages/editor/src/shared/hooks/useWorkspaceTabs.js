import { useState, useCallback, useEffect, useRef } from 'react';
import { revokePreviewUrl } from '../blobUrls.js';

/**
 * Manages multi-document workspace tabs, dirty-tab close confirmation,
 * per-tab preview Blob URL cleanup, and keyboard tab cycling (ED-04).
 */
export function useWorkspaceTabs({ dirtyPathsRef, setDirectDirtyPaths }) {
  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [pendingCloseTab, setPendingCloseTab] = useState(null);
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
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls.values()) revokePreviewUrl(url);
      urls.clear();
    };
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
      setDirectDirtyPaths?.(prev => prev.filter(p => p !== id));
      const url = previewUrlsRef.current.get(id);
      if (url) {
        revokePreviewUrl(url);
        previewUrlsRef.current.delete(id);
      }
    },
    [setDirectDirtyPaths]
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
    openTab,
    doCloseTab,
    closeTab,
    cycleTab,
  };
}

export default useWorkspaceTabs;
