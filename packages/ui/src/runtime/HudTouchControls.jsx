import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveTouchKeymap } from './touchKeymap.js';

const DPAD_4_BUTTONS = [
  { actions: ['move_up'], label: '▲', aria: 'Move up', slot: 'up' },
  { actions: ['move_left'], label: '◀', aria: 'Move left', slot: 'left' },
  { actions: ['move_right'], label: '▶', aria: 'Move right', slot: 'right' },
  { actions: ['move_down'], label: '▼', aria: 'Move down', slot: 'down' },
];

const DPAD_8_DIAGONALS = [
  { actions: ['move_up', 'move_left'], label: '↖', aria: 'Move up-left', slot: 'up-left' },
  { actions: ['move_up', 'move_right'], label: '↗', aria: 'Move up-right', slot: 'up-right' },
  { actions: ['move_down', 'move_left'], label: '↙', aria: 'Move down-left', slot: 'down-left' },
  { actions: ['move_down', 'move_right'], label: '↘', aria: 'Move down-right', slot: 'down-right' },
];

const DEFAULT_TOUCH_BUTTONS = {
  a: { action: 'interact', label: 'A', aria: 'Interact or confirm', kind: 'primary' },
  b: { action: 'clear_speech', label: 'B', aria: 'Back or cancel', kind: 'secondary' },
  x: { action: 'attack', label: 'X', aria: 'Action or attack', kind: 'aux' },
  y: { action: 'run', label: 'Y', aria: 'Run', kind: 'aux' },
  l: { action: 'cam_left', label: 'L', aria: 'Left shoulder / camera left' },
  r: { action: 'cam_right', label: 'R', aria: 'Right shoulder / camera right' },
  select: { action: 'select_btn', label: 'SELECT', aria: 'Select' },
  start: { action: 'menu', label: 'START', aria: 'Menu' },
};

const STICK_SECTORS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];

function resolveStickDirection(nx, ny, deadzone = 0.22) {
  const mag = Math.hypot(nx, ny);
  if (mag < deadzone) {
    return { sector: null, up: false, down: false, left: false, right: false };
  }
  const angle = Math.atan2(ny, nx); // -PI..PI, 0 = right, PI/2 = down
  const octant = Math.round(angle / (Math.PI / 4));
  const sector = STICK_SECTORS[((octant % 8) + 8) % 8];
  return {
    sector,
    right: sector === 'e' || sector === 'ne' || sector === 'se',
    left: sector === 'w' || sector === 'nw' || sector === 'sw',
    up: sector === 'n' || sector === 'ne' || sector === 'nw',
    down: sector === 's' || sector === 'se' || sector === 'sw',
  };
}

