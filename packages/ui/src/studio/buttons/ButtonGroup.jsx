/**
 * ButtonGroup Component
 */
import React from 'react';
import PropTypes from 'prop-types';
import './ButtonGroup.css';

/**
 * Renders the ButtonGroup component.
 * @param {{ children: React.ReactNode, size: string, vertical?: boolean, justified?: boolean, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function ButtonGroup({
  children,
  size,
  vertical = false,
  justified = false,
  className = '',
  style,
  ...props
}) {
  const classes = [
    'px-btn-group',
    vertical && 'px-btn-group-vertical',
    justified && 'px-btn-group-justified',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  // Pass size down to children if specified
  const enhancedChildren = size
    ? React.Children.map(children, child =>
        React.isValidElement(child) ? React.cloneElement(child, { size }) : child
      )
    : children;

  return (
    <div className={classes} style={style} {...props}>
      {enhancedChildren}
    </div>
  );
}

ButtonGroup.propTypes = {
  children: PropTypes.node,
  size: PropTypes.string,
  vertical: PropTypes.bool,
  justified: PropTypes.bool,
  className: PropTypes.string,
  style: PropTypes.object,
};
