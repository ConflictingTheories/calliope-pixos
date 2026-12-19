import PropTypes from 'prop-types';

const DPAD_BUTTONS = [
  { action: 'move_up', label: '▲', aria: 'Move up', slot: 'up' },
  { action: 'move_left', label: '◀', aria: 'Move left', slot: 'left' },
  { action: 'move_right', label: '▶', aria: 'Move right', slot: 'right' },
  { action: 'move_down', label: '▼', aria: 'Move down', slot: 'down' },
];

const ACTION_BUTTONS = [
  { action: 'interact', label: 'A', aria: 'Interact or confirm', kind: 'primary' },
  { action: 'clear_speech', label: 'B', aria: 'Back or cancel', kind: 'secondary' },
  { action: 'menu', label: 'X', aria: 'Menu', kind: 'aux' },
  { action: 'run', label: 'Y', aria: 'Run', kind: 'aux' },
];

/**
 * Virtual D-pad and A/B/X/Y touch gamepad overlay for mobile & handheld play.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function HudTouchControls({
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
  return (
    <div className="pixos-hud-touch-controls" role="group" aria-label="Virtual gamepad controls">
      <div className="pixos-touch-dpad" role="group" aria-label="Directional keypad">
        {DPAD_BUTTONS.map(btn => {
          const setPressed = pressed => {
            setActiveVirtualKeys(prev =>
              prev[btn.action] === pressed ? prev : { ...prev, [btn.action]: pressed }
            );
            getEngine()?.inputManager?.setVirtualAction?.(btn.action, pressed);
            if (pressed && renderDialogue && activeChoice) {
              const opts = activeChoice.options || [];
              if (btn.action === 'move_up') setChoiceIndex(i => Math.max(0, i - 1));
              if (btn.action === 'move_down') setChoiceIndex(i => Math.min(opts.length - 1, i + 1));
            } else if (pressed && menuItems.length > 0) {
              if (btn.action === 'move_up')
                setMenuIndex(i => (i - 1 + menuItems.length) % menuItems.length);
              if (btn.action === 'move_down') setMenuIndex(i => (i + 1) % menuItems.length);
            }
          };
          return (
            <button
              key={btn.action}
              type="button"
              aria-label={btn.aria}
              aria-pressed={Boolean(activeVirtualKeys[btn.action])}
              className={`pixos-touch-btn pixos-touch-dpad-btn is-${btn.slot}${activeVirtualKeys[btn.action] ? ' is-pressed' : ''}`}
              onPointerDown={e => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setPressed(true);
              }}
              onPointerUp={e => {
                e.preventDefault();
                setPressed(false);
              }}
              onPointerCancel={() => setPressed(false)}
              onLostPointerCapture={() => setPressed(false)}
            >
              {btn.label}
            </button>
          );
        })}
        <div className="pixos-touch-dpad-center" aria-hidden="true" />
      </div>

      <div className="pixos-touch-actions" role="group" aria-label="Action buttons">
        {ACTION_BUTTONS.map(btn => {
          const setPressed = pressed => {
            setActiveVirtualKeys(prev =>
              prev[btn.action] === pressed ? prev : { ...prev, [btn.action]: pressed }
            );
            getEngine()?.inputManager?.setVirtualAction?.(btn.action, pressed);
            if (pressed && btn.action === 'interact') {
              if (renderDialogue && activeChoice) selectChoice(choiceIndex);
              else if (renderDialogue && activeMessage) dismissMessage();
              else if (menuItems.length > 0) selectMenuItem(menuItems[menuIndex]);
            } else if (pressed && btn.action === 'clear_speech') {
              if (renderDialogue && activeChoice) selectChoice(0);
              else if (renderDialogue && activeMessage) dismissMessage();
              else if (menuItems.length > 0) selectMenuItem('__cancel__');
            }
          };
          return (
            <button
              key={btn.action}
              type="button"
              aria-label={btn.aria}
              aria-pressed={Boolean(activeVirtualKeys[btn.action])}
              className={`pixos-touch-btn pixos-touch-action-btn is-${btn.kind}${activeVirtualKeys[btn.action] ? ' is-pressed' : ''}`}
              onPointerDown={e => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setPressed(true);
              }}
              onPointerUp={e => {
                e.preventDefault();
                setPressed(false);
              }}
              onPointerCancel={() => setPressed(false)}
              onLostPointerCapture={() => setPressed(false)}
            >
              {btn.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

HudTouchControls.propTypes = {
  activeVirtualKeys: PropTypes.object.isRequired,
  setActiveVirtualKeys: PropTypes.func.isRequired,
  getEngine: PropTypes.func.isRequired,
  renderDialogue: PropTypes.bool,
  activeChoice: PropTypes.object,
  activeMessage: PropTypes.object,
  choiceIndex: PropTypes.number.isRequired,
  setChoiceIndex: PropTypes.func.isRequired,
  menuItems: PropTypes.array.isRequired,
  menuIndex: PropTypes.number.isRequired,
  setMenuIndex: PropTypes.func.isRequired,
  selectChoice: PropTypes.func.isRequired,
  dismissMessage: PropTypes.func.isRequired,
  selectMenuItem: PropTypes.func.isRequired,
};