function VirtualThumbstick({ ariaLabel, onVector, onRelease, deadzone = 0.22 }) {
  const baseRef = useRef(null);
  const nubRef = useRef(null);
  const rectRef = useRef(null);
  const pointerIdRef = useRef(null);
  const lastSectorRef = useRef(null);

  const updateFromEvent = e => {
    const el = baseRef.current;
    if (!el) return;
    // Cache rect on pointerdown to eliminate 60-120Hz layout reflow during drag
    const rect = rectRef.current || el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.max(18, rect.width * 0.37);
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const nx = dx / maxR;
    const ny = dy / maxR;
    const dir = resolveStickDirection(nx, ny, deadzone);
    if (lastSectorRef.current !== dir.sector) {
      lastSectorRef.current = dir.sector;
      if (dir.sector) el.setAttribute('data-sector', dir.sector);
      else el.removeAttribute('data-sector');
    }
    if (nubRef.current) {
      nubRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
    el.setAttribute('aria-valuenow', String(Math.round(nx * 10) / 10));
    onVector(nx, ny, dir);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    rectRef.current = null;
    lastSectorRef.current = null;
    if (baseRef.current) {
      baseRef.current.classList.remove('is-active');
      baseRef.current.removeAttribute('data-sector');
      baseRef.current.setAttribute('aria-valuenow', '0');
    }
    if (nubRef.current) {
      nubRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    onRelease();
  };

  return (
    <div
      ref={baseRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={0}
      className="pixos-touch-stick"
      onPointerDown={e => {
        e.preventDefault();
        pointerIdRef.current = e.pointerId;
        rectRef.current = baseRef.current?.getBoundingClientRect?.() || null;
        baseRef.current?.classList.add('is-active');
        e.currentTarget.setPointerCapture?.(e.pointerId);
        updateFromEvent(e);
      }}
      onPointerMove={e => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        updateFromEvent(e);
      }}
      onPointerUp={e => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        resetStick();
      }}
      onPointerCancel={resetStick}
      onLostPointerCapture={resetStick}
    >
      <div className="pixos-touch-stick-ring" aria-hidden="true">
        {STICK_SECTORS.map(sec => (
          <span key={sec} className={`pixos-touch-stick-tick is-${sec}`} />
        ))}
      </div>
      <div
        ref={nubRef}
        className="pixos-touch-stick-nub"
        style={{ transform: 'translate3d(0px, 0px, 0)' }}
        aria-hidden="true"
      />
    </div>
  );
}

/**
 * Configurable Virtual Touch Gamepad Overlay for mobile, handheld, and HUD Studio preview.
 * Supports 4-way D-Pad, 8-way D-Pad, Left Analog Stick, optional Right Analog Stick,
 * L/R shoulders, SELECT/START, customizable A/B/X/Y button mappings, and visual styles.
 *
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function HudTouchControls({
  touchConfig = null,
  manifest = null,
  onDirectionModeChange = null,
  activeVirtualKeys: externalActiveVirtualKeys = undefined,
  setActiveVirtualKeys: externalSetActiveVirtualKeys = undefined,
  getEngine,
  renderDialogue,
  activeChoice,
  activeMessage,
  choiceIndex,
  setChoiceIndex,
  menuItems,
  menuIndex,
  setMenuIndex,
  selectChoice,
  dismissMessage,
  selectMenuItem,
}) {
  // Localize activeVirtualKeys inside HudTouchControls so pressing a touch button
  // never re-renders the entire 1000-line TacticalHudOverlay tree.
  const [internalKeys, setInternalKeys] = useState({});
  const [hotkeyTrayOpen, setHotkeyTrayOpen] = useState(false);
  const activeVirtualKeys = externalActiveVirtualKeys ?? internalKeys;
  const setActiveVirtualKeys = externalSetActiveVirtualKeys ?? setInternalKeys;
  const activeActionsRef = useRef(new Set());
  const dpadPointerIdRef = useRef(null);
  const dpadActiveActionsRef = useRef([]);

  const cfg = touchConfig && typeof touchConfig === 'object' ? touchConfig : {};
  const directionMode =
    cfg.directionMode === 'dpad8' || cfg.directionMode === 'stick' ? cfg.directionMode : 'dpad4';
  const buttonLayout =
    cfg.buttonLayout === 'arc' || cfg.buttonLayout === 'grid' ? cfg.buttonLayout : 'diamond';
  const allowModeSwitch =
    cfg.allowModeSwitch !== false && typeof onDirectionModeChange === 'function';
  const showRightStick = Boolean(cfg.rightStick);
  const showShoulders = cfg.showShoulders !== false;
  const showSystem = cfg.showSystem !== false;
  const visualStyle = ['classic', 'themed', 'minimal', 'neon'].includes(cfg.style)
    ? cfg.style
    : 'classic';
  const opacity = Number.isFinite(Number(cfg.opacity))
    ? Math.max(0.25, Math.min(1, Number(cfg.opacity)))
    : 0.92;
  const scale = Number.isFinite(Number(cfg.scale))
    ? Math.max(0.7, Math.min(1.35, Number(cfg.scale)))
    : 1;

  const customBtns = cfg.buttons && typeof cfg.buttons === 'object' ? cfg.buttons : {};
  const resolveBtn = key => ({
    ...DEFAULT_TOUCH_BUTTONS[key],
    ...(customBtns[key] || {}),
  });

  const actionButtons = [
    { ...resolveBtn('a'), slot: 'a' },
    { ...resolveBtn('b'), slot: 'b' },
    { ...resolveBtn('x'), slot: 'x' },
    { ...resolveBtn('y'), slot: 'y' },
  ];
  const shoulderLeft = resolveBtn('l');
  const shoulderRight = resolveBtn('r');
  const systemButtons = ['select', 'start'].map(resolveBtn);
  const showHotkeys = cfg.showHotkeys !== false;
  const inputControlConfig = getEngine()?.inputManager?.getControlConfig?.() || null;
  const resolvedKeymap = useMemo(
    () =>
      resolveTouchKeymap({
        manifest: manifest || getEngine()?.spritz?.manifest || null,
        touchConfig: cfg,
        inputConfig: inputControlConfig,
        mainButtons: [...actionButtons, shoulderLeft, shoulderRight, ...systemButtons],
      }),
    [manifest, touchConfig, inputControlConfig?.keyboard]
  );
  const extraHotkeys = showHotkeys ? resolvedKeymap.hotkeys : [];
  const pinnedHotkeys = showHotkeys ? resolvedKeymap.pinnedHotkeys : [];

  const setVirtualActionsBatch = useCallback(
    map => {
      setActiveVirtualKeys(prev => {
        let changed = false;
        const next = { ...prev };
        for (const [k, v] of Object.entries(map)) {
          const pressed = Boolean(v);
          if (Boolean(next[k]) !== pressed) {
            next[k] = pressed;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      const im = getEngine()?.inputManager;
      for (const [k, v] of Object.entries(map)) {
        const pressed = Boolean(v);
        if (pressed) activeActionsRef.current.add(k);
        else activeActionsRef.current.delete(k);
        im?.setVirtualAction?.(k, pressed);
      }
    },
    [getEngine, setActiveVirtualKeys]
  );

  // Release all held virtual actions on unmount, window blur, or tab hidden (prevents stuck movement!)
  useEffect(() => {
    const releaseAll = () => {
      if (activeActionsRef.current.size === 0) return;
      const batch = {};
      for (const act of activeActionsRef.current) {
        batch[act] = false;
      }
      activeActionsRef.current.clear();
      dpadPointerIdRef.current = null;
      dpadActiveActionsRef.current = [];
      const im = getEngine()?.inputManager;
      for (const act of Object.keys(batch)) {
        im?.setVirtualAction?.(act, false);
      }
      setActiveVirtualKeys({});
    };
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) releaseAll();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', releaseAll);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('blur', releaseAll);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      releaseAll();
    };
  }, [getEngine, setActiveVirtualKeys]);

  const bindHold = (actionsOrAction, onPressExtra = null) => {
    const actions = Array.isArray(actionsOrAction) ? actionsOrAction : [actionsOrAction];
    const setPressed = pressed => {
      const batch = {};
      for (const act of actions) batch[act] = pressed;
      setVirtualActionsBatch(batch);
      if (pressed && onPressExtra) onPressExtra();
    };
    return {
      onPointerDown: e => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setPressed(true);
      },
      onPointerUp: e => {
        e.preventDefault();
        setPressed(false);
      },
      onPointerCancel: () => setPressed(false),
      onLostPointerCapture: () => setPressed(false),
    };
  };

  const applyDpadRollActions = nextActions => {
    const prev = dpadActiveActionsRef.current;
    const same = prev.length === nextActions.length && prev.every((a, i) => a === nextActions[i]);
    if (same) return;
    const batch = {};
    for (const a of prev) batch[a] = false;
    for (const a of nextActions) batch[a] = true;
    dpadActiveActionsRef.current = nextActions;
    setVirtualActionsBatch(batch);
  };

  const releaseDpadRoll = () => {
    if (dpadPointerIdRef.current === null && dpadActiveActionsRef.current.length === 0) return;
    dpadPointerIdRef.current = null;
    if (dpadActiveActionsRef.current.length > 0) {
      const batch = {};
      for (const a of dpadActiveActionsRef.current) batch[a] = false;
      dpadActiveActionsRef.current = [];
      setVirtualActionsBatch(batch);
    }
  };

  const dpadButtons =
    directionMode === 'dpad8' ? [...DPAD_4_BUTTONS, ...DPAD_8_DIAGONALS] : DPAD_4_BUTTONS;

  return (
    <div
      className="pixos-hud-touch-controls"
      role="group"
      aria-label="Virtual gamepad controls"
      data-touch-style={visualStyle}
      data-direction-mode={directionMode}
      data-button-layout={buttonLayout}
      style={{
        '--pixos-touch-opacity': opacity,
        '--pixos-touch-scale': scale,
      }}
    >
      <div className="pixos-touch-cluster pixos-touch-cluster--left">
        <div className="pixos-touch-left-top">
          {showShoulders && (
            <button
              type="button"
              aria-label={shoulderLeft.aria}
              aria-pressed={Boolean(activeVirtualKeys[shoulderLeft.action])}
              className={`pixos-touch-btn pixos-touch-shoulder-btn${
                activeVirtualKeys[shoulderLeft.action] ? ' is-pressed' : ''
              }`}
              {...bindHold(shoulderLeft.action)}
            >
              {shoulderLeft.label}
            </button>
          )}
          {allowModeSwitch && (
            <button
              type="button"
              className="pixos-touch-btn pixos-touch-mode-pill"
              aria-label="Switch directional control mode"
              onClick={() => {
                const order = ['stick', 'dpad8', 'dpad4'];
                const next = order[(order.indexOf(directionMode) + 1) % order.length];
                onDirectionModeChange(next);
              }}
            >
              {directionMode === 'stick' ? 'STICK' : directionMode === 'dpad8' ? '8-WAY' : '4-WAY'}
            </button>
          )}
        </div>

        {directionMode === 'stick' ? (
          <VirtualThumbstick
            ariaLabel="Left analog stick"
            deadzone={0.22}
            onVector={(nx, ny, dir) => {
              const resolved = dir || resolveStickDirection(nx, ny, 0.22);
              const im = getEngine()?.inputManager;
              im?.setVirtualAxis?.('move', nx, ny);
              getEngine()?.input?.setVirtualAxis?.('move', nx, ny);
              setVirtualActionsBatch({
                move_left: resolved.left,
                move_right: resolved.right,
                move_up: resolved.up,
                move_down: resolved.down,
              });
            }}
            onRelease={() => {
              const im = getEngine()?.inputManager;
              im?.setVirtualAxis?.('move', 0, 0);
              getEngine()?.input?.setVirtualAxis?.('move', 0, 0);
              setVirtualActionsBatch({
                move_left: false,
                move_right: false,
                move_up: false,
                move_down: false,
              });
            }}
          />
        ) : (
          <div
            className="pixos-touch-dpad"
            role="group"
            aria-label="Directional keypad"
            onPointerMove={e => {
              if (dpadPointerIdRef.current !== e.pointerId) return;
              if (
                typeof document === 'undefined' ||
                typeof document.elementFromPoint !== 'function'
              ) {
                return;
              }
              const hit = document
                .elementFromPoint(e.clientX, e.clientY)
                ?.closest?.('[data-dpad-actions]');
              const raw = hit?.getAttribute?.('data-dpad-actions');
              if (raw) {
                applyDpadRollActions(raw.split(',').filter(Boolean));
              }
            }}
            onPointerUp={e => {
              if (dpadPointerIdRef.current === e.pointerId) {
                releaseDpadRoll();
              }
            }}
            onPointerCancel={releaseDpadRoll}
          >
            {dpadButtons.map(btn => {
              const isPressed = btn.actions.every(a => Boolean(activeVirtualKeys[a]));
              return (
                <button
                  key={btn.slot}
                  type="button"
                  aria-label={btn.aria}
                  aria-pressed={isPressed}
                  data-dpad-actions={btn.actions.join(',')}
                  className={`pixos-touch-btn pixos-touch-dpad-btn is-${btn.slot}${
                    isPressed ? ' is-pressed' : ''
                  }`}
                  onPointerDown={e => {
                    e.preventDefault();
                    dpadPointerIdRef.current = e.pointerId;
                    dpadActiveActionsRef.current = btn.actions;
                    const batch = {};
                    for (const act of btn.actions) batch[act] = true;
                    setVirtualActionsBatch(batch);
                    if (renderDialogue && activeChoice) {
                      const opts = activeChoice.options || [];
                      if (btn.actions.includes('move_up')) setChoiceIndex(i => Math.max(0, i - 1));
                      if (btn.actions.includes('move_down'))
                        setChoiceIndex(i => Math.min(opts.length - 1, i + 1));
                    } else if (menuItems.length > 0) {
                      if (btn.actions.includes('move_up'))
                        setMenuIndex(i => (i - 1 + menuItems.length) % menuItems.length);
                      if (btn.actions.includes('move_down'))
                        setMenuIndex(i => (i + 1) % menuItems.length);
                    }
                  }}
                  onPointerUp={e => {
                    e.preventDefault();
                    dpadPointerIdRef.current = null;
                    const batch = {};
                    for (const act of btn.actions) batch[act] = false;
                    for (const act of dpadActiveActionsRef.current) batch[act] = false;
                    dpadActiveActionsRef.current = [];
                    setVirtualActionsBatch(batch);
                  }}
                  onPointerCancel={() => {
                    dpadPointerIdRef.current = null;
                    const batch = {};
                    for (const act of btn.actions) batch[act] = false;
                    for (const act of dpadActiveActionsRef.current) batch[act] = false;
                    dpadActiveActionsRef.current = [];
                    setVirtualActionsBatch(batch);
                  }}
                >
                  {btn.label}
                </button>
              );
            })}
            <div className="pixos-touch-dpad-center" aria-hidden="true" />
          </div>
        )}
      </div>

      {hotkeyTrayOpen && extraHotkeys.length > 0 && (
        <div
          className="pixos-touch-hotkey-tray"
          role="group"
          aria-label="Mobile hotkeys"
          onPointerDown={e => e.stopPropagation()}
        >
          <div className="pixos-touch-hotkey-tray-header">
            <span>Hotkeys &amp; Keymaps</span>
            <button
              type="button"
              className="pixos-touch-btn pixos-touch-hotkey-close"
              aria-label="Close hotkeys"
              onClick={() => setHotkeyTrayOpen(false)}
            >
              ×
            </button>
          </div>
          <div className="pixos-touch-hotkey-grid">
            {extraHotkeys.map(hk => {
              const isPressed = Boolean(activeVirtualKeys[hk.action]);
              return (
                <button
                  key={hk.id}
                  type="button"
                  aria-label={`${hk.label} (${hk.keyBadge})`}
                  aria-pressed={isPressed}
                  className={`pixos-touch-btn pixos-touch-hotkey-chip${isPressed ? ' is-pressed' : ''}`}
                  {...bindHold(hk.action)}
                >
                  <span className="pixos-touch-hotkey-badge">{hk.keyBadge}</span>
                  <span className="pixos-touch-hotkey-label">{hk.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(showSystem || extraHotkeys.length > 0) && (
        <div className="pixos-touch-center-dock">
          {pinnedHotkeys.length > 0 && (
            <div className="pixos-touch-pinned-hotkeys" role="group" aria-label="Pinned hotkeys">
              {pinnedHotkeys.map(hk => (
                <button
                  key={hk.id}
                  type="button"
                  aria-label={`${hk.label} (${hk.keyBadge})`}
                  aria-pressed={Boolean(activeVirtualKeys[hk.action])}
                  className={`pixos-touch-btn pixos-touch-hotkey-pill${
                    activeVirtualKeys[hk.action] ? ' is-pressed' : ''
                  }`}
                  {...bindHold(hk.action)}
                >
                  <span className="pixos-touch-hotkey-badge">{hk.keyBadge}</span>
                  <span>{hk.label}</span>
                </button>
              ))}
            </div>
          )}
          <div className="pixos-touch-system" role="group" aria-label="System buttons">
            {showSystem &&
              systemButtons.map(btn => (
                <button
                  key={btn.label}
                  type="button"
                  aria-label={btn.aria}
                  aria-pressed={Boolean(activeVirtualKeys[btn.action])}
                  className={`pixos-touch-btn pixos-touch-system-btn${
                    activeVirtualKeys[btn.action] ? ' is-pressed' : ''
                  }`}
                  {...bindHold(btn.action)}
                >
                  {btn.label}
                </button>
              ))}
            {extraHotkeys.length > 0 && (
              <button
                type="button"
                aria-label="Toggle extra mobile hotkeys"
                aria-expanded={hotkeyTrayOpen}
                className={`pixos-touch-btn pixos-touch-system-btn pixos-touch-keys-toggle${
                  hotkeyTrayOpen ? ' is-pressed' : ''
                }`}
                onClick={() => setHotkeyTrayOpen(open => !open)}
              >
                ⊞ KEYS ({extraHotkeys.length})
              </button>
            )}
          </div>
        </div>
      )}

      <div className="pixos-touch-cluster pixos-touch-cluster--right">
        {showShoulders && (
          <button
            type="button"
            aria-label={shoulderRight.aria}
            aria-pressed={Boolean(activeVirtualKeys[shoulderRight.action])}
            className={`pixos-touch-btn pixos-touch-shoulder-btn${
              activeVirtualKeys[shoulderRight.action] ? ' is-pressed' : ''
            }`}
            {...bindHold(shoulderRight.action)}
          >
            {shoulderRight.label}
          </button>
        )}

        <div className="pixos-touch-right-deck">
          {showRightStick && (
            <VirtualThumbstick
              ariaLabel="Right analog stick (camera)"
              onVector={(nx, ny) => {
                const t = 0.35;
                setVirtualActionsBatch({
                  cam_left: nx < -t,
                  cam_right: nx > t,
                  camera_zoom_in: ny < -t,
                  camera_zoom_out: ny > t,
                });
              }}
              onRelease={() =>
                setVirtualActionsBatch({
                  cam_left: false,
                  cam_right: false,
                  camera_zoom_in: false,
                  camera_zoom_out: false,
                })
              }
            />
          )}

          <div
            className={`pixos-touch-actions pixos-touch-actions--${buttonLayout}`}
            role="group"
            aria-label="Action buttons"
          >
            {actionButtons.map(btn => (
              <button
                key={btn.aria}
                type="button"
                aria-label={btn.aria}
                aria-pressed={Boolean(activeVirtualKeys[btn.action])}
                className={`pixos-touch-btn pixos-touch-action-btn is-${btn.kind} is-slot-${btn.slot}${
                  activeVirtualKeys[btn.action] ? ' is-pressed' : ''
                }`}
                {...bindHold(btn.action, () => {
                  if (btn.action === 'interact') {
                    if (renderDialogue && activeChoice) selectChoice(choiceIndex);
                    else if (renderDialogue && activeMessage) dismissMessage();
                    else if (menuItems.length > 0) selectMenuItem(menuItems[menuIndex]);
                  } else if (btn.action === 'clear_speech' || btn.action === 'cancel') {
                    if (renderDialogue && activeChoice) selectChoice(0);
                    else if (renderDialogue && activeMessage) dismissMessage();
                    else if (menuItems.length > 0) selectMenuItem('__cancel__');
                  }
                })}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
