import { useEffect } from 'react';

/**
 * React hook that manages package load orientation.
 * @param {{ zip: JSZip, pending: any, onOpenOverview: Function, onComplete: Function }} options - Options object.
 */
export function usePackageLoadOrientation({ zip, pending, onOpenOverview, onComplete }) {
  useEffect(() => {
    if (!pending || !zip) return;
    onOpenOverview();
    onComplete();
  }, [onComplete, onOpenOverview, pending, zip]);
}

export default usePackageLoadOrientation;
