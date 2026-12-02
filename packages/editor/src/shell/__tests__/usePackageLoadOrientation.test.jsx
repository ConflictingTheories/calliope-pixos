/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePackageLoadOrientation } from '../usePackageLoadOrientation.js';

describe('usePackageLoadOrientation', () => {
  it('opens the package overview after a package is loaded', () => {
    const zip = {};
    const onOpenOverview = vi.fn();
    const onComplete = vi.fn();

    renderHook(() =>
      usePackageLoadOrientation({
        zip,
        pending: true,
        onOpenOverview,
        onComplete,
      })
    );

    expect(onOpenOverview).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('waits until a package is available before opening the overview', () => {
    const onOpenOverview = vi.fn();
    const onComplete = vi.fn();
    const props = {
      zip: null,
      pending: true,
      onOpenOverview,
      onComplete,
    };
    const { rerender } = renderHook(
      current => usePackageLoadOrientation(current),
      { initialProps: props }
    );

    expect(onOpenOverview).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();

    rerender({ ...props, zip: {} });

    expect(onOpenOverview).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledOnce();
  });
});
