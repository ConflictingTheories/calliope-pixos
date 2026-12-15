// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  resolveViewportDimensions,
  parseAspectRatio,
  DEFAULT_VIEWPORT,
  PORTRAIT_VIEWPORT,
} from '../src/viewport.js';
import { validateManifest, ISSUE_CODES } from '../src/validator.js';

describe('viewport resolution (specs/viewport.js)', () => {
  it('resolves default landscape manifest to 1280x720', () => {
    expect(resolveViewportDimensions({})).toEqual(DEFAULT_VIEWPORT);
    expect(resolveViewportDimensions(null)).toEqual(DEFAULT_VIEWPORT);
  });

  it('resolves explicit aspect ratios accurately from height', () => {
    expect(resolveViewportDimensions({ settings: { aspectRatio: '4:3' } })).toEqual({
      width: 960,
      height: 720,
    });
    expect(resolveViewportDimensions({ settings: { aspectRatio: '16:9' } })).toEqual({
      width: 1280,
      height: 720,
    });
  });

  it('resolves portrait orientation to 720x1280 when no explicit aspectRatio is set', () => {
    expect(resolveViewportDimensions({ settings: { orientation: 'portrait' } })).toEqual(
      PORTRAIT_VIEWPORT
    );
  });

  it('prefers explicit settings.resolution and display dimensions over aspectRatio', () => {
    expect(
      resolveViewportDimensions({
        settings: { resolution: [800, 600], aspectRatio: '16:9' },
      })
    ).toEqual({ width: 800, height: 600 });
    expect(
      resolveViewportDimensions({
        display: { width: 640, height: 480 },
      })
    ).toEqual({ width: 640, height: 480 });
  });

  it('parses colon, slash, and numeric aspect ratios', () => {
    expect(parseAspectRatio('16:9')).toBeCloseTo(16 / 9);
    expect(parseAspectRatio('4/3')).toBeCloseTo(4 / 3);
    expect(parseAspectRatio(1.5)).toBe(1.5);
    expect(parseAspectRatio('invalid')).toBeNull();
  });

  it('does not allow extends on manifest to bypass required fields', () => {
    const r = validateManifest({ extends: ['other'] });
    expect(r.valid).toBe(false);
    expect(r.issues.some(i => i.code === ISSUE_CODES.MISSING_REQUIRED)).toBe(true);
  });
});
