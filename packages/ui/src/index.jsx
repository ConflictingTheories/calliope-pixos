/* eslint-disable react/prop-types */
/**
 * @fileoverview Shared UI component primitives for the PixoSpritz ecosystem
 * (PixoSpritz Studio, Console, and web surfaces).
 */

import { useEffect, useRef } from 'react';

/** CSS selector matching interactive focusable elements inside modal dialogs. */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Styled button primitive supporting ecosystem variants and sizes.
 * @param {object} props
 * @param {'primary'|'secondary'|'ghost'|'danger'} [props.variant='primary'] - Visual variant.
 * @param {'small'|'medium'|'large'} [props.size='medium'] - Control size.
 * @param {'button'|'submit'|'reset'} [props.type='button'] - Native button type.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Button label/content.
 * @returns {JSX.Element}
 */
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

/**
 * Styled text input primitive with optional validation error state.
 * @param {object} props
 * @param {boolean|string} [props.error] - Marks the input as invalid when truthy.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element}
 */
export function Input({ error, className = '', ...props }) {
  const cls = `ps-input${error ? ' ps-input-error' : ''}${className ? ` ${className}` : ''}`;
  return <input className={cls} {...props} />;
}

/**
 * Accessible modal dialog with focus trapping, Escape-to-close, and optional embedded tab mode.
 * @param {object} props
 * @param {string} props.title - Dialog heading text.
 * @param {string} [props.eyebrow] - Optional small label displayed above the title.
 * @param {string} [props.eyebrowClassName=''] - Custom class for the eyebrow label.
 * @param {string} [props.closeLabel='Close'] - Accessible label for the close button.
 * @param {() => void} [props.onClose] - Invoked when dismissing the modal.
 * @param {import('react').ReactNode} [props.children] - Modal body content.
 * @param {import('react').ReactNode} [props.footer] - Optional footer action bar.
 * @param {import('react').ReactNode} [props.beforeBody] - Optional slot rendered between header and body.
 * @param {boolean} [props.wide=false] - Renders a wider modal container when true.
 * @param {boolean} [props.embedded=false] - Renders inline as an embedded tab without backdrop/focus trap.
 * @param {string} [props.modalClassName=''] - Extra class name for the dialog container.
 * @param {import('react').CSSProperties} [props.modalStyle] - Inline style for the dialog container.
 * @param {import('react').CSSProperties} [props.bodyStyle] - Inline style for the body container.
 * @param {string} [props.bodyClassName=''] - Extra class name for the body container.
 * @param {import('react').CSSProperties} [props.footerStyle] - Inline style for the footer container.
 * @returns {JSX.Element}
 */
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
  const dialogRef = useRef(null);

  useEffect(() => {
    if (embedded) return undefined;
    const prevFocus = typeof document !== 'undefined' ? document.activeElement : null;
    const container = dialogRef.current;
    if (container && !container.contains(prevFocus)) {
      const first = container.querySelector(FOCUSABLE_SELECTOR);
      if (first && typeof first.focus === 'function') {
        first.focus();
      } else if (typeof container.focus === 'function') {
        container.focus();
      }
    }

    const onKeyDown = e => {
      if (e.key === 'Escape' && onClose) {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && container) {
        const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          el => el.offsetParent !== null
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !container.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
    };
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
        ref={dialogRef}
        tabIndex={embedded ? undefined : -1}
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

/**
 * Form field wrapper providing label, optional required indicator, hint, and error message.
 * @param {object} props
 * @param {string} [props.label] - Visible field label.
 * @param {string} [props.htmlFor] - Associated control element ID.
 * @param {string} [props.hint] - Helper text rendered above the control.
 * @param {string} [props.error] - Validation error message rendered below the control.
 * @param {boolean} [props.required] - Displays a required asterisk when true.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').CSSProperties} [props.style] - Optional inline styles.
 * @param {import('react').ReactNode} [props.children] - Form control element(s).
 * @returns {JSX.Element}
 */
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

/**
 * Empty state placeholder with optional icon, title, descriptive message, and primary action.
 * @param {object} props
 * @param {import('react').ReactNode} [props.icon] - Leading graphic or icon.
 * @param {string} [props.title] - Headline text.
 * @param {string} [props.message] - Supporting description.
 * @param {import('react').ReactNode} [props.action] - Optional CTA button/control.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element}
 */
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

/**
 * Compact status/category pill badge.
 * @param {object} props
 * @param {'default'|'primary'|'success'|'warning'|'danger'} [props.variant='default'] - Visual variant.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Badge text/content.
 * @returns {JSX.Element}
 */
export function Badge({ variant = 'default', className = '', children }) {
  return (
    <span className={`ps-badge ps-badge-${variant}${className ? ` ${className}` : ''}`}>
      {children}
    </span>
  );
}

/**
 * Indeterminate loading spinner.
 * @param {object} props
 * @param {'small'|'medium'|'large'} [props.size='medium'] - Spinner size.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element}
 */
export function Spinner({ size = 'medium', className = '' }) {
  return <div className={`ps-spinner ps-spinner-${size}${className ? ` ${className}` : ''}`} />;
}

/**
 * Determinate linear progress bar clamped to `[0, 1]`.
 * @param {object} props
 * @param {number} [props.progress=0] - Normalized progress in `[0, 1]`.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element}
 */
export function ProgressBar({ progress = 0, className = '' }) {
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  return (
    <div className={`ps-progress-bar${className ? ` ${className}` : ''}`}>
      <div className="ps-progress-fill" style={{ width: `${Math.round(clamped * 100)}%` }} />
    </div>
  );
}

/**
 * Shared titled surface panel container.
 * @param {object} props
 * @param {string} [props.title] - Optional panel header title.
 * @param {import('react').ReactNode} [props.headerActions] - Optional right-aligned header actions.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Panel body content.
 * @returns {JSX.Element}
 */
export function Panel({ title, headerActions, className = '', children, ...props }) {
  return (
    <section className={`ps-panel${className ? ` ${className}` : ''}`} {...props}>
      {(title || headerActions) && (
        <header className="ps-panel-header">
          {title && <h3 className="ps-panel-title">{title}</h3>}
          {headerActions && <div className="ps-panel-actions">{headerActions}</div>}
        </header>
      )}
      <div className="ps-panel-body">{children}</div>
    </section>
  );
}

/**
 * Accessible horizontal tab strip.
 * @param {object} props
 * @param {Array<{ key: string, label: string, icon?: import('react').ReactNode, disabled?: boolean }>} [props.items=[]] - Tab descriptors.
 * @param {string} [props.activeKey] - Currently selected tab key.
 * @param {(key: string) => void} [props.onChange] - Selection change handler.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {string} [props.ariaLabel='Tabs'] - Accessible label for the tablist.
 * @returns {JSX.Element}
 */
export function Tabs({ items = [], activeKey, onChange, className = '', ariaLabel = 'Tabs' }) {
  return (
    <div
      className={`ps-tabs${className ? ` ${className}` : ''}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map(item => {
        const isActive = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={item.disabled}
            className={`ps-tab${isActive ? ' ps-tab-active' : ''}`}
            onClick={() => onChange?.(item.key)}
          >
            {item.icon && <span className="ps-tab-icon">{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Lightweight native-title tooltip wrapper.
 * @param {object} props
 * @param {string} [props.text] - Tooltip text.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Wrapped trigger element.
 * @returns {JSX.Element}
 */
export function Tooltip({ text, className = '', children }) {
  return (
    <span className={`ps-tooltip${className ? ` ${className}` : ''}`} title={text}>
      {children}
    </span>
  );
}

/**
 * Accessible icon-only button with `aria-label` and `title`.
 * @param {object} props
 * @param {string} props.label - Accessible button name and hover title.
 * @param {'small'|'medium'|'large'} [props.size='medium'] - Button size.
 * @param {boolean} [props.active=false] - Highlights active toggle state when true.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Icon element.
 * @returns {JSX.Element}
 */
export function IconButton({
  label,
  size = 'medium',
  active = false,
  className = '',
  children,
  ...props
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`ps-icon-btn ps-icon-btn-${size}${active ? ' ps-icon-btn-active' : ''}${className ? ` ${className}` : ''}`}
      {...props}
    >
      {children}
    </button>
  );
}

/**
 * Horizontal or vertical separator line.
 * @param {object} props
 * @param {boolean} [props.vertical=false] - Renders a vertical divider when true.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element}
 */
export function Divider({ vertical = false, className = '' }) {
  return (
    <div
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      className={`ps-divider${vertical ? ' ps-divider-vertical' : ''}${className ? ` ${className}` : ''}`}
    />
  );
}

/**
 * Inline status toast notification banner.
 * @param {object} props
 * @param {'info'|'success'|'warning'|'error'} [props.variant='info'] - Severity variant.
 * @param {string} [props.message] - Message text; component renders `null` if empty.
 * @param {() => void} [props.onDismiss] - Optional dismiss handler.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element|null}
 */
export function Toast({ variant = 'info', message, onDismiss, className = '' }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className={`ps-toast ps-toast-${variant}${className ? ` ${className}` : ''}`}
    >
      <span className="ps-toast-message">{message}</span>
      {onDismiss && (
        <button type="button" className="ps-toast-close" aria-label="Dismiss" onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  );
}

/**
 * Canonical 2-column tool layout with optional top toolbar, main stage, and right inspector.
 * @param {object} props
 * @param {import('react').ReactNode} [props.toolbar] - Top toolbar slot.
 * @param {import('react').ReactNode} [props.stage] - Primary stage/canvas content.
 * @param {import('react').ReactNode} [props.inspector] - Optional right sidebar inspector.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element}
 */
export function ToolInspectorLayout({ toolbar, stage, inspector, className = '' }) {
  return (
    <div className={`ps-tool-layout${className ? ` ${className}` : ''}`}>
      {toolbar && <div className="ps-tool-toolbar">{toolbar}</div>}
      <div className="ps-tool-body">
        <div className="ps-tool-stage">{stage}</div>
        {inspector && <aside className="ps-tool-inspector">{inspector}</aside>}
      </div>
    </div>
  );
}
