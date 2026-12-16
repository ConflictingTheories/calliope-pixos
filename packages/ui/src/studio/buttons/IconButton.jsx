/**
 * IconButton Component
 */
import PropTypes from 'prop-types';
import { Button } from './Button';
import './IconButton.css';

/**
 * Renders the IconButton component.
 * @param {{ icon: React.ReactNode, circle?: boolean, className?: string, children: React.ReactNode }} props - Component props.
 * @returns {JSX.Element}
 */
export function IconButton({ icon, circle = false, className = '', children, ...props }) {
  const classes = ['px-icon-btn', circle && 'px-icon-btn-circle', className]
    .filter(Boolean)
    .join(' ');

  return (
    <Button className={classes} {...props}>
      {icon}
      {children}
    </Button>
  );
}

IconButton.propTypes = {
  icon: PropTypes.node,
  circle: PropTypes.bool,
  className: PropTypes.string,
  children: PropTypes.node,
};
