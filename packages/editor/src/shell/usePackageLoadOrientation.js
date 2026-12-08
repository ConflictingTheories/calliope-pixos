import { useEffect } from 'react';

export function usePackageLoadOrientation({ zip, pending, onOpenOverview, onComplete }) {
  useEffect(() => {
    if (!pending || !zip) return;
    onOpenOverview();
    onComplete();
  }, [onComplete, onOpenOverview, pending, zip]);
}

export default usePackageLoadOrientation;
