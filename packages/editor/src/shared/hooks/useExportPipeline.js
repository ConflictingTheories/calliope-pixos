import { useState, useCallback } from 'react';

/**
 * Coordinates .pxz cartridge and .pxpack asset pack export modal workflows (ED-04).
 */
export function useExportPipeline({ flushDirtySaves } = {}) {
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [packExportOpen, setPackExportOpen] = useState(false);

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
    openCartridgeExport,
    openPackExport,
  };
}

export default useExportPipeline;
