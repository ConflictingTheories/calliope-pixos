/**
 * Button Component
 */
import PropTypes from 'prop-types';
import './Button.css';

/**
 * Renders the Button component.
 * @param {{ children: React.ReactNode, appearance?: string, color: string, size?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function Button({
  children,
  appearance = 'default',
  color,
  size = 'md',
  block = false,
  disabled = false,
  loading = false,
  active = false,
  className = '',
  onClick,
  type = 'button',
  style,
  ...props
}) {
  const classes = [
    'px-btn',
    `px-btn-${appearance}`,
    `px-btn-${size}`,
    color && `px-btn-${color}`,
    block && 'px-btn-block',
    disabled && 'px-btn-disabled',
    loading && 'px-btn-loading',
    active && 'px-btn-active',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      style={style}
      disabled={disabled || loading}
      onClick={onClick}
      {...props}
    >
      {loading && <span className="px-btn-spinner" />}
      {children}
    </button>
  );
}

Button.propTypes = {
  children: PropTypes.node,
  appearance: PropTypes.string,
  color: PropTypes.string,
  size: PropTypes.string,
  block: PropTypes.bool,
  disabled: PropTypes.bool,
  loading: PropTypes.bool,
  active: PropTypes.bool,
  className: PropTypes.string,
  onClick: PropTypes.func,
  type: PropTypes.string,
  style: PropTypes.object,
};
