import { useEffect, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import './TacticalHudOverlay.css';

/**
 * Shared HD-2D Tactical / Explore HUD Overlay.
 * Renders Battle Command Menus, Unit HP/SP bars, Context Interaction Prompts,
 * Dialogue/Choice boxes (when renderDialogue=true), and a subtle controls legend.
 */
export default function TacticalHudOverlay({ renderDialogue = false, controlsHint }) {
  const [hudState, setHudState] = useState({
    actionMenu: null,
    interactionPrompt: null,
    units: {},
  });
  const [menuIndex, setMenuIndex] = useState(0);
  const [message, setMessage] = useState(null);
  const [choice, setChoice] = useState(null);
  const [choiceIndex, setChoiceIndex] = useState(0);

  useEffect(() => {
    const onHud = e => {
      const { type, payload } = e.detail || {};
      if (!type) return;
      if (type === 'actionMenu') {
        setHudState(prev => ({
          ...prev,
          actionMenu: payload?.visible ? payload.options || {} : null,
        }));
        setMenuIndex(0);
      } else if (type === 'interactionPrompt') {
        setHudState(prev => ({
          ...prev,
          interactionPrompt: payload?.visible ? payload.text : null,
        }));
      } else if (type === 'unitHealth') {
        setHudState(prev => {
          const prevUnit = prev.units[payload.unitId] || { id: payload.unitId };
          return {
            ...prev,
            units: {
              ...prev.units,
              [payload.unitId]: {
                ...prevUnit,
                hp: payload.hp,
                maxHp: payload.maxHp,
              },
            },
          };
        });
      } else if (type === 'unitSp') {
        setHudState(prev => {
          const prevUnit = prev.units[payload.unitId] || { id: payload.unitId };
          return {
            ...prev,
            units: {
              ...prev.units,
              [payload.unitId]: {
                ...prevUnit,
                sp: payload.sp,
                maxSp: payload.maxSp,
              },
            },
          };
        });
      }
    };

    window.addEventListener('pixos:tactical-hud', onHud);
    return () => window.removeEventListener('pixos:tactical-hud', onHud);
  }, []);

  // Poll world state for dialogue/choices when enabled (e.g. inside Editor SceneTest)
  useEffect(() => {
    if (!renderDialogue) return undefined;
    const id = setInterval(() => {
      try {
        const world = typeof window !== 'undefined' ? window.__pixosWorld : null;
        if (!world) return;
        world._dialogUIActive = true;
        if (world._pendingMessage) {
          setMessage(prev => (prev === world._pendingMessage ? prev : world._pendingMessage));
        } else {
          setMessage(prev => (prev ? null : prev));
        }
        if (world._pendingChoice) {
          setChoice(prev => {
            if (prev === world._pendingChoice) return prev;
            setChoiceIndex(0);
            return world._pendingChoice;
          });
        } else {
          setChoice(prev => (prev ? null : prev));
        }
      } catch {
        // Ignore polling errors while world initializes
      }
    }, 80);
    return () => clearInterval(id);
  }, [renderDialogue]);

  const selectMenuItem = useCallback(
    item => {
      const world = typeof window !== 'undefined' ? window.__pixosWorld : null;
      if (world) {
        world._selectedMenuAction = item;
      }
      if (typeof window !== 'undefined') {
        window.__pixosSelectedMenuAction = item;
      }
      window.dispatchEvent(
        new CustomEvent('pixos:action-menu-select', {
          detail: { item, unit: hudState.actionMenu?.unit || null },
        })
      );
      setHudState(prev => ({ ...prev, actionMenu: null }));
    },
    [hudState.actionMenu]
  );

  const dismissMessage = useCallback(() => {
    try {
      const world = typeof window !== 'undefined' ? window.__pixosWorld : null;
      if (world?._pendingMessage?.resolve) {
        world._pendingMessage.resolve();
        world._pendingMessage = null;
      }
    } catch {
      // ignore
    }
    setMessage(null);
  }, []);

  const selectChoice = useCallback(idx => {
    try {
      const world = typeof window !== 'undefined' ? window.__pixosWorld : null;
      if (world?._pendingChoice?.resolve) {
        world._pendingChoice.resolve(idx);
        world._pendingChoice = null;
      }
    } catch {
      // ignore
    }
    setChoice(null);
  }, []);

  // Keyboard support for Action Menu and (when renderDialogue) Dialogue/Choices
  useEffect(() => {
    const items = Array.isArray(hudState.actionMenu?.items) ? hudState.actionMenu.items : [];
    const onKeyDown = e => {
      if (renderDialogue && choice) {
        const opts = choice.options || [];
        if (e.key === 'ArrowUp' || e.key === 'w') {
          e.preventDefault();
          e.stopPropagation();
          setChoiceIndex(i => Math.max(0, i - 1));
        } else if (e.key === 'ArrowDown' || e.key === 's') {
          e.preventDefault();
          e.stopPropagation();
          setChoiceIndex(i => Math.min(opts.length - 1, i + 1));
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          selectChoice(choiceIndex);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          selectChoice(0);
        }
        return;
      }
      if (renderDialogue && message) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape' || e.key === 'e') {
          e.preventDefault();
          e.stopPropagation();
          dismissMessage();
        }
        return;
      }
      if (items.length > 0) {
        if (e.key === 'ArrowUp' || e.key === 'w') {
          e.preventDefault();
          e.stopPropagation();
          setMenuIndex(i => (i - 1 + items.length) % items.length);
        } else if (e.key === 'ArrowDown' || e.key === 's') {
          e.preventDefault();
          e.stopPropagation();
          setMenuIndex(i => (i + 1) % items.length);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          selectMenuItem(items[menuIndex]);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setHudState(prev => ({ ...prev, actionMenu: null }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    hudState.actionMenu,
    menuIndex,
    selectMenuItem,
    renderDialogue,
    message,
    choice,
    choiceIndex,
    dismissMessage,
    selectChoice,
  ]);

  const unitList = Object.values(hudState.units);
  const menuItems = Array.isArray(hudState.actionMenu?.items) ? hudState.actionMenu.items : [];

  return (
    <div className="pixos-hud-overlay" aria-live="polite">
      {unitList.length > 0 && (
        <div className="pixos-hud-units">
          {unitList.map(u => {
            const hpPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100)) : 0;
            const spPct = u.maxSp > 0 ? Math.max(0, Math.min(100, (u.sp / u.maxSp) * 100)) : 0;
            const isEnemy =
              u.faction === 'enemy' ||
              u.team === 'enemy' ||
              Boolean(u.isEnemy) ||
              /enemy|sentinel|boss|foe/i.test(u.id);
            return (
              <div key={u.id} className={`pixos-hud-unit-card ${isEnemy ? 'enemy' : ''}`}>
                <div className="pixos-hud-unit-header">
                  <span>{u.id.replace(/_/g, ' ')}</span>
                  <span>
                    {u.hp}/{u.maxHp}
                  </span>
                </div>
                <div className="pixos-hud-bar-row">
                  <span>HP</span>
                  <div className="pixos-hud-bar-track">
                    <div
                      className={`pixos-hud-bar-fill hp ${isEnemy ? 'enemy' : ''}`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                </div>
                {u.maxSp > 0 && (
                  <div className="pixos-hud-bar-row">
                    <span>SP</span>
                    <div className="pixos-hud-bar-track">
                      <div className="pixos-hud-bar-fill sp" style={{ width: `${spPct}%` }} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {menuItems.length > 0 && (
        <div className="pixos-hud-action-menu" role="menu" aria-label="Battle Command Menu">
          <div className="pixos-hud-action-title">
            {hudState.actionMenu?.unit
              ? `${String(hudState.actionMenu.unit).toUpperCase()} · COMMAND`
              : 'COMMAND'}
          </div>
          <div className="pixos-hud-action-list">
            {menuItems.map((item, idx) => (
              <button
                key={`${item}-${idx}`}
                type="button"
                role="menuitem"
                className={`pixos-hud-action-btn ${idx === menuIndex ? 'active' : ''}`}
                onMouseEnter={() => setMenuIndex(idx)}
                onClick={() => selectMenuItem(item)}
              >
                <span>{item}</span>
                {idx === menuIndex && <span className="pixos-hud-action-cursor">◀</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {hudState.interactionPrompt && !message && !choice && (
        <div className="pixos-hud-prompt">{hudState.interactionPrompt}</div>
      )}

      {renderDialogue && message && (
        <div
          className="pixos-hud-dialogue"
          role="dialog"
          aria-modal="true"
          onClick={dismissMessage}
        >
          {message.speaker && <div className="pixos-hud-dialogue-speaker">{message.speaker}</div>}
          <div className="pixos-hud-dialogue-text">{message.text}</div>
          <div className="pixos-hud-dialogue-footer">Press Enter / Space or click to continue</div>
        </div>
      )}

      {renderDialogue && choice && (
        <div className="pixos-hud-dialogue" role="dialog" aria-modal="true">
          <div className="pixos-hud-dialogue-speaker">Choose an Action</div>
          <div className="pixos-hud-dialogue-text">{choice.prompt}</div>
          <div className="pixos-hud-dialogue-choices">
            {(choice.options || []).map((opt, idx) => (
              <button
                key={`${opt}-${idx}`}
                type="button"
                className={`pixos-hud-dialogue-choice ${idx === choiceIndex ? 'selected' : ''}`}
                onMouseEnter={() => setChoiceIndex(idx)}
                onClick={() => selectChoice(idx)}
              >
                {idx === choiceIndex ? '▸ ' : ''}
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {controlsHint && !message && !choice && (
        <div className="pixos-hud-controls-hint">{controlsHint}</div>
      )}
    </div>
  );
}

TacticalHudOverlay.propTypes = {
  renderDialogue: PropTypes.bool,
  controlsHint: PropTypes.string,
};
