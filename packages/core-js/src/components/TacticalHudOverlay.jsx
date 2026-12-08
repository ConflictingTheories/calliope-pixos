import { useEffect, useState, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import {
  DEFAULT_HUD_THEME,
  HUD_THEME_PRESETS,
  HUD_THEME_OPTIONS,
  DEFAULT_HUD_LAYOUT,
  HUD_LAYOUT_OPTIONS,
  resolveHudTheme,
  resolveHudLayout,
  themeToCssVars,
  themeToDataAttrs,
  hudLayoutToCssVars,
  hudLayoutToDataAttrs,
  stripThemePresetMeta,
} from './hudThemes.js';
import PanelOrnaments from './PanelOrnaments.jsx';
import './TacticalHudOverlay.css';

export {
  DEFAULT_HUD_THEME,
  HUD_THEME_PRESETS,
  HUD_THEME_OPTIONS,
  DEFAULT_HUD_LAYOUT,
  HUD_LAYOUT_OPTIONS,
  resolveHudTheme,
  resolveHudLayout,
  themeToCssVars,
  themeToDataAttrs,
  hudLayoutToCssVars,
  hudLayoutToDataAttrs,
  stripThemePresetMeta,
};

const DEFAULT_HUD_STATE = {
  actionMenu: null,
  interactionPrompt: null,
  timer: null,
  units: {},
  turnOrder: [],
  battleResults: null,
};

/**
 * Shared HD-2D Tactical / Explore HUD Overlay.
 * Renders Battle Command Menus, Unit HP/SP/Stamina bars, Turn Order ribbon,
 * Context Interaction Prompts, Dialogue/Choice boxes (when renderDialogue=true),
 * Battle Results overlay, and a subtle controls legend.
 */
export default function TacticalHudOverlay({
  renderDialogue = false,
  controlsHint,
  theme = null,
  hudLayout = null,
  previewState = null,
  onPreviewAction = null,
}) {
  const isPreview = Boolean(previewState);
  const [hudState, setHudState] = useState(DEFAULT_HUD_STATE);
  const [runtimeTheme, setRuntimeTheme] = useState(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [message, setMessage] = useState(null);
  const [portraitSrc, setPortraitSrc] = useState(null);
  const [choice, setChoice] = useState(null);
  const [choiceIndex, setChoiceIndex] = useState(0);
  const portraitCacheRef = useRef({});

  const activeMessage = isPreview ? previewState.message || null : message;
  const activeChoice = isPreview ? previewState.choice || null : choice;
  const activeHudState = isPreview ? { ...DEFAULT_HUD_STATE, ...previewState } : hudState;
  const resolvedControlsHint = isPreview
    ? (previewState.controlsHint ?? controlsHint)
    : controlsHint;

  useEffect(() => {
    let cancelled = false;
    const raw = activeMessage?.portrait;
    if (!raw || typeof raw !== 'string') {
      setPortraitSrc(null);
      return;
    }
    if (raw.startsWith('blob:') || raw.startsWith('data:') || raw.startsWith('http')) {
      setPortraitSrc(raw);
      return;
    }
    if (portraitCacheRef.current[raw]) {
      setPortraitSrc(portraitCacheRef.current[raw]);
      return;
    }
    const zip = typeof window !== 'undefined' ? window.__pixosWorld?.spritz?.zip : null;
    if (zip && typeof zip.file === 'function') {
      const clean = raw.replace(/^\/+/, '');
      const entry =
        zip.file(clean) ||
        zip.file(`textures/${clean}`) ||
        zip.file(`assets/${clean}`) ||
        zip.file(clean.replace(/^textures\//, ''));
      if (entry && typeof entry.async === 'function') {
        entry
          .async('blob')
          .then(blob => {
            if (cancelled || !blob) return;
            const url = URL.createObjectURL(blob);
            portraitCacheRef.current[raw] = url;
            setPortraitSrc(url);
          })
          .catch(() => {
            if (!cancelled) setPortraitSrc(raw);
          });
        return () => {
          cancelled = true;
        };
      }
    }
    setPortraitSrc(raw);
    return () => {
      cancelled = true;
    };
  }, [activeMessage?.portrait]);

  useEffect(() => {
    if (isPreview) return undefined;
    const onHud = e => {
      const { type, payload } = e.detail || {};
      if (!type) return;
      if (type === 'reset') {
        setHudState(DEFAULT_HUD_STATE);
        setRuntimeTheme(null);
      } else if (type === 'actionMenu') {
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
      } else if (type === 'turnOrder') {
        const rawList = Array.isArray(payload) ? payload : payload?.units || payload;
        const list = Array.isArray(rawList) ? rawList : Object.values(rawList || {});
        setHudState(prev => ({
          ...prev,
          turnOrder: payload?.visible === false ? [] : list,
        }));
      } else if (type === 'battleResults') {
        const res = payload?.results || payload || null;
        setHudState(prev => ({
          ...prev,
          battleResults: payload?.visible === false ? null : res,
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
      } else if (type === 'unitStamina') {
        setHudState(prev => {
          const prevUnit = prev.units[payload.unitId] || { id: payload.unitId };
          return {
            ...prev,
            units: {
              ...prev.units,
              [payload.unitId]: {
                ...prevUnit,
                stamina: payload.stamina ?? payload.val ?? payload.current,
                maxStamina: payload.maxStamina ?? payload.maxVal ?? payload.max,
              },
            },
          };
        });
      } else if (type === 'timer') {
        setHudState(prev => ({
          ...prev,
          timer: payload?.visible
            ? { label: payload.label || 'TIME', seconds: Number(payload.seconds) || 0 }
            : null,
        }));
      } else if (type === 'theme') {
        setRuntimeTheme(payload?.theme || null);
      } else if (type === 'themeReset') {
        setRuntimeTheme(null);
      }
    };

    const onReset = () => {
      setHudState(DEFAULT_HUD_STATE);
      setRuntimeTheme(null);
    };
    window.addEventListener('pixos:tactical-hud', onHud);
    window.addEventListener('pixos:hud-reset', onReset);
    return () => {
      window.removeEventListener('pixos:tactical-hud', onHud);
      window.removeEventListener('pixos:hud-reset', onReset);
    };
  }, [isPreview]);

  useEffect(() => {
    setRuntimeTheme(null);
  }, [theme]);

  // Poll world state for dialogue/choices when enabled (e.g. inside Editor SceneTest)
  useEffect(() => {
    if (!renderDialogue || isPreview) return undefined;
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
  }, [renderDialogue, isPreview]);

  const selectMenuItem = useCallback(
    item => {
      if (isPreview) {
        onPreviewAction?.('menu', item);
        return;
      }
      const world = typeof window !== 'undefined' ? window.__pixosWorld : null;
      if (world) {
        world._selectedMenuAction = item;
      }
      if (typeof window !== 'undefined') {
        window.__pixosSelectedMenuAction = item;
      }
      window.dispatchEvent(
        new CustomEvent('pixos:action-menu-select', {
          detail: { item, unit: activeHudState.actionMenu?.unit || null },
        })
      );
      setHudState(prev => ({ ...prev, actionMenu: null }));
    },
    [isPreview, onPreviewAction, activeHudState.actionMenu]
  );

  const dismissMessage = useCallback(() => {
    if (isPreview) {
      onPreviewAction?.('dismissMessage');
      return;
    }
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
  }, [isPreview, onPreviewAction]);

  const selectChoice = useCallback(
    idx => {
      if (isPreview) {
        setChoiceIndex(idx);
        onPreviewAction?.('choice', idx);
        return;
      }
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
    },
    [isPreview, onPreviewAction]
  );

  // Keyboard support for Action Menu and (when renderDialogue) Dialogue/Choices
  useEffect(() => {
    if (isPreview) return undefined;
    const items = Array.isArray(activeHudState.actionMenu?.items)
      ? activeHudState.actionMenu.items
      : [];
    const onKeyDown = e => {
      if (renderDialogue && activeChoice) {
        const opts = activeChoice.options || [];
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
      if (renderDialogue && activeMessage) {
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
          selectMenuItem('__cancel__');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    isPreview,
    activeHudState.actionMenu,
    menuIndex,
    selectMenuItem,
    renderDialogue,
    activeMessage,
    activeChoice,
    choiceIndex,
    dismissMessage,
    selectChoice,
  ]);

  const unitList = Object.values(activeHudState.units || {});
  const menuItems = Array.isArray(activeHudState.actionMenu?.items)
    ? activeHudState.actionMenu.items
    : [];
  const turnOrder = Array.isArray(activeHudState.turnOrder) ? activeHudState.turnOrder : [];
  const battleResults = activeHudState.battleResults;
  const timerState = activeHudState.timer;
  const timerMins = timerState
    ? String(Math.floor(timerState.seconds / 60)).padStart(2, '0')
    : '00';
  const timerSecs = timerState
    ? String(Math.floor(timerState.seconds % 60)).padStart(2, '0')
    : '00';

  const dismissBattleResults = useCallback(() => {
    if (isPreview) {
      onPreviewAction?.('dismissResults');
      return;
    }
    const cb = battleResults?.onDismiss;
    setHudState(prev => ({ ...prev, battleResults: null }));
    if (typeof cb === 'function') cb();
  }, [isPreview, onPreviewAction, battleResults]);

  const effectiveTheme = runtimeTheme || theme || null;
  const resolvedTheme = resolveHudTheme(effectiveTheme);
  const resolvedLayout = resolveHudLayout(hudLayout);
  const combinedStyle = {
    ...(effectiveTheme ? themeToCssVars(effectiveTheme) : {}),
    ...hudLayoutToCssVars(resolvedLayout),
  };
  const combinedAttrs = {
    ...themeToDataAttrs(effectiveTheme),
    ...hudLayoutToDataAttrs(resolvedLayout),
  };
  const cursorGlyph = resolvedTheme.cursorSymbol || '▶';

  return (
    <div className="pixos-hud-overlay" aria-live="polite" style={combinedStyle} {...combinedAttrs}>
      {timerState && (
        <div
          className={`pixos-hud-timer ${timerState.seconds <= 60 ? 'is-urgent' : ''}`}
          role="timer"
          aria-label={timerState.label}
        >
          <span className="pixos-hud-timer-label">{timerState.label}</span>
          <span className="pixos-hud-timer-value">
            {timerMins}:{timerSecs}
          </span>
        </div>
      )}
      {resolvedLayout.turnOrder.visible !== false && turnOrder.length > 0 && (
        <div className="pixos-hud-turn-ribbon" role="status" aria-label="Turn order">
          <span className="pixos-hud-turn-label">TURN</span>
          {turnOrder.slice(0, 8).map((entry, idx) => {
            const label =
              typeof entry === 'string' ? entry : entry.name || entry.id || `U${idx + 1}`;
            const team = typeof entry === 'object' ? entry.team || entry.faction || 'ally' : 'ally';
            const isActive =
              typeof entry === 'object' ? Boolean(entry.active) || idx === 0 : idx === 0;
            return (
              <span
                key={`${label}-${idx}`}
                className={`pixos-hud-turn-pill pixos-hud-turn-pill--${team} ${isActive ? 'is-active' : ''}`}
              >
                {label}
              </span>
            );
          })}
        </div>
      )}

      {unitList.length > 0 && (
        <div className="pixos-hud-units">
          {unitList.map(u => {
            const hpPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100)) : 0;
            const spPct = u.maxSp > 0 ? Math.max(0, Math.min(100, (u.sp / u.maxSp) * 100)) : 0;
            const stamPct =
              u.maxStamina > 0 ? Math.max(0, Math.min(100, (u.stamina / u.maxStamina) * 100)) : 0;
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
                {resolvedLayout.unitCards.showSp !== false && u.maxSp > 0 && (
                  <div className="pixos-hud-bar-row">
                    <span>SP</span>
                    <div className="pixos-hud-bar-track">
                      <div className="pixos-hud-bar-fill sp" style={{ width: `${spPct}%` }} />
                    </div>
                  </div>
                )}
                {resolvedLayout.unitCards.showStamina !== false && u.maxStamina > 0 && (
                  <div className="pixos-hud-bar-row">
                    <span>ST</span>
                    <div className="pixos-hud-bar-track">
                      <div
                        className="pixos-hud-bar-fill stamina"
                        style={{ width: `${stamPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {menuItems.length > 0 && (
        <div
          className="pixos-hud-action-menu pixos-themed-panel"
          role="menu"
          aria-label="Battle Command Menu"
        >
          <PanelOrnaments ornament={resolvedTheme.cornerOrnament} />
          <div className="pixos-hud-action-title">
            {activeHudState.actionMenu?.unit
              ? `${String(activeHudState.actionMenu.unit).toUpperCase()} · COMMAND`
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
                {idx === menuIndex && (
                  <span className="pixos-hud-action-cursor">{cursorGlyph}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeHudState.interactionPrompt && !activeMessage && !activeChoice && !battleResults && (
        <div className="pixos-hud-prompt">{activeHudState.interactionPrompt}</div>
      )}

      {renderDialogue && activeMessage && (
        <div
          className="pixos-hud-dialogue pixos-themed-panel"
          role="dialog"
          aria-modal="true"
          onClick={dismissMessage}
        >
          <PanelOrnaments ornament={resolvedTheme.cornerOrnament} />
          <div className="pixos-hud-dialogue-inner">
            {resolvedLayout.dialogue.showPortrait !== false && portraitSrc && (
              <div className="pixos-hud-dialogue-portrait-frame">
                <img
                  src={portraitSrc}
                  alt={activeMessage.speaker || 'Portrait'}
                  className="pixos-hud-dialogue-portrait"
                />
              </div>
            )}
            <div className="pixos-hud-dialogue-copy">
              {activeMessage.speaker && (
                <div className="pixos-hud-dialogue-speaker">{activeMessage.speaker}</div>
              )}
              <div className="pixos-hud-dialogue-text">{activeMessage.text}</div>
              {resolvedLayout.dialogue.showContinueHint !== false && (
                <div className="pixos-hud-dialogue-footer">
                  Press Enter / Space or click to continue
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {renderDialogue && activeChoice && (
        <div className="pixos-hud-dialogue pixos-themed-panel" role="dialog" aria-modal="true">
          <PanelOrnaments ornament={resolvedTheme.cornerOrnament} />
          <div className="pixos-hud-dialogue-speaker">Choose an Action</div>
          <div className="pixos-hud-dialogue-text">{activeChoice.prompt}</div>
          <div className="pixos-hud-dialogue-choices">
            {(activeChoice.options || []).map((opt, idx) => (
              <button
                key={`${opt}-${idx}`}
                type="button"
                className={`pixos-hud-dialogue-choice ${idx === choiceIndex ? 'selected' : ''}`}
                onMouseEnter={() => setChoiceIndex(idx)}
                onClick={() => selectChoice(idx)}
              >
                {idx === choiceIndex ? `${cursorGlyph} ` : ''}
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {battleResults && (
        <div className="pixos-hud-battle-results" role="dialog" aria-label="Battle results">
          <div
            className={`pixos-hud-battle-card pixos-themed-panel ${
              battleResults.victory === false ? 'is-defeat' : 'is-victory'
            }`}
          >
            <PanelOrnaments ornament={resolvedTheme.cornerOrnament} />
            <div className="pixos-hud-battle-badge">
              {battleResults.victory === false ? 'DEFEAT' : 'VICTORY'}
            </div>
            <h3 className="pixos-hud-battle-title">
              {battleResults.title ||
                (battleResults.victory === false ? 'Fallen in Battle' : 'Encounter Cleared')}
            </h3>
            {battleResults.summary && (
              <p className="pixos-hud-battle-summary">{battleResults.summary}</p>
            )}
            {Array.isArray(battleResults.rewards) && battleResults.rewards.length > 0 && (
              <ul className="pixos-hud-battle-rewards">
                {battleResults.rewards.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
            <button type="button" className="pixos-hud-battle-btn" onClick={dismissBattleResults}>
              Continue
            </button>
          </div>
        </div>
      )}

      {resolvedLayout.controlsHint.visible !== false &&
        resolvedControlsHint &&
        !activeMessage &&
        !activeChoice && <div className="pixos-hud-controls-hint">{resolvedControlsHint}</div>}
    </div>
  );
}

TacticalHudOverlay.propTypes = {
  renderDialogue: PropTypes.bool,
  controlsHint: PropTypes.string,
  theme: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
  hudLayout: PropTypes.object,
  previewState: PropTypes.object,
  onPreviewAction: PropTypes.func,
};
