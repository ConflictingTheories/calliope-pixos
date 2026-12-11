import { useCallback, useRef } from 'react';

/**
 * Coordinates package-wide dirty save flushing and autosave triggers (ED-04).
 */
export function useProjectLifecycle({ dirtyPathsRef, inFlightWritesRef, toast } = {}) {
  const flushDirtySaves = useCallback(async () => {
    if (!dirtyPathsRef?.current?.length) return false;
    for (const tabId of dirtyPathsRef.current) {
      document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId } }));
    }
    await Promise.resolve();
    if (inFlightWritesRef?.current?.size > 0) {
      await Promise.allSettled([...inFlightWritesRef.current]);
    }
    toast?.info?.('Saved pending edits before playtesting');
    return true;
  }, [dirtyPathsRef, inFlightWritesRef, toast]);

  const flushDirtySavesRef = useRef(flushDirtySaves);
  flushDirtySavesRef.current = flushDirtySaves;

  return {
    flushDirtySaves,
    flushDirtySavesRef,
  };
}

export default useProjectLifecycle;
