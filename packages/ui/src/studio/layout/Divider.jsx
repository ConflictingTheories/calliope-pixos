/**
 * Divider Component
 */
import PropTypes from 'prop-types';
import './Divider.css';

/**
 * Renders the Divider component.
 * @param {{ vertical?: boolean, className?: string, style: Record<string, any>, children: React.ReactNode }} props - Component props.
 * @returns {JSX.Element}
 */
export function Divider({ vertical = false, className = '', style, children, ...props }) {
  const classes = [
    'px-divider',
    vertical && 'px-divider-vertical',
    children && 'px-divider-with-text',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (children) {
    return (
      <div className={classes} style={style} {...props}>
        <span className="px-divider-text">{children}</span>
      </div>
    );
  }

  return <div className={classes} style={style} {...props} />;
}

Divider.propTypes = {
  vertical: PropTypes.bool,
  className: PropTypes.string,
  style: PropTypes.object,
  children: PropTypes.node,
};
