import { describe, it, expect } from 'vitest';
import { shouldAutoEnableTouchControls } from '../WebGLView.jsx';

describe('shouldAutoEnableTouchControls', () => {
  it('stays off on standard desktop mouse-only viewports', () => {
    expect(
      shouldAutoEnableTouchControls({
        isCoarsePointer: false,
        isNarrowMobile: false,
        isShortLandscape: false,
        isNarrowViewport: false,
        isTouchDevice: false,
        hasTouched: false,
      })
    ).toBe(false);
  });

  it('stays off on wide desktop touchscreens until touched when pointer is fine', () => {
    expect(
      shouldAutoEnableTouchControls({
        isCoarsePointer: false,
        isNarrowMobile: false,
        isShortLandscape: false,
        isNarrowViewport: false,
        isTouchDevice: true,
        hasTouched: false,
      })
    ).toBe(false);
  });

  it('auto-enables on coarse-pointer tablets and landscape phones wider than 900px', () => {
    expect(
      shouldAutoEnableTouchControls({
        isCoarsePointer: true,
        isNarrowMobile: false,
        isShortLandscape: false,
        isNarrowViewport: false,
        isTouchDevice: true,
        hasTouched: false,
      })
    ).toBe(true);
  });

  it('auto-enables on narrow mobile viewports (<=768px) even without touch flags', () => {
    expect(
      shouldAutoEnableTouchControls({
        isCoarsePointer: false,
        isNarrowMobile: true,
        isShortLandscape: false,
        isNarrowViewport: true,
        isTouchDevice: false,
        hasTouched: false,
      })
    ).toBe(true);
  });

  it('auto-enables on short landscape mobile screens (<=500px height)', () => {
    expect(
      shouldAutoEnableTouchControls({
        isCoarsePointer: false,
        isNarrowMobile: false,
        isShortLandscape: true,
        isNarrowViewport: false,
        isTouchDevice: false,
        hasTouched: false,
      })
    ).toBe(true);
  });

  it('auto-enables after the first touch input on hybrid devices', () => {
    expect(
      shouldAutoEnableTouchControls({
        isCoarsePointer: false,
        isNarrowMobile: false,
        isShortLandscape: false,
        isNarrowViewport: false,
        isTouchDevice: true,
        hasTouched: true,
      })
    ).toBe(true);
  });
});
