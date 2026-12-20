/**
 * Tag Component
 */
import './Tag.css';

/**
 * @param {{ children: React.ReactNode, color: string, size?: string, closable?: boolean, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function Tag({
  children,
  color,
  size = 'md',
  closable = false,
  className = '',
  onClose,
  style,
  ...props
}) {
  const classes = [
    'px-tag',
    `px-tag-${size}`,
    color && `px-tag-${color}`,
    closable && 'px-tag-closable',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} style={style} {...props}>
      {children}
      {closable && (
        <button type="button" className="px-tag-close" onClick={onClose} aria-label="Remove">
          ×
        </button>
      )}
    </span>
  );
}
