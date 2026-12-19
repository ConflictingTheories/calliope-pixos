import PropTypes from 'prop-types';
import PanelOrnaments from './PanelOrnaments.jsx';

/**
 * Renders script-driven declarative HUD widgets: meters, counters, panels, menus, and toasts.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function HudDeclarativeLayer({
  declarativeUi,
  cornerOrnament,
  declMenuIndex,
  setDeclMenuIndex,
  getEngine,
  renderCursor,
}) {
  return (
    <>
      {declarativeUi.meters?.length > 0 && (
        <div className="pixos-ui-meters">
          {declarativeUi.meters.map(m => {
            const pct = m.max > 0 ? Math.max(0, Math.min(100, (m.value / m.max) * 100)) : 0;
            return (
              <div key={m.id} className={`pixos-ui-meter pixos-themed-panel anchor-${m.anchor}`}>
                <div className="pixos-ui-meter-header">
                  <span>
                    {m.icon ? `${m.icon} ` : ''}
                    {m.label}
                  </span>
                  {m.showValue && (
                    <span>
                      {m.value}/{m.max}
                    </span>
                  )}
                </div>
                <div className="pixos-hud-bar-track">
                  <div
                    className="pixos-hud-bar-fill"
                    style={{ width: `${pct}%`, background: m.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {declarativeUi.counters?.length > 0 && (
        <div className="pixos-ui-counters">
          {declarativeUi.counters.map(c => (
            <div key={c.id} className={`pixos-ui-counter pixos-themed-panel anchor-${c.anchor}`}>
              {c.icon && <span className="pixos-ui-counter-icon">{c.icon}</span>}
              <span className="pixos-ui-counter-label">{c.label}</span>
              <span
                className="pixos-ui-counter-val"
                style={c.color ? { color: c.color } : undefined}
              >
                {c.prefix}
                {c.value}
                {c.suffix}
              </span>
            </div>
          ))}
        </div>
      )}

      {declarativeUi.panels?.length > 0 && (
        <div className="pixos-ui-panels">
          {declarativeUi.panels.map(p => (
            <div
              key={p.id}
              className={`pixos-ui-panel pixos-themed-panel anchor-${p.anchor}`}
              style={p.width ? { width: p.width } : undefined}
            >
              <PanelOrnaments ornament={cornerOrnament} />
              {p.title && <div className="pixos-ui-panel-title">{p.title}</div>}
              {p.body && <div className="pixos-ui-panel-body">{p.body}</div>}
              {p.lines?.length > 0 && (
                <ul className="pixos-ui-panel-lines">
                  {p.lines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {declarativeUi.menus?.map((menu, mIdx) => {
        const isTopMenu = mIdx === declarativeUi.menus.length - 1;
        return (
          <div
            key={menu.id}
            className={`pixos-ui-menu pixos-ui-menu--${menu.layout} pixos-themed-panel`}
            role="menu"
            aria-label={menu.title || menu.id}
            onMouseDown={e => e.stopPropagation()}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          >
            <PanelOrnaments ornament={cornerOrnament} />
            {menu.title && <div className="pixos-ui-menu-title">{menu.title}</div>}
            <div
              className="pixos-ui-menu-items"
              style={
                menu.layout === 'grid'
                  ? { gridTemplateColumns: `repeat(${menu.columns || 2}, minmax(0, 1fr))` }
                  : undefined
              }
            >
              {menu.items.map((item, idx) => {
                const isActive = isTopMenu && idx === declMenuIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    className={`pixos-hud-action-btn ${isActive ? 'active' : ''}`}
                    onMouseEnter={() => isTopMenu && setDeclMenuIndex(idx)}
                    onClick={() => {
                      getEngine()?.uiManager?.selectMenuItem(menu.id, idx);
                    }}
                  >
                    <span>
                      {item.icon ? `${item.icon} ` : ''}
                      {item.label}
                    </span>
                    {isActive && <span className="pixos-hud-action-cursor">{renderCursor()}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {declarativeUi.toasts?.length > 0 && (
        <div className="pixos-ui-toasts" role="status">
          {declarativeUi.toasts.map(t => (
            <div
              key={t.id}
              className={`pixos-ui-toast pixos-ui-toast--${t.kind} pixos-themed-panel`}
            >
              {t.title && <div className="pixos-ui-toast-title">{t.title}</div>}
              <div className="pixos-ui-toast-msg">
                {t.icon ? `${t.icon} ` : ''}
                {t.message}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

HudDeclarativeLayer.propTypes = {
  declarativeUi: PropTypes.object.isRequired,
  cornerOrnament: PropTypes.string,
  declMenuIndex: PropTypes.number.isRequired,
  setDeclMenuIndex: PropTypes.func.isRequired,
  getEngine: PropTypes.func.isRequired,
  renderCursor: PropTypes.func.isRequired,
};
