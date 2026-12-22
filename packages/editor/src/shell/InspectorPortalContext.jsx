import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';

const InspectorPortalContext = createContext({
  slotEl: null,
  setSlotEl: () => {},
  hasPortaledInspector: false,
  registerPortaledInspector: () => () => {},
});

/**
 * Unified Shell Right Inspector Portal Provider.
 * Allows any Studio tool to project its inspector controls directly into the
 * Shell's single Right Inspector slot so panel placement, header chrome, and
 * collapse/close behavior stay 100% consistent across all 15 tools.
 */
export function InspectorPortalProvider({ children }) {
  const [slotEl, setSlotEl] = useState(null);
  const [portalCount, setPortalCount] = useState(0);

  const registerPortaledInspector = useCallback(() => {
    setPortalCount(c => c + 1);
    return () => setPortalCount(c => Math.max(0, c - 1));
  }, []);

  return (
    <InspectorPortalContext.Provider
      value={{
        slotEl,
        setSlotEl,
        hasPortaledInspector: portalCount > 0,
        registerPortaledInspector,
      }}
    >
      {children}
    </InspectorPortalContext.Provider>
  );
}

export function useInspectorPortal() {
  return useContext(InspectorPortalContext);
}

/**
 * Renders tool-specific inspector content inside the Shell's unified Right Inspector slot.
 * Falls back to inline rendering if mounted standalone (e.g. in isolated unit tests).
 */
export function ShellInspectorPortal({ children, fallbackInline = true }) {
  const { slotEl, registerPortaledInspector } = useInspectorPortal();

  useEffect(() => {
    if (!slotEl) return undefined;
    return registerPortaledInspector();
  }, [slotEl, registerPortaledInspector]);

  if (slotEl) {
    return createPortal(children, slotEl);
  }
  return fallbackInline ? children : null;
}

export default InspectorPortalProvider;
