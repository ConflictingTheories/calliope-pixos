import { useRef, useState } from 'react';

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

function VirtualThumbstick({ ariaLabel, onVector, onRelease }) {
  const baseRef = useRef(null);
  const pointerIdRef = useRef(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });

  const updateFromEvent = e => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.max(16, rect.width * 0.36);
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy, active: true });
    onVector(dx / maxR, dy / maxR);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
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
      aria-valuenow={Math.round(knob.x * 10) / 10}
      className={`pixos-touch-stick${knob.active ? ' is-active' : ''}`}
      onPointerDown={e => {
        e.preventDefault();
        pointerIdRef.current = e.pointerId;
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
      <div
        className="pixos-touch-stick-nub"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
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
  activeVirtualKeys,
  setActiveVirtualKeys,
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
  const cfg = touchConfig && typeof touchConfig === 'object' ? touchConfig : {};
  const directionMode =
    cfg.directionMode === 'dpad8' || cfg.directionMode === 'stick' ? cfg.directionMode : 'dpad4';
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

  const actionButtons = ['a', 'b', 'x', 'y'].map(resolveBtn);
  const shoulderLeft = resolveBtn('l');
  const shoulderRight = resolveBtn('r');
  const systemButtons = ['select', 'start'].map(resolveBtn);

  const setVirtualActionsBatch = map => {
    setActiveVirtualKeys(prev => {
      let changed = false;
      const next = { ...prev };
      for (const [k, v] of Object.entries(map)) {
        if (Boolean(next[k]) !== Boolean(v)) {
          next[k] = Boolean(v);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    const im = getEngine()?.inputManager;
    for (const [k, v] of Object.entries(map)) {
      im?.setVirtualAction?.(k, Boolean(v));
    }
  };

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

  const dpadButtons =
    directionMode === 'dpad8' ? [...DPAD_4_BUTTONS, ...DPAD_8_DIAGONALS] : DPAD_4_BUTTONS;

  return (
    <div
      className="pixos-hud-touch-controls"
      role="group"
      aria-label="Virtual gamepad controls"
      data-touch-style={visualStyle}
      data-direction-mode={directionMode}
      style={{
        '--pixos-touch-opacity': opacity,
        '--pixos-touch-scale': scale,
      }}
    >
      <div className="pixos-touch-cluster pixos-touch-cluster--left">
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

        {directionMode === 'stick' ? (
          <VirtualThumbstick
            ariaLabel="Left analog stick"
            onVector={(nx, ny) => {
              const t = 0.3;
              setVirtualActionsBatch({
                move_left: nx < -t,
                move_right: nx > t,
                move_up: ny < -t,
                move_down: ny > t,
              });
            }}
            onRelease={() =>
              setVirtualActionsBatch({
                move_left: false,
                move_right: false,
                move_up: false,
                move_down: false,
              })
            }
          />
        ) : (
          <div className="pixos-touch-dpad" role="group" aria-label="Directional keypad">
            {dpadButtons.map(btn => {
              const isPressed = btn.actions.every(a => Boolean(activeVirtualKeys[a]));
              return (
                <button
                  key={btn.slot}
                  type="button"
                  aria-label={btn.aria}
                  aria-pressed={isPressed}
                  className={`pixos-touch-btn pixos-touch-dpad-btn is-${btn.slot}${
                    isPressed ? ' is-pressed' : ''
                  }`}
                  {...bindHold(btn.actions, () => {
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
                  })}
                >
                  {btn.label}
                </button>
              );
            })}
            <div className="pixos-touch-dpad-center" aria-hidden="true" />
          </div>
        )}
      </div>

      {showSystem && (
        <div className="pixos-touch-system" role="group" aria-label="System buttons">
          {systemButtons.map(btn => (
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

          <div className="pixos-touch-actions" role="group" aria-label="Action buttons">
            {actionButtons.map(btn => (
              <button
                key={btn.aria}
                type="button"
                aria-label={btn.aria}
                aria-pressed={Boolean(activeVirtualKeys[btn.action])}
                className={`pixos-touch-btn pixos-touch-action-btn is-${btn.kind}${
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
