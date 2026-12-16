/**
 * ---------------------------------------------------------------
 *                     PixoSpritz – Editor – Tabs
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Shared, accessible tab strip used by every tool that needs to
 * break a dense property surface into manageable sections instead of
 * one long scrolling column.
 *
 *  - Keyboard: Arrow Left/Right/Home/End move between tabs (roving tabindex).
 *  - A11y: role=tablist / role=tab / aria-selected / aria-controls, plus a
 *    matching `role=toolbar` variant for small segmented controls.
 *  - Two looks:
 *      • appearance="underline" (default) — section tabs inside a panel.
 *      • appearance="segmented"           — compact segmented control.
 *
 * Styling lives in `Tabs.css` and resolves only from design tokens.
 */
import { useRef } from 'react';
import PropTypes from 'prop-types';
import './Tabs.css';

/**
 * Normalizes tab.
 * @param {string} tab - Tab.
 * @param {number} index - Index.
 * @returns {{ key: any, label: any, index: any }|{ key: string, label: any }}
 */
function normaliseTab(tab, index) {
  if (typeof tab === 'string') return { key: tab, label: tab, index };
  return { key: tab.key ?? tab.id ?? String(index), label: tab.label ?? tab.key, ...tab };
}

/**
 * Renders the Tabs component.
 * @param {{ tabs?: Array<any>, activeKey: any, onChange: Function, appearance?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function Tabs({
  tabs = [],
  activeKey,
  onChange,
  appearance = 'underline',
  ariaLabel = 'Sections',
  className = '',
  children,
  ...props
}) {
  const items = tabs.map(normaliseTab);
  const listRef = useRef(null);

  const focusTab = key => {
    const node = listRef.current?.querySelector(`[data-tab-key="${CSS.escape(String(key))}"]`);
    node?.focus();
  };

  const handleKeyDown = (event, index) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key) || items.length === 0) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else next = (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    const target = items[next];
    if (!target) return;
    onChange?.(target.key);
    requestAnimationFrame(() => focusTab(target.key));
  };

  const classes = ['ps-tabs', `ps-tabs--${appearance}`, className].filter(Boolean).join(' ');

  return (
    <div className="ps-tabs__wrap">
      <div className={classes} role="tablist" aria-label={ariaLabel} ref={listRef} {...props}>
        {items.map((tab, index) => {
          const active = tab.key === activeKey;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              data-tab-key={tab.key}
              className={`ps-tabs__tab${active ? ' is-active' : ''}${tab.badge ? ' has-badge' : ''}`}
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              disabled={tab.disabled}
              title={tab.title || tab.label}
              onClick={() => onChange?.(tab.key)}
              onKeyDown={event => handleKeyDown(event, index)}
            >
              {tab.icon && (
                <span className="ps-tabs__icon" aria-hidden="true">
                  {tab.icon}
                </span>
              )}
              <span className="ps-tabs__label">{tab.label}</span>
              {tab.badge != null && <span className="ps-tabs__badge">{tab.badge}</span>}
            </button>
          );
        })}
      </div>
      {children && <div className="ps-tabs__extra">{children}</div>}
    </div>
  );
}

Tabs.propTypes = {
  tabs: PropTypes.arrayOf(PropTypes.object),
  activeKey: PropTypes.any,
  onChange: PropTypes.func,
  appearance: PropTypes.string,
  ariaLabel: PropTypes.string,
  className: PropTypes.string,
  children: PropTypes.node,
};

export default Tabs;
