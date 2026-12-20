/**
 * ButtonToolbar Component
 */
import './ButtonToolbar.css';

/**
 * @param {{ children: React.ReactNode, className?: string, style: Record<string, any> }} props - Component props.
 * @returns {JSX.Element}
 */
export function ButtonToolbar({ children, className = '', style, ...props }) {
  return (
    <div className={`px-btn-toolbar ${className}`} style={style} {...props}>
      {children}
    </div>
  );
}
