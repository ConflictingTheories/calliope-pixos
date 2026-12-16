/**
 * Nav Component
 */
import { createContext, useContext } from 'react';
import PropTypes from 'prop-types';
import './Nav.css';

const NavContext = createContext(null);

/**
 * Renders the Nav component.
 * @param {{ children: React.ReactNode, activeKey: any, appearance?: string, vertical?: boolean, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function Nav({
  children,
  activeKey,
  appearance = 'default',
  vertical = false,
  justified = false,
  className = '',
  onSelect,
  style,
  ...props
}) {
  const classes = [
    'px-nav',
    `px-nav-${appearance}`,
    vertical && 'px-nav-vertical',
    justified && 'px-nav-justified',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <NavContext.Provider value={{ activeKey, onSelect }}>
      <nav className={classes} style={style} {...props}>
        {children}
      </nav>
    </NavContext.Provider>
  );
}

Nav.Item = function NavItem({
  children,
  eventKey,
  active,
  disabled = false,
  icon,
  className = '',
  href,
  ...props
}) {
  const context = useContext(NavContext);
  const isActive = active ?? context?.activeKey === eventKey;

  const handleClick = e => {
    if (disabled) {
      e.preventDefault();
      return;
    }
    if (!href) {
      e.preventDefault();
    }
    context?.onSelect?.(eventKey, e);
    props.onClick?.(e);
  };

  const classes = [
    'px-nav-item',
    isActive && 'px-nav-item-active',
    disabled && 'px-nav-item-disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const Component = href ? 'a' : 'button';
  const componentProps = href ? { href } : { type: 'button' };

  return (
    <Component className={classes} onClick={handleClick} {...componentProps} {...props}>
      {icon && <span className="px-nav-item-icon">{icon}</span>}
      {children}
    </Component>
  );
};

Nav.propTypes = {
  children: PropTypes.node,
  activeKey: PropTypes.any,
  appearance: PropTypes.string,
  vertical: PropTypes.bool,
  justified: PropTypes.bool,
  className: PropTypes.string,
  onSelect: PropTypes.func,
  style: PropTypes.object,
};

Nav.Item.propTypes = {
  children: PropTypes.node,
  eventKey: PropTypes.any,
  active: PropTypes.bool,
  disabled: PropTypes.bool,
  icon: PropTypes.node,
  href: PropTypes.string,
  className: PropTypes.string,
  onClick: PropTypes.func,
  style: PropTypes.object,
};
