/**
 * Container Component
 * Flexbox container for layout
 */
import PropTypes from 'prop-types';
import './Container.css';

export function Container({ children, className = '', style, ...props }) {
  return (
    <div className={`px-container ${className}`} style={style} {...props}>
      {children}
    </div>
  );
}

Container.propTypes = {
  children: PropTypes.node,
  className: PropTypes.string,
  style: PropTypes.object,
};
