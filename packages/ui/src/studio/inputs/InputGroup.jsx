/**
 * InputGroup Component
 */
import PropTypes from 'prop-types';
import './InputGroup.css';

/**
 * Renders the InputGroup component.
 * @param {{ children: React.ReactNode, inside?: boolean, size: string, className?: string, style: Record<string, any> }} props - Component props.
 * @returns {JSX.Element}
 */
export function InputGroup({ children, inside = false, size, className = '', style, ...props }) {
  const classes = [
    'px-input-group',
    inside && 'px-input-group-inside',
    size && `px-input-group-${size}`,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style} {...props}>
      {children}
    </div>
  );
}

// Addon for prefixes/suffixes
InputGroup.Addon = function InputGroupAddon({ children, className = '', ...props }) {
  return (
    <span className={`px-input-group-addon ${className}`} {...props}>
      {children}
    </span>
  );
};

// Button variant
InputGroup.Button = function InputGroupButton({ children, className = '', ...props }) {
  return (
    <span className={`px-input-group-btn ${className}`} {...props}>
      {children}
    </span>
  );
};

InputGroup.propTypes = {
  children: PropTypes.node,
  inside: PropTypes.bool,
  size: PropTypes.string,
  className: PropTypes.string,
  style: PropTypes.object,
};

InputGroup.Addon.propTypes = {
  children: PropTypes.node,
  className: PropTypes.string,
};

InputGroup.Button.propTypes = {
  children: PropTypes.node,
  className: PropTypes.string,
};
