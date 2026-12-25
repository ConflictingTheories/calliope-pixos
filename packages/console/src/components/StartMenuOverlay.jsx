import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@pixospritz/ui';
import { HUD_THEME_PRESETS, resolveHudTheme, themeToCssVars } from '@pixospritz/ui/runtime';

/**
 * @param {Record<string, any>} manifest - Manifest.
 * @returns {string}
 */
export function resolveThemePreset(manifest) {
  const preset = resolveHudTheme(manifest?.theme).preset;
  return HUD_THEME_PRESETS[preset] ? preset : 'cobalt-filigree';
}

/**
 * @param {{ manifest: Record<string, any>, unlockedCount?: number, disabled?: boolean, onStart: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function StartMenuOverlay({
  manifest,
  unlockedCount = 0,
  disabled = false,
  onStart,
  onOpenControls,
  onOpenSaves,
  onOpenTrophies,
  onRunAction,
}) {
  const startMenu = manifest?.menus?.start;
  const items = useMemo(() => {
    const raw =
      Array.isArray(startMenu?.items) && startMenu.items.length > 0
        ? startMenu.items
        : ['Start Game', 'Controls'];
    return raw.map(item =>
      typeof item === 'string'
        ? { label: item }
        : { ...item, label: item?.label || item?.title || String(item?.id || 'Option') }
    );
  }, [startMenu]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showBriefing, setShowBriefing] = useState(false);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (disabled || showBriefing) return;
    itemRefs.current[selectedIndex]?.focus?.({ preventScroll: true });
  }, [disabled, showBriefing, selectedIndex]);

  const preset = resolveThemePreset(manifest);
  const themeVars = useMemo(() => themeToCssVars(manifest?.theme), [manifest?.theme]);
  const trophies = Array.isArray(manifest?.trophies) ? manifest.trophies : [];
  const zones = Array.isArray(manifest?.maps) ? manifest.maps : [];
  const title = startMenu?.title || manifest?.title || 'PixoSpritz';

  const activateItem = idx => {
    const item = items[idx] || {};
    const label = item.label || '';
    if (item.action || item.script || item.cutscene || item.map || item.target) {
      if (item.action === 'new_game' || item.action === 'start') {
        onStart?.();
        return;
      }
      if (item.action === 'open_controls' || item.action === 'controls') {
        onOpenControls?.();
        return;
      }
      if (
        item.action === 'open_saves' ||
        item.action === 'load_game' ||
        item.action === 'save_game'
      ) {
        onOpenSaves?.();
        return;
      }
      if (item.action === 'open_trophies' || item.action === 'trophies') {
        onOpenTrophies?.();
        return;
      }
      if (item.action === 'briefing') {
        setShowBriefing(v => !v);
        return;
      }
      if (onRunAction) {
        onRunAction(item);
        return;
      }
    }
    if (idx === 0) {
      onStart?.();
      return;
    }
    if (/control/i.test(label)) {
      onOpenControls?.();
      return;
    }
    if (/save|load|continue/i.test(label)) {
      onOpenSaves?.();
      return;
    }
    if (/troph|achieve/i.test(label)) {
      onOpenTrophies?.();
      return;
    }
    setShowBriefing(v => !v);
  };

  const activateItemRef = useRef(activateItem);
  activateItemRef.current = activateItem;
  const selectedIndexRef = useRef(selectedIndex);
  selectedIndexRef.current = selectedIndex;
  const showBriefingRef = useRef(showBriefing);
  showBriefingRef.current = showBriefing;

  useEffect(() => {
    if (disabled) return undefined;
    const onKeyDown = e => {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex(i => (i + 1) % items.length);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex(i => (i - 1 + items.length) % items.length);
      } else if (e.key === 'Home') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex(items.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (showBriefingRef.current) setShowBriefing(false);
        else activateItemRef.current(selectedIndex);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showBriefing) setShowBriefing(false);
        else onStart?.();
      } else if (
        [
          'a',
          'A',
          'd',
          'D',
          'ArrowLeft',
          'ArrowRight',
          'e',
          'E',
          'q',
          'Q',
          'r',
          'R',
          'j',
          'J',
          'k',
          'K',
          'm',
          'M',
          'Tab',
        ].includes(e.key)
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [disabled, items, selectedIndex, showBriefing, onStart]);

  // Gamepad polling for Title Screen / Start Menu (D-Pad / Left Stick + A / B / Start)
  useEffect(() => {
    if (
      disabled ||
      typeof navigator === 'undefined' ||
      typeof navigator.getGamepads !== 'function' ||
      typeof requestAnimationFrame !== 'function'
    ) {
      return undefined;
    }
    const AXIS_THRESHOLD = 0.55;
    const REPEAT_MS = 200;
    let rafId = null;
    let lastMoveMs = 0;
    const prevBtns = new Map();
    let initialized = false;

    const tick = now => {
      const pads = navigator.getGamepads?.() || [];
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        const isPressed = idx =>
          Boolean(pad.buttons?.[idx]?.pressed) ||
          (typeof pad.buttons?.[idx]?.value === 'number' && pad.buttons[idx].value > 0.5);
        const edge = idx => {
          const key = `${i}:${idx}`;
          const cur = isPressed(idx);
          const was = prevBtns.has(key) ? prevBtns.get(key) : !initialized ? cur : false;
          prevBtns.set(key, cur);
          return initialized && cur && !was;
        };

        const axisY = pad.axes?.[1] ?? 0;
        const moveUp = isPressed(12) || axisY < -AXIS_THRESHOLD;
        const moveDown = isPressed(13) || axisY > AXIS_THRESHOLD;
        const confirmEdge = edge(0) || edge(9);
        const cancelEdge = edge(1);

        if (
          initialized &&
          !showBriefingRef.current &&
          (moveUp || moveDown) &&
          now - lastMoveMs >= REPEAT_MS
        ) {
          lastMoveMs = now;
          const len = Math.max(1, items.length);
          setSelectedIndex(cur => (moveDown ? (cur + 1) % len : (cur - 1 + len) % len));
        }
        if (confirmEdge) {
          if (showBriefingRef.current) setShowBriefing(false);
          else activateItemRef.current(selectedIndexRef.current);
        } else if (cancelEdge) {
          if (showBriefingRef.current) setShowBriefing(false);
          else onStart?.();
        }
      }
      initialized = true;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [disabled, items.length, onStart]);

  return (
    <div
      className={`start-menu-overlay start-menu-theme--${preset}`}
      style={themeVars}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} Title Screen`}
    >
      <div className="start-menu-card">
        <div className="start-menu-eyebrow">
          <span>{manifest?.genre || 'PixoSpritz Cartridge'}</span>
          {manifest?.version && <span>v{manifest.version}</span>}
        </div>

        <h1 className="start-menu-title">{title}</h1>

        {manifest?.description && <p className="start-menu-synopsis">{manifest.description}</p>}

        {showBriefing ? (
          <div className="start-menu-briefing" data-testid="start-menu-briefing">
            <div className="start-menu-briefing-header">
              <strong>World Briefing</strong>
              <button
                type="button"
                className="start-menu-briefing-back"
                onClick={e => {
                  e.stopPropagation();
                  setShowBriefing(false);
                }}
              >
                Back
              </button>
            </div>
            <p>{manifest?.description || 'Explore the world and uncover its secrets.'}</p>
            {zones.length > 0 && (
              <div className="start-menu-meta-row">
                <span>Zones: {zones.length}</span>
                {Array.isArray(manifest?.modes) && manifest.modes.length > 0 && (
                  <span>Modes: {manifest.modes.join(' · ')}</span>
                )}
              </div>
            )}
            {manifest?.controls && typeof manifest.controls === 'object' && (
              <div className="start-menu-meta-row">
                {Object.entries(manifest.controls)
                  .slice(0, 4)
                  .map(([k, v]) => {
                    const label =
                      v && typeof v === 'object' && !Array.isArray(v)
                        ? Object.entries(v)
                            .slice(0, 3)
                            .map(([ak, av]) => `${ak}: ${Array.isArray(av) ? av.join('/') : av}`)
                            .join(' · ')
                        : Array.isArray(v)
                          ? v.join(' / ')
                          : String(v);
                    return (
                      <span key={k}>
                        <strong>{k}:</strong> {label}
                      </span>
                    );
                  })}
              </div>
            )}
            {trophies.length > 0 && (
              <ul className="start-menu-briefing-trophies">
                {trophies.map(t => (
                  <li key={t.id}>
                    <strong>{t.title}</strong> — {t.description}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <nav className="start-menu-list" aria-label="Start Menu Options">
            {items.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={`${item.label}-${idx}`}
                  ref={el => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`start-menu-item${active ? ' is-selected' : ''}`}
                  aria-current={active ? 'true' : undefined}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onFocus={() => setSelectedIndex(idx)}
                  onClick={() => activateItem(idx)}
                >
                  <span className="start-menu-cursor" aria-hidden="true">
                    {active ? '▶' : ''}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        <div className="start-menu-footer">
          {trophies.length > 0 ? (
            <Button
              variant="ghost"
              size="small"
              className="start-menu-trophy-pill"
              onClick={onOpenTrophies}
            >
              🏆 {unlockedCount} / {trophies.length} Trophies
            </Button>
          ) : (
            <span />
          )}
          <span className="start-menu-hint">↑↓ / D-Pad Navigate · Enter / A Select</span>
        </div>
      </div>
    </div>
  );
}
