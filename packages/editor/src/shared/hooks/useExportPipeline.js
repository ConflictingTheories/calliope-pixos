import { useState, useCallback, useEffect } from 'react';
import { playExportFanfare } from '../utils/uiSfx.js';

/**
 * Coordinates .pxz cartridge and .pxpack asset pack export modal workflows
 * and tracks last exported cartridge size telemetry.
 * @param {{ flushDirtySaves: any, onExported: Function }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function useExportPipeline({ flushDirtySaves, onExported } = {}) {
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [packExportOpen, setPackExportOpen] = useState(false);
  const [cartridgeBytes, setCartridgeBytes] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('pixospritz_cartridge_bytes'));
      return Number.isFinite(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const handleExported = event => {
      playExportFanfare();
      onExported?.(event);
      const bytes = event?.detail?.bytes;
      if (Number.isFinite(bytes) && bytes > 0) {
        setCartridgeBytes(bytes);
        try {
          localStorage.setItem('pixospritz_cartridge_bytes', String(bytes));
        } catch {
          /* storage may be unavailable */
        }
      }
    };
    window.addEventListener('px:release-exported', handleExported);
    return () => window.removeEventListener('px:release-exported', handleExported);
  }, [onExported]);

  const openCartridgeExport = useCallback(async () => {
    await flushDirtySaves?.();
    setExportDialogOpen(true);
  }, [flushDirtySaves]);

  const openPackExport = useCallback(async () => {
    await flushDirtySaves?.();
    setPackExportOpen(true);
  }, [flushDirtySaves]);

  return {
    exportDialogOpen,
    setExportDialogOpen,
    packExportOpen,
    setPackExportOpen,
    cartridgeBytes,
    openCartridgeExport,
    openPackExport,
  };
}

export default useExportPipeline;
