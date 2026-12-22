import PanelOrnaments from '../PanelOrnaments.jsx';

/**
 * Pluggable Tactical RPG HUD Module.
 * Renders genre-specific tactical widgets (countdown timer, turn-order ribbon,
 * unit HP/SP/Stamina stat cards, and the tactical action menu) inside RuntimeHudShell.
 */
export default function TacticalBattleHud({
  resolvedLayout,
  resolvedTheme,
  activeHudState,
  activeMessage,
  activeChoice,
  battleResults,
  menuIndex,
  setMenuIndex,
  selectMenuItem,
  renderCursor,
}) {
  const unitList = Object.values(activeHudState.units || {});
  const menuItems = Array.isArray(activeHudState.actionMenu?.items)
    ? activeHudState.actionMenu.items
    : [];
  const turnOrder = Array.isArray(activeHudState.turnOrder) ? activeHudState.turnOrder : [];
  const timerState = activeHudState.timer;
  const timerMins = timerState
    ? String(Math.floor(timerState.seconds / 60)).padStart(2, '0')
    : '00';
  const timerSecs = timerState
    ? String(Math.floor(timerState.seconds % 60)).padStart(2, '0')
    : '00';

  return (
    <>
      {resolvedLayout.timer.enabled !== false && timerState && (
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

      {resolvedLayout.turnOrder.enabled !== false &&
        resolvedLayout.turnOrder.visible !== false &&
        turnOrder.length > 0 && (
          <div className="pixos-hud-turn-ribbon" role="status" aria-label="Order queue">
            <span className="pixos-hud-turn-label">
              {resolvedLayout.turnOrder.label || 'ORDER'}
            </span>
            {turnOrder.slice(0, 8).map((entry, idx) => {
              const label =
                typeof entry === 'string' ? entry : entry.name || entry.id || `U${idx + 1}`;
              const team =
                typeof entry === 'object' ? entry.team || entry.faction || 'ally' : 'ally';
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

      {resolvedLayout.unitCards.enabled !== false && unitList.length > 0 && (
        <div className="pixos-hud-units">
          {unitList.map(u => {
            const hpPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100)) : 0;
            const spPct = u.maxSp > 0 ? Math.max(0, Math.min(100, (u.sp / u.maxSp) * 100)) : 0;
            const stamPct =
              u.maxStamina > 0 ? Math.max(0, Math.min(100, (u.stamina / u.maxStamina) * 100)) : 0;
            const isEnemy = u.faction === 'enemy' || u.team === 'enemy' || Boolean(u.isEnemy);
            return (
              <div key={u.id} className={`pixos-hud-unit-card ${isEnemy ? 'enemy' : ''}`}>
                <div className="pixos-hud-unit-header">
                  <span>{u.id.replace(/_/g, ' ')}</span>
                  <span>
                    {u.hp}/{u.maxHp}
                  </span>
                </div>
                <div className="pixos-hud-bar-row">
                  <span>{resolvedLayout.unitCards.hpLabel || 'HP'}</span>
                  <div className="pixos-hud-bar-track">
                    <div
                      className={`pixos-hud-bar-fill hp ${isEnemy ? 'enemy' : ''}`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                </div>
                {resolvedLayout.unitCards.showSp !== false && u.maxSp > 0 && (
                  <div className="pixos-hud-bar-row">
                    <span>{resolvedLayout.unitCards.spLabel || 'SP'}</span>
                    <div className="pixos-hud-bar-track">
                      <div className="pixos-hud-bar-fill sp" style={{ width: `${spPct}%` }} />
                    </div>
                  </div>
                )}
                {resolvedLayout.unitCards.showStamina !== false && u.maxStamina > 0 && (
                  <div className="pixos-hud-bar-row">
                    <span>{resolvedLayout.unitCards.staminaLabel || 'ST'}</span>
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

      {resolvedLayout.actionMenu.enabled !== false &&
        menuItems.length > 0 &&
        !activeMessage &&
        !activeChoice &&
        !battleResults && (
          <div
            className="pixos-hud-action-menu pixos-themed-panel"
            role="menu"
            aria-label="Action Menu"
            onMouseDown={e => e.stopPropagation()}
            onMouseUp={e => e.stopPropagation()}
            onPointerDown={e => e.stopPropagation()}
            onPointerUp={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          >
            <PanelOrnaments ornament={resolvedTheme.cornerOrnament} />
            <div className="pixos-hud-action-title">
              {activeHudState.actionMenu?.unit
                ? String(activeHudState.actionMenu.unit).toUpperCase()
                : resolvedLayout.actionMenu.defaultTitle || 'MENU'}
            </div>
            <div className="pixos-hud-action-list">
              {menuItems.map((item, idx) => (
                <button
                  key={`${item}-${idx}`}
                  type="button"
                  role="menuitem"
                  className={`pixos-hud-action-btn ${idx === menuIndex ? 'active' : ''}`}
                  onMouseEnter={() => setMenuIndex(idx)}
                  onClick={e => {
                    e.stopPropagation();
                    selectMenuItem(item);
                  }}
                >
                  <span>{item}</span>
                  {idx === menuIndex && (
                    <span className="pixos-hud-action-cursor">{renderCursor()}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
    </>
  );
}
