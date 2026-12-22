import { useEffect } from 'react';

/**
 * React hook that manages package & template load orientation.
 * Runs AFTER `useToolOpeners` in `App` so `onOpenFile` and `onOpenOverview`
 * are guaranteed to be bound to the newly committed `zip` and `manifestData`.
 */
export function usePackageLoadOrientation({
  zip,
  pending,
  onOpenOverview,
  onComplete,
  pendingTemplateOpen,
  onClearPendingTemplate,
  findEntryByPath,
  onOpenFile,
}) {
  useEffect(() => {
    if (!pending || !zip) return;
    onOpenOverview();
    onComplete();
  }, [onComplete, onOpenOverview, pending, zip]);

  useEffect(() => {
    if (!pendingTemplateOpen || !zip || zip !== pendingTemplateOpen.fs) return;
    const { mapPath } = pendingTemplateOpen;
    onClearPendingTemplate?.();
    if (mapPath && typeof onOpenFile === 'function') {
      const entry = findEntryByPath?.(mapPath) || zip.find?.(mapPath);
      if (entry) {
        Promise.resolve(onOpenFile(entry)).catch(() => {
          onOpenOverview?.();
        });
        return;
      }
    }
    onOpenOverview?.();
  }, [
    pendingTemplateOpen,
    zip,
    findEntryByPath,
    onOpenFile,
    onOpenOverview,
    onClearPendingTemplate,
  ]);
}

export default usePackageLoadOrientation;
