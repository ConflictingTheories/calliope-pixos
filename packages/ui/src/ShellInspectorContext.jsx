/* eslint-disable react/prop-types */
/**
 * @fileoverview Shared React Context + Portal for docking tool-specific
 * inspectors into the PixoSpritz Studio Shell's unified Right Inspector pane.
 *
 * When a tool renders `<ShellInspectorPortal>` inside `<ShellInspectorProvider>`
 * (mounted by EditorShell), its inspector content portals into the Shell's
 * resizable Right Inspector. When rendered standalone (e.g., unit tests or
 * isolated previews without a provider), it falls back to rendering in-place.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

const ShellInspectorContext = createContext(null);

/**
 * Provides the unified Shell Right Inspector mount slot to descendant tools.
 */
export function ShellInspectorProvider({ children }) {
  const [slotEl, setSlotEl] = useState(null);
  const [portals, setPortals] = useState([]);

  const registerPortal = useCallback((id, title) => {
    setPortals(prev => {
      const next = prev.filter(p => p.id !== id);
      return [...next, { id, title: title || null }];
    });
    return () => {
      setPortals(prev => prev.filter(p => p.id !== id));
    };
  }, []);

  const activeTitle = portals.length > 0 ? portals[portals.length - 1].title : null;

  const value = useMemo(
    () => ({
      slotEl,
      setSlotEl,
      hasToolInspector: portals.length > 0,
      toolInspectorTitle: activeTitle,
      registerPortal,
    }),
    [slotEl, portals.length, activeTitle, registerPortal]
  );

  return <ShellInspectorContext.Provider value={value}>{children}</ShellInspectorContext.Provider>;
}

/**
 * Read the current Shell Inspector context (returns `null` when outside EditorShell).
 */
export function useShellInspector() {
  return useContext(ShellInspectorContext);
}

let nextPortalId = 1;

/**
 * Projects tool-specific inspector controls into the Shell's unified Right Inspector.
 * Falls back to rendering `children` in-place when no `ShellInspectorProvider` is present.
 */
export function ShellInspectorPortal({ title = null, children }) {
  const ctx = useContext(ShellInspectorContext);
  const [portalId] = useState(() => `shell-inspector-portal-${nextPortalId++}`);

  useEffect(() => {
    if (!ctx) return undefined;
    return ctx.registerPortal(portalId, title);
  }, [ctx, portalId, title]);

  if (!ctx) {
    return children;
  }

  if (!ctx.slotEl) {
    return null;
  }

  return createPortal(children, ctx.slotEl);
}
