/**
 * @fileoverview Shared React Context + Portal for docking tool-specific
 * inspectors into the PixoSpritz Studio Shell's unified Right Inspector pane.
 *
 * - `ShellInspectorProvider` (mounted by EditorShell) supplies the DOM slot and
 *   tracks active tool inspector registrations.
 * - `ShellInspectorScope` (wrapped around each workspace tabpanel in App.jsx)
 *   ensures background/hidden tabs never register or stack into the active Right
 *   Inspector.
 * - `ShellInspectorPortal` portals children into the Shell's Right Inspector when
 *   inside an active provider scope, and falls back to rendering in-place when
 *   rendered standalone (e.g., isolated unit tests).
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const ShellInspectorContext = createContext(null);
const ShellInspectorScopeContext = createContext(true);

/**
 * Provides the unified Shell Right Inspector mount slot to descendant tools.
 */
export function ShellInspectorProvider({ children }) {
  const [slotEl, setSlotEl] = useState(null);
  const [portals, setPortals] = useState([]);
  const [inspectorState, setInspectorState] = useState({ open: false, setOpen: null });

  const syncInspectorState = useCallback((open, setOpen) => {
    setInspectorState(prev =>
      prev.open === open && prev.setOpen === setOpen ? prev : { open, setOpen }
    );
  }, []);

  const registerPortal = useCallback((id, title) => {
    const nextTitle = title || null;
    setPortals(prev => {
      const existing = prev[prev.length - 1];
      if (existing && existing.id === id && existing.title === nextTitle) return prev;
      const next = prev.filter(p => p.id !== id);
      return [...next, { id, title: nextTitle }];
    });
    return () => {
      setPortals(prev => {
        if (!prev.some(p => p.id === id)) return prev;
        return prev.filter(p => p.id !== id);
      });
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
      inspectorOpen: inspectorState.open,
      setInspectorOpen: inspectorState.setOpen,
      syncInspectorState,
    }),
    [
      slotEl,
      portals.length,
      activeTitle,
      registerPortal,
      inspectorState.open,
      inspectorState.setOpen,
      syncInspectorState,
    ]
  );

  return <ShellInspectorContext.Provider value={value}>{children}</ShellInspectorContext.Provider>;
}

/**
 * Marks a tabpanel subtree as active or inactive so hidden tabs do not leak
 * their `ShellInspectorPortal` content into the shared Right Inspector.
 */
export function ShellInspectorScope({ active = true, children }) {
  return (
    <ShellInspectorScopeContext.Provider value={Boolean(active)}>
      {children}
    </ShellInspectorScopeContext.Provider>
  );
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
  const isScopeActive = useContext(ShellInspectorScopeContext);
  const [portalId] = useState(() => `shell-inspector-portal-${nextPortalId++}`);

  const registerPortal = ctx?.registerPortal;
  useIsomorphicLayoutEffect(() => {
    if (!registerPortal || !isScopeActive) return undefined;
    return registerPortal(portalId, title);
  }, [registerPortal, isScopeActive, portalId, title]);

  if (!ctx) {
    return children;
  }

  if (!isScopeActive || !ctx.slotEl) {
    return null;
  }

  return createPortal(children, ctx.slotEl);
}
