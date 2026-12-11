/* eslint-disable react/prop-types */
/**
 * @pixospritz/ui — shared components
 *
 * Single design system for the entire PixoSpritz ecosystem.
 * Shared across PixoSpritz Studio, Console, and web surfaces.
 */

import { useEffect } from 'react';

// Button
export function Button({
  variant = 'primary',
  size = 'medium',
  type = 'button',
  className = '',
  children,
  ...props
}) {
  const cls = `ps-btn ps-btn-${variant} ps-btn-${size}${className ? ` ${className}` : ''}`;
  return (
    <button type={type} className={cls} {...props}>
      {children}
    </button>
  );
}

// Input
export function Input({ error, className = '', ...props }) {
  const cls = `ps-input${error ? ' ps-input-error' : ''}${className ? ` ${className}` : ''}`;
  return <input className={cls} {...props} />;
}

// Modal
export function Modal({
  title,
  eyebrow,
  eyebrowClassName = '',
  closeLabel = 'Close',
  onClose,
  children,
  footer,
  beforeBody,
  wide = false,
  embedded = false,
  modalClassName = '',
  modalStyle,
  bodyStyle,
  bodyClassName = '',
  footerStyle,
}) {
  useEffect(() => {
    if (embedded || !onClose) return undefined;
    const onKeyDown = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [embedded, onClose]);

  return (
    <div
      className={embedded ? 'ps-tab-embed' : 'ps-modal-overlay'}
      role={embedded ? undefined : 'dialog'}
      aria-modal={embedded ? undefined : true}
      aria-label={embedded ? undefined : title}
      onClick={
        embedded
          ? undefined
          : e => {
              if (e.target === e.currentTarget) onClose?.();
            }
      }
    >
      <div
        className={`ps-modal${wide ? ' ps-modal-wide' : ''}${modalClassName ? ` ${modalClassName}` : ''}`}
        style={modalStyle}
      >
        <div className="ps-modal-header">
          {eyebrow ? (
            <div>
              <span className={eyebrowClassName || 'ps-modal-eyebrow'}>{eyebrow}</span>
              <h2>{title}</h2>
            </div>
          ) : (
            <h2>{title}</h2>
          )}
          {onClose && !embedded && (
            <button type="button" className="ps-btn-icon" onClick={onClose} aria-label={closeLabel}>
              ×
            </button>
          )}
        </div>
        {beforeBody}
        <div
          className={`ps-modal-body${bodyClassName ? ` ${bodyClassName}` : ''}`}
          style={bodyStyle}
        >
          {children}
        </div>
        {footer && (
          <div className="ps-modal-footer" style={footerStyle}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// Field (label + input + error + hint)
export function Field({ label, htmlFor, hint, error, required, className = '', style, children }) {
  return (
    <div className={`ps-field${className ? ` ${className}` : ''}`} style={style}>
      {label && (
        <label className="ps-field-label" htmlFor={htmlFor}>
          {label}
          {required && <span className="ps-required">*</span>}
        </label>
      )}
      {hint && <div className="ps-field-hint">{hint}</div>}
      {children}
      {error && <div className="ps-field-error">{error}</div>}
    </div>
  );
}

// Empty state
export function EmptyState({ icon, title, message, action, className = '' }) {
  return (
    <div className={`ps-empty${className ? ` ${className}` : ''}`}>
      {icon && <div className="ps-empty-icon">{icon}</div>}
      {title && <div className="ps-empty-title">{title}</div>}
      {message && <div className="ps-empty-message">{message}</div>}
      {action}
    </div>
  );
}

// Badge
export function Badge({ variant = 'default', className = '', children }) {
  return (
    <span className={`ps-badge ps-badge-${variant}${className ? ` ${className}` : ''}`}>
      {children}
    </span>
  );
}

// Spinner
export function Spinner({ size = 'medium', className = '' }) {
  return <div className={`ps-spinner ps-spinner-${size}${className ? ` ${className}` : ''}`} />;
}

// Progress bar
export function ProgressBar({ progress, className = '' }) {
  return (
    <div className={`ps-progress-bar${className ? ` ${className}` : ''}`}>
      <div
        className="ps-progress-fill"
        style={{ width: `${Math.round((progress || 0) * 100)}%` }}
      />
    </div>
  );
}
