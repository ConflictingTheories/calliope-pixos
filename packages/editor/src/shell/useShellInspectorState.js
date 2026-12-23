/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Deterministic state controller for the Studio right-hand inspector & saved layout.
 *
 * Replaces multiple competing effects in EditorShell with explicit precedence:
 *  1. `toolOwnsInspector === true` always suppresses the shell inspector without
 *     mutating the user's underlying `userInspectorOpen` preference.
 *  2. Initial open state synchronously honours `savedLayout.inspectorOpen` on wide
 *     viewports so mount-time `selectedAssetId` never clobbers a saved closed layout.
 *  3. Subsequent `selectedAssetId` changes or `hasToolInspector` transitions
 *     (`false -> true`) open the inspector cleanly unless suppressed.
 *  4. On narrow viewports (`<= 900px`), Assets and Inspector drawers are mutually exclusive.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'pixospritz_workspace_layout';
const useIsoLayout = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function readSavedLayout() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function useShellInspectorState({
  isNarrow,
  toolOwnsInspector,
  hasToolInspector,
  selectedAssetId,
  assetsOpen,
  showConsole,
  onToggleAssets,
  onToggleConsole,
  syncInspectorState,
}) {
  const [savedLayout, setSavedLayout] = useState(readSavedLayout);

  const [userInspectorOpen, setUserInspectorOpen] = useState(() => {
    if (isNarrow) return false;
    const initialSaved = readSavedLayout();
    if (initialSaved && typeof initialSaved.inspectorOpen === 'boolean') {
      return initialSaved.inspectorOpen;
    }
    if (toolOwnsInspector) return false;
    return Boolean(hasToolInspector || selectedAssetId);
  });

  // Effective visibility: tool-owned inspector always suppresses shell inspector
  // while preserving the user's underlying preference for when they switch back.
  const inspectorOpen = toolOwnsInspector ? false : userInspectorOpen;

  // Restore saved assets/console visibility once on mount (wide viewports only).
  // `userInspectorOpen` is already initialized synchronously from savedLayout.
  const restoredSavedLayoutRef = useRef(false);
  useEffect(() => {
    if (restoredSavedLayoutRef.current || !savedLayout || isNarrow) return;
    restoredSavedLayoutRef.current = true;
    onToggleAssets?.(Boolean(savedLayout.assetsOpen));
    onToggleConsole?.(Boolean(savedLayout.consoleOpen));
  }, [savedLayout, isNarrow, onToggleAssets, onToggleConsole]);

  // Open inspector when a tool newly mounts a docked ShellInspectorPortal (false -> true).
  const prevHasToolInspectorRef = useRef(hasToolInspector);
  useIsoLayout(() => {
    const prev = prevHasToolInspectorRef.current;
    prevHasToolInspectorRef.current = hasToolInspector;
    if (!prev && hasToolInspector && !toolOwnsInspector && !isNarrow) {
      setUserInspectorOpen(true);
    }
  }, [hasToolInspector, toolOwnsInspector, isNarrow]);

  // Open inspector only when the user selects a *different* asset after initial mount.
  const prevSelectedAssetRef = useRef(selectedAssetId);
  useEffect(() => {
    const prev = prevSelectedAssetRef.current;
    prevSelectedAssetRef.current = selectedAssetId;
    if (!selectedAssetId || selectedAssetId === prev || toolOwnsInspector) return;
    if (isNarrow) onToggleAssets?.(false);
    setUserInspectorOpen(true);
  }, [selectedAssetId, isNarrow, onToggleAssets, toolOwnsInspector]);

  const handleAssetsVisibility = useCallback(
    nextOpen => {
      const shouldOpen = typeof nextOpen === 'boolean' ? nextOpen : !assetsOpen;
      if (isNarrow && shouldOpen) setUserInspectorOpen(false);
      onToggleAssets?.(shouldOpen);
    },
    [assetsOpen, isNarrow, onToggleAssets]
  );

  const handleInspectorVisibility = useCallback(
    nextOpen => {
      const shouldOpen =
        typeof nextOpen === 'function'
          ? Boolean(nextOpen(inspectorOpen))
          : typeof nextOpen === 'boolean'
            ? nextOpen
            : !inspectorOpen;
      if (isNarrow && shouldOpen) handleAssetsVisibility(false);
      setUserInspectorOpen(shouldOpen);
    },
    [handleAssetsVisibility, inspectorOpen, isNarrow]
  );

  const handleInspectorVisibilityRef = useRef(handleInspectorVisibility);
  handleInspectorVisibilityRef.current = handleInspectorVisibility;
  const stableSetInspectorOpen = useCallback(
    nextOpen => handleInspectorVisibilityRef.current?.(nextOpen),
    []
  );

  useEffect(() => {
    syncInspectorState?.(inspectorOpen, stableSetInspectorOpen);
  }, [inspectorOpen, stableSetInspectorOpen, syncInspectorState]);

  useEffect(() => {
    return () => syncInspectorState?.(false, null);
  }, [syncInspectorState]);

  const closeMobileDrawer = useCallback(() => {
    handleAssetsVisibility(false);
    handleInspectorVisibility(false);
  }, [handleAssetsVisibility, handleInspectorVisibility]);

  useEffect(() => {
    if (!isNarrow || (!assetsOpen && !inspectorOpen)) return undefined;
    const handleKeyDown = event => {
      if (event.key === 'Escape') closeMobileDrawer();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [assetsOpen, closeMobileDrawer, inspectorOpen, isNarrow]);

  const applyLayout = useCallback(
    layout => {
      if (layout === 'saved' && savedLayout) {
        onToggleAssets?.(Boolean(savedLayout.assetsOpen));
        setUserInspectorOpen(Boolean(savedLayout.inspectorOpen));
        onToggleConsole?.(Boolean(savedLayout.consoleOpen));
      }
    },
    [onToggleAssets, onToggleConsole, savedLayout]
  );

  const saveCurrentLayout = useCallback(() => {
    const layout = {
      assetsOpen: Boolean(assetsOpen),
      inspectorOpen: userInspectorOpen,
      consoleOpen: Boolean(showConsole),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      /* storage may be unavailable */
    }
    setSavedLayout(layout);
  }, [assetsOpen, userInspectorOpen, showConsole]);

  const clearSavedLayout = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* storage may be unavailable */
    }
    setSavedLayout(null);
  }, []);

  return {
    inspectorOpen,
    savedLayout,
    handleAssetsVisibility,
    handleInspectorVisibility,
    closeMobileDrawer,
    applyLayout,
    saveCurrentLayout,
    clearSavedLayout,
  };
}

export default useShellInspectorState;
