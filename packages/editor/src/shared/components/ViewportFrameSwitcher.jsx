/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useRef, useState } from 'react';
import './ViewportFrameSwitcher.css';

export const VIEWPORT_FRAME_PRESETS = Object.freeze([
  {
    id: 'free',
    label: 'Free',
    shortLabel: 'Free',
    aspect: null,
    width: null,
    height: null,
    safeInset: 0.04,
    badge: null,
    title: 'Free / full viewport',
  },
  {
    id: '16:9',
    label: '16:9 Desktop',
    shortLabel: '16:9',
    aspect: 16 / 9,
    width: 1280,
    height: 720,
    safeInset: 0.04,
    badge: '16:9 · 1280×720',
    title: '16:9 Desktop HD (1280×720)',
  },
  {
    id: '4:3',
    label: '4:3 Handheld 480p',
    shortLabel: '4:3 480p',
    aspect: 4 / 3,
    width: 640,
    height: 480,
    safeInset: 0.05,
    badge: '4:3 · 640×480 RG353V',
    title: '4:3 Handheld 480p (RG353V 640×480)',
  },
  {
    id: '9:16',
    label: '9:16 Vertical Clip',
    shortLabel: '9:16',
    aspect: 9 / 16,
    width: 720,
    height: 1280,
    safeInset: 0.07,
    badge: '9:16 · 720×1280',
    title: '9:16 Vertical Social Clip (720×1280)',
  },
  {
    id: '21:9',
    label: '21:9 Ultrawide',
    shortLabel: '21:9',
    aspect: 21 / 9,
    width: 2560,
    height: 1080,
    safeInset: 0.05,
    badge: '21:9 · 2560×1080',
    title: '21:9 Ultrawide Cinema (2560×1080)',
  },
]);

export function getViewportFramePreset(presetId) {
  return VIEWPORT_FRAME_PRESETS.find(p => p.id === presetId) || VIEWPORT_FRAME_PRESETS[0];
}

/**
 * Computes a centered letterboxed rectangle inside a container matching `aspect`.
 * @param {number} containerWidth
 * @param {number} containerHeight
 * @param {number|null} aspect
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function computeLetterboxFrame(containerWidth, containerHeight, aspect) {
  const cw = Math.max(0, Number(containerWidth) || 0);
  const ch = Math.max(0, Number(containerHeight) || 0);
  if (!aspect || !Number.isFinite(aspect) || aspect <= 0 || cw === 0 || ch === 0) {
    return { x: 0, y: 0, width: cw, height: ch };
  }
  const containerAspect = cw / ch;
  if (containerAspect > aspect) {
    const width = ch * aspect;
    return { x: (cw - width) / 2, y: 0, width, height: ch };
  }
  const height = cw / aspect;
  return { x: 0, y: (ch - height) / 2, width: cw, height };
}

/**
 * 1-click segmented Viewport Frame Switcher + Safe-Area Guides toggle.
 */
export function ViewportFrameSwitcher({
  value = 'free',
  onChange,
  showSafeGuides = false,
  onToggleSafeGuides = null,
  includeFree = true,
  compact = false,
  className = '',
}) {
  const presets = includeFree
    ? VIEWPORT_FRAME_PRESETS
    : VIEWPORT_FRAME_PRESETS.filter(p => p.id !== 'free');

  return (
    <div
      className={`ps-vframe-switcher${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label="Viewport frame aspect ratio"
    >
      {presets.map(preset => {
        const active = value === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            className={`ps-vframe-switcher__btn${active ? ' is-active' : ''}`}
            aria-pressed={active}
            title={preset.title}
            onClick={() => onChange?.(preset.id)}
          >
            {compact ? preset.shortLabel : preset.label}
          </button>
        );
      })}
      {onToggleSafeGuides && (
        <button
          type="button"
          className={`ps-vframe-switcher__btn ps-vframe-switcher__safe${showSafeGuides ? ' is-active' : ''}`}
          aria-pressed={Boolean(showSafeGuides)}
          title="Toggle Action-Safe & Title-Safe area guides"
          onClick={() => onToggleSafeGuides(!showSafeGuides)}
        >
          Safe
        </button>
      )}
    </div>
  );
}

/**
 * Non-interactive ResizeObserver-backed framing mask and safe-area guide overlay.
 */
export function ViewportFrameOverlay({ presetId = 'free', showSafeGuides = false }) {
  const hostRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const preset = getViewportFramePreset(presetId);
  const active = Boolean(preset.aspect) || Boolean(showSafeGuides);

  useEffect(() => {
    if (!active) return undefined;
    const el = hostRef.current;
    if (!el) return undefined;
    const measure = () => {
      setSize({ width: el.clientWidth, height: el.clientHeight });
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [active]);

  if (!active) return null;

  const frame = computeLetterboxFrame(size.width, size.height, preset.aspect);
  const actionInset = preset.safeInset ?? 0.04;
  const titleInset = actionInset * 2;
  const hasMatte = Boolean(preset.aspect) && size.width > 0 && size.height > 0;

  return (
    <div
      ref={hostRef}
      className="ps-vframe-overlay"
      aria-hidden="true"
      data-viewport-frame={preset.id}
    >
      {hasMatte && (
        <>
          {frame.y > 0.5 && (
            <>
              <div
                className="ps-vframe-overlay__matte"
                style={{ top: 0, left: 0, right: 0, height: frame.y }}
              />
              <div
                className="ps-vframe-overlay__matte"
                style={{ bottom: 0, left: 0, right: 0, height: frame.y }}
              />
            </>
          )}
          {frame.x > 0.5 && (
            <>
              <div
                className="ps-vframe-overlay__matte"
                style={{ top: 0, bottom: 0, left: 0, width: frame.x }}
              />
              <div
                className="ps-vframe-overlay__matte"
                style={{ top: 0, bottom: 0, right: 0, width: frame.x }}
              />
            </>
          )}
        </>
      )}

      {size.width > 0 && size.height > 0 && (
        <div
          className={`ps-vframe-overlay__frame${preset.aspect ? ' is-constrained' : ''}`}
          style={{
            left: frame.x,
            top: frame.y,
            width: frame.width,
            height: frame.height,
          }}
        >
          {preset.badge && <span className="ps-vframe-overlay__badge">{preset.badge}</span>}
          {showSafeGuides && (
            <>
              <div
                className="ps-vframe-overlay__guide ps-vframe-overlay__guide--action"
                style={{ inset: `${actionInset * 100}%` }}
              />
              <div
                className="ps-vframe-overlay__guide ps-vframe-overlay__guide--title"
                style={{ inset: `${titleInset * 100}%` }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default ViewportFrameSwitcher;
