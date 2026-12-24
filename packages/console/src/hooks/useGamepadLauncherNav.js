/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useRef } from 'react';

const AXIS_THRESHOLD = 0.55;
const REPEAT_DELAY_MS = 220;

/**
 * Polls standard W3C Gamepad API inputs while the Console Launcher is active
 * (and no modal dialog is open) so desktop, living-room, and handheld players
 * can browse cartridges, cycle genres, and launch games without a mouse.
 *
 * - D-Pad / Left Stick Left & Right: step focus across launcher cards / Play buttons
 * - L1 / R1 (buttons 4 / 5): cycle genre filter tabs
 * - A / Cross (button 0): activate focused launcher control
 * - B / Circle (button 1): dismiss notice or return to previous view
 *
 * @param {{
 *   enabled?: boolean,
 *   genres?: string[],
 *   selectedGenre?: string,
 *   onSelectGenre?: (genre: string) => void,
 *   onBack?: () => void,
 * }} opts
 */
export function useGamepadLauncherNav({
  enabled = true,
  genres = [],
  selectedGenre = 'All',
  onSelectGenre = null,
  onBack = null,
} = {}) {
  const stateRef = useRef({ genres, selectedGenre, onSelectGenre, onBack });
  stateRef.current = { genres, selectedGenre, onSelectGenre, onBack };

  useEffect(() => {
    if (
      !enabled ||
      typeof navigator === 'undefined' ||
      typeof navigator.getGamepads !== 'function'
    ) {
      return undefined;
    }
    if (typeof requestAnimationFrame !== 'function') return undefined;

    let rafId = null;
    let lastNavMs = 0;
    const prevButtons = new Map();

    const stepCardFocus = delta => {
      const buttons = Array.from(
        document.querySelectorAll('.ps2-cartridge__body, .hub-cartridge button.launcher-button')
      ).filter(el => !el.disabled && el.offsetParent !== null);
      if (buttons.length === 0) return;
      const curIdx = buttons.indexOf(document.activeElement);
      const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + buttons.length) % buttons.length;
      buttons[nextIdx]?.focus?.();
    };

    const cycleGenre = delta => {
      const { genres: gList, selectedGenre: sel, onSelectGenre: setGenre } = stateRef.current;
      if (!Array.isArray(gList) || gList.length <= 1 || typeof setGenre !== 'function') return;
      const idx = Math.max(0, gList.indexOf(sel));
      setGenre(gList[(idx + delta + gList.length) % gList.length]);
    };

    const tick = now => {
      const pads = navigator.getGamepads?.() || [];
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        const pressed = idx => Boolean(pad.buttons?.[idx]?.pressed);
        const edge = idx => {
          const key = `${i}:${idx}`;
          const cur = pressed(idx);
          const was = prevButtons.get(key) || false;
          prevButtons.set(key, cur);
          return cur && !was;
        };

        const axisX = pad.axes?.[0] ?? 0;
        const axisY = pad.axes?.[1] ?? 0;
        const navLeft = pressed(14) || axisX < -AXIS_THRESHOLD;
        const navRight = pressed(15) || axisX > AXIS_THRESHOLD;
        const navUp = pressed(12) || axisY < -AXIS_THRESHOLD;
        const navDown = pressed(13) || axisY > AXIS_THRESHOLD;

        if ((navLeft || navRight || navUp || navDown) && now - lastNavMs >= REPEAT_DELAY_MS) {
          lastNavMs = now;
          stepCardFocus(navRight || navDown ? 1 : -1);
        }

        if (edge(4)) cycleGenre(-1);
        if (edge(5)) cycleGenre(1);
        if (edge(0)) {
          const active = document.activeElement;
          if (active && active !== document.body && typeof active.click === 'function') {
            active.click();
          } else {
            stepCardFocus(1);
          }
        }
        if (edge(1)) {
          stateRef.current.onBack?.();
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [enabled]);
}
