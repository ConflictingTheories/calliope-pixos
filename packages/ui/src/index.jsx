/**
 * @fileoverview Shared UI component primitives for the PixoSpritz ecosystem
 * (PixoSpritz Studio, Console, and web surfaces).
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { ShellInspectorPortal } from './ShellInspectorContext.jsx';

/** CSS selector matching interactive focusable elements inside modal dialogs. */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const BTN_APPEARANCE_TO_VARIANT = {
  primary: 'primary',
  default: 'secondary',
  ghost: 'ghost',
  subtle: 'ghost',
  link: 'ghost',
};

const BTN_SIZE_MAP = {
  xs: 'xs',
  sm: 'small',
  small: 'small',
  md: 'medium',
  medium: 'medium',
  lg: 'large',
  large: 'large',
};

/**
 * Styled button primitive supporting ecosystem variants, studio appearances, and sizes.
 * @param {object} props
 * @param {'primary'|'secondary'|'ghost'|'danger'} [props.variant] - Visual variant.
 * @param {'default'|'primary'|'ghost'|'subtle'|'link'} [props.appearance] - Studio appearance alias.
 * @param {'red'|'green'} [props.color] - Optional accent color (`red` or `green`).
 * @param {'xs'|'sm'|'small'|'md'|'medium'|'lg'|'large'} [props.size='medium'] - Control size.
 * @param {boolean} [props.block=false] - Stretches to full container width when true.
 * @param {boolean} [props.disabled=false] - Disables interaction when true.
 * @param {boolean} [props.loading=false] - Shows loading spinner and disables click when true.
 * @param {boolean} [props.active=false] - Active/pressed visual state.
 * @param {'button'|'submit'|'reset'} [props.type='button'] - Native button type.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Button label/content.
 * @returns {JSX.Element}
 */
export function Button({
  variant,
  appearance,
  color,
  size = 'medium',
  block = false,
  disabled = false,
  loading = false,
  active = false,
  type = 'button',
  className = '',
  children,
  ...props
}) {
  const resolvedVariant =
    variant ||
    (color === 'red' ? 'danger' : BTN_APPEARANCE_TO_VARIANT[appearance]) ||
    (appearance === undefined && !color ? 'primary' : 'secondary');
  const resolvedSize = BTN_SIZE_MAP[size] || size;
  const cls = [
    'ps-btn',
    `ps-btn-${resolvedVariant}`,
    `ps-btn-${resolvedSize}`,
    color && `ps-btn-color-${color}`,
    appearance === 'link' && 'ps-btn-link',
    appearance === 'subtle' && 'ps-btn-subtle',
    block && 'ps-btn-block',
    loading && 'ps-btn-loading',
    active && 'ps-btn-active',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={cls} disabled={disabled || loading} {...props}>
      {loading && <span className="ps-btn-spinner" />}
      {children}
    </button>
  );
}

const INPUT_SIZE_MAP = {
  xs: 'xs',
  sm: 'small',
  small: 'small',
  md: 'medium',
  medium: 'medium',
  lg: 'large',
  large: 'large',
};

/**
 * Styled text input (or textarea) primitive forwarding DOM change events.
 * @param {object} props
 * @param {boolean|string} [props.error] - Marks the input as invalid when truthy.
 * @param {'xs'|'sm'|'small'|'md'|'medium'|'lg'|'large'} [props.size='medium'] - Control size.
 * @param {'input'|'textarea'} [props.as='input'] - Underlying element tag or component.
 * @param {(event: import('react').KeyboardEvent) => void} [props.onPressEnter] - Fired when Enter is pressed.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @returns {JSX.Element}
 */
export const Input = React.forwardRef(function Input(
  {
    error,
    size = 'medium',
    as = 'input',
    disabled = false,
    onPressEnter,
    onKeyDown,
    className = '',
    ...props
  },
  ref
) {
  const Component = as === 'textarea' ? 'textarea' : as;
  const resolvedSize = INPUT_SIZE_MAP[size] || size;
  const cls = [
    'ps-input',
    resolvedSize !== 'medium' && `ps-input-${resolvedSize}`,
    error && 'ps-input-error',
    disabled && 'ps-input-disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const handleKeyDown =
    onPressEnter || onKeyDown
      ? e => {
          if (e.key === 'Enter' && onPressEnter) {
            onPressEnter(e);
          }
          onKeyDown?.(e);
        }
      : undefined;

  return (
    <Component
      ref={ref}
      className={cls}
      disabled={disabled}
      aria-invalid={error ? true : props['aria-invalid']}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
});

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
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();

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
      if (e.key === 'Escape' && onCloseRef.current) {
        e.stopPropagation();
        onCloseRef.current();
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
  }, [embedded]);

  if (embedded) {
    return (
      <ToolInspectorLayout
        className={`ps-tab-embed${modalClassName ? ` ${modalClassName}` : ''}`}
        header={
          eyebrow ? (
            <div>
              <span className={eyebrowClassName || 'ps-modal-eyebrow'}>{eyebrow}</span>
              <h2>{title}</h2>
            </div>
          ) : (
            <h2>{title}</h2>
          )
        }
        toolbar={beforeBody}
        stage={children}
        stageClassName={bodyClassName}
        footer={footer}
      />
    );
  }

  return (
    <div
      className="ps-modal-overlay"
      onClick={e => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={`ps-modal${wide ? ' ps-modal-wide' : ''}${modalClassName ? ` ${modalClassName}` : ''}`}
        style={modalStyle}
      >
        <div className="ps-modal-header">
          {eyebrow ? (
            <div>
              <span className={eyebrowClassName || 'ps-modal-eyebrow'}>{eyebrow}</span>
              <h2 id={titleId}>{title}</h2>
            </div>
          ) : (
            <h2 id={titleId}>{title}</h2>
          )}
          {onClose && (
            <IconButton label={closeLabel} size="small" onClick={onClose}>
              ×
            </IconButton>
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
  const autoId = useId();
  const hintId = hint ? `${autoId}-hint` : undefined;
  const errorId = error ? `${autoId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const enhancedChildren = React.isValidElement(children)
    ? React.cloneElement(children, {
        ...(describedBy && !children.props['aria-describedby']
          ? { 'aria-describedby': describedBy }
          : {}),
        ...(error && children.props['aria-invalid'] === undefined ? { 'aria-invalid': true } : {}),
      })
    : children;
  return (
    <div className={`ps-field${className ? ` ${className}` : ''}`} style={style}>
      {label && (
        <label className="ps-field-label" htmlFor={htmlFor}>
          {label}
          {required && <span className="ps-required">*</span>}
        </label>
      )}
      {hint && (
        <div id={hintId} className="ps-field-hint">
          {hint}
        </div>
      )}
      {enhancedChildren}
      {error && (
        <div id={errorId} className="ps-field-error" role="alert">
          {error}
        </div>
      )}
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

const BADGE_COLOR_MAP = {
  red: 'danger',
  orange: 'warning',
  yellow: 'warning',
  green: 'success',
  cyan: 'info',
  blue: 'info',
  violet: 'primary',
};

/**
 * Compact status/category pill badge or notification counter wrapper.
 * @param {object} props
 * @param {'default'|'primary'|'success'|'warning'|'danger'|'info'} [props.variant] - Visual variant.
 * @param {string} [props.color] - Studio color alias (`red`, `yellow`, `green`, `blue`, etc.).
 * @param {import('react').ReactNode} [props.content] - Optional overlay badge count/content when wrapping children.
 * @param {number} [props.maxCount=99] - Max numeric count before rendering `<maxCount>+`.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').CSSProperties} [props.style] - Optional inline styles.
 * @param {import('react').ReactNode} [props.children] - Badge label or wrapped anchor element.
 * @returns {JSX.Element}
 */
export function Badge({
  variant,
  color,
  content,
  maxCount = 99,
  className = '',
  style,
  children,
  ...props
}) {
  const resolvedVariant = variant || (color && (BADGE_COLOR_MAP[color] || color)) || 'default';
  const displayContent =
    typeof content === 'number' && content > maxCount ? `${maxCount}+` : content;
  const cls = `ps-badge ps-badge-${resolvedVariant}${className ? ` ${className}` : ''}`;

  if (content !== undefined && children) {
    return (
      <span className="ps-badge-wrapper" style={style}>
        {children}
        {content !== null && (
          <span className={cls} {...props}>
            {displayContent}
          </span>
        )}
      </span>
    );
  }

  return (
    <span className={cls} style={style} {...props}>
      {content !== undefined ? displayContent : children}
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
export function Spinner({ size = 'medium', label = 'Loading', className = '' }) {
  return (
    <div
      role="status"
      aria-label={label}
      className={`ps-spinner ps-spinner-${size}${className ? ` ${className}` : ''}`}
    />
  );
}

/**
 * Determinate linear progress bar supporting normalized `progress` (`[0, 1]`) or `percent` (`[0, 100]`).
 * @param {object} props
 * @param {number} [props.progress] - Normalized progress in `[0, 1]`.
 * @param {number} [props.percent] - Percentage progress in `[0, 100]`.
 * @param {'active'|'success'|'fail'} [props.status] - Visual status override.
 * @param {boolean} [props.showInfo=false] - Shows percentage/status indicator beside the bar.
 * @param {string} [props.strokeColor] - Custom fill bar CSS color.
 * @param {number} [props.strokeWidth] - Custom track thickness in px.
 * @param {boolean} [props.vertical=false] - Renders vertically when true.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').CSSProperties} [props.style] - Optional inline styles.
 * @returns {JSX.Element}
 */
export function ProgressBar({
  progress,
  percent,
  status,
  showInfo = false,
  strokeColor,
  strokeWidth,
  vertical = false,
  ariaLabel = 'Progress',
  className = '',
  style,
  ...props
}) {
  const pct =
    percent !== undefined
      ? Math.max(0, Math.min(100, Number(percent) || 0))
      : Math.round(Math.max(0, Math.min(1, Number(progress) || 0)) * 100);
  const derivedStatus = status || (pct >= 100 ? 'success' : 'active');
  const cls = [
    'ps-progress',
    `ps-progress-${derivedStatus}`,
    vertical && 'ps-progress-vertical',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const trackStyle = strokeWidth
    ? { [vertical ? 'width' : 'height']: `${strokeWidth}px` }
    : undefined;
  const fillStyle = {
    [vertical ? 'height' : 'width']: `${pct}%`,
    ...(strokeColor ? { backgroundColor: strokeColor } : {}),
  };

  if (!showInfo && !status && !strokeColor && !strokeWidth && !vertical) {
    return (
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`ps-progress-bar${className ? ` ${className}` : ''}`}
        style={style}
        {...props}
      >
        <div className="ps-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    );
  }

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cls}
      style={style}
      {...props}
    >
      <div className="ps-progress-bar" style={trackStyle}>
        <div className="ps-progress-fill" style={fillStyle} />
      </div>
      {showInfo && (
        <span className="ps-progress-info">
          {derivedStatus === 'success' && '✓'}
          {derivedStatus === 'fail' && '✕'}
          {derivedStatus === 'active' && `${pct}%`}
        </span>
      )}
    </div>
  );
}

ProgressBar.Line = ProgressBar;
export const Progress = ProgressBar;

/**
 * Shared titled surface panel container with optional border, shading, and collapsibility.
 * @param {object} props
 * @param {import('react').ReactNode} [props.title] - Optional panel header title.
 * @param {import('react').ReactNode} [props.header] - Studio alias for `title`.
 * @param {import('react').ReactNode} [props.headerActions] - Optional right-aligned header actions.
 * @param {boolean} [props.bordered=false] - Renders a stronger border around the panel.
 * @param {boolean} [props.shaded=false] - Adds elevated shading styling.
 * @param {boolean} [props.collapsible=false] - Enables click-to-collapse header behavior.
 * @param {boolean} [props.defaultExpanded=true] - Initial expanded state when `collapsible` is true.
 * @param {boolean} [props.bodyFill=false] - Removes inner body padding so content fills edge-to-edge.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Panel body content.
 * @returns {JSX.Element}
 */
export function Panel({
  title,
  header,
  headerActions,
  bordered = false,
  shaded = false,
  collapsible = false,
  defaultExpanded = true,
  bodyFill = false,
  className = '',
  children,
  ...props
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const heading = title ?? header;
  const cls = [
    'ps-panel',
    bordered && 'ps-panel-bordered',
    shaded && 'ps-panel-shaded',
    bodyFill && 'ps-panel-body-fill',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={cls} {...props}>
      {(heading || headerActions) && (
        <header className="ps-panel-header">
          {collapsible ? (
            <button
              type="button"
              className="ps-panel-collapse-trigger"
              aria-expanded={expanded}
              onClick={() => setExpanded(prev => !prev)}
            >
              <span className="ps-panel-collapse-icon" aria-hidden="true">
                {expanded ? '▼' : '▶'}
              </span>
              {heading && <span className="ps-panel-title">{heading}</span>}
            </button>
          ) : (
            heading && <h3 className="ps-panel-title">{heading}</h3>
          )}
          {headerActions && <div className="ps-panel-actions">{headerActions}</div>}
        </header>
      )}
      {(!collapsible || expanded) && <div className="ps-panel-body">{children}</div>}
    </section>
  );
}

function normaliseTabItem(tab, index) {
  if (typeof tab === 'string') return { key: tab, label: tab, index };
  return { key: tab.key ?? tab.id ?? String(index), label: tab.label ?? tab.key, ...tab };
}

/**
 * Accessible horizontal tab strip with keyboard navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`).
 * @param {object} props
 * @param {Array<string|{ key?: string, id?: string, label?: string, icon?: import('react').ReactNode, badge?: import('react').ReactNode, disabled?: boolean, title?: string }>} [props.items] - Tab descriptors.
 * @param {Array<any>} [props.tabs] - Studio alias for `items`.
 * @param {string} [props.activeKey] - Currently selected tab key.
 * @param {(key: string) => void} [props.onChange] - Selection change handler.
 * @param {'underline'|'segmented'} [props.appearance='underline'] - Visual tab bar style.
 * @param {string} [props.ariaLabel='Tabs'] - Accessible label for the tablist.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Optional trailing extra controls.
 * @returns {JSX.Element}
 */
export function Tabs({
  items,
  tabs,
  activeKey,
  onChange,
  appearance = 'underline',
  ariaLabel = 'Tabs',
  className = '',
  children,
  ...props
}) {
  const list = (items ?? tabs ?? []).map(normaliseTabItem);
  const listRef = useRef(null);

  const focusTab = key => {
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(String(key)) : String(key);
    listRef.current?.querySelector(`[data-tab-key="${escaped}"]`)?.focus();
  };

  const handleKeyDown = (event, index) => {
    const navKeys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!navKeys.includes(event.key) || list.length === 0) return;
    const enabledIndices = list.map((t, i) => (t.disabled ? -1 : i)).filter(i => i >= 0);
    if (enabledIndices.length === 0) return;
    event.preventDefault();
    let next;
    if (event.key === 'Home') {
      next = enabledIndices[0];
    } else if (event.key === 'End') {
      next = enabledIndices[enabledIndices.length - 1];
    } else {
      const pos = enabledIndices.indexOf(index);
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const nextPos = pos === -1 ? 0 : (pos + step + enabledIndices.length) % enabledIndices.length;
      next = enabledIndices[nextPos];
    }
    const target = list[next];
    if (!target || target.disabled) return;
    onChange?.(target.key);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => focusTab(target.key));
    }
  };

  const classes = ['ps-tabs', `ps-tabs--${appearance}`, className].filter(Boolean).join(' ');

  return (
    <div className="ps-tabs__wrap">
      <div className={classes} role="tablist" aria-label={ariaLabel} ref={listRef} {...props}>
        {list.map((tab, index) => {
          const isActive = tab.key === activeKey;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              data-tab-key={tab.key}
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              disabled={tab.disabled}
              title={tab.title || (typeof tab.label === 'string' ? tab.label : undefined)}
              className={`ps-tab ps-tabs__tab${isActive ? ' ps-tab-active is-active' : ''}${tab.badge != null ? ' has-badge' : ''}`}
              onClick={() => onChange?.(tab.key)}
              onKeyDown={event => handleKeyDown(event, index)}
            >
              {tab.icon && (
                <span className="ps-tab-icon ps-tabs__icon" aria-hidden="true">
                  {tab.icon}
                </span>
              )}
              <span className="ps-tabs__label">{tab.label}</span>
              {tab.badge != null && <span className="ps-tabs__badge">{tab.badge}</span>}
            </button>
          );
        })}
      </div>
      {children && <div className="ps-tabs__extra">{children}</div>}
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
export function Tooltip({ text, shortcut, placement = 'top', className = '', children }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  if (!text && !shortcut) return children;
  const trigger = React.isValidElement(children)
    ? React.cloneElement(children, {
        'aria-describedby': open ? tipId : children.props['aria-describedby'],
      })
    : children;
  return (
    <span
      className={`ps-tooltip ps-tooltip--${placement}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {trigger}
      {open && (
        <span id={tipId} role="tooltip" className="ps-tooltip__bubble">
          {text && <span className="ps-tooltip__text">{text}</span>}
          {shortcut && <kbd className="ps-tooltip__kbd">{shortcut}</kbd>}
        </span>
      )}
    </span>
  );
}

/**
 * Accessible icon-only button with `aria-label` and `title`.
 * @param {object} props
 * @param {string} [props.label] - Accessible button name and hover title.
 * @param {string} [props.title] - Alternate accessible title fallback when `label` is omitted.
 * @param {import('react').ReactNode} [props.icon] - Icon element.
 * @param {boolean} [props.circle=false] - Renders a circular icon button when true.
 * @param {'xs'|'sm'|'small'|'md'|'medium'|'lg'|'large'} [props.size='medium'] - Button size.
 * @param {boolean} [props.active=false] - Highlights active toggle state when true.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').ReactNode} [props.children] - Icon or label content.
 * @returns {JSX.Element}
 */
export function IconButton({
  label,
  title,
  icon,
  circle = false,
  size = 'medium',
  active = false,
  className = '',
  children,
  ...props
}) {
  const accessibleName = label || title;
  const resolvedSize = BTN_SIZE_MAP[size] || size;
  const cls = [
    'ps-btn',
    'ps-icon-btn',
    `ps-icon-btn-${resolvedSize}`,
    circle && 'ps-icon-btn-circle',
    active && 'ps-icon-btn-active',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      aria-label={accessibleName}
      title={accessibleName}
      className={cls}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * Horizontal or vertical separator line with optional centered text.
 * @param {object} props
 * @param {boolean} [props.vertical=false] - Renders a vertical divider when true.
 * @param {string} [props.className=''] - Additional CSS class names.
 * @param {import('react').CSSProperties} [props.style] - Optional inline styles.
 * @param {import('react').ReactNode} [props.children] - Optional centered label text.
 * @returns {JSX.Element}
 */
export function Divider({ vertical = false, className = '', style, children, ...props }) {
  const cls = [
    'ps-divider',
    vertical && 'ps-divider-vertical',
    children && 'ps-divider-with-text',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (children) {
    return (
      <div role="separator" aria-orientation="horizontal" className={cls} style={style} {...props}>
        <span className="ps-divider-text">{children}</span>
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      className={cls}
      style={style}
      {...props}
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
export function ToolInspectorLayout({
  header,
  toolbar,
  stage,
  inspector,
  inspectorTitle = null,
  footer,
  className = '',
  stageClassName = '',
  inspectorClassName = '',
}) {
  return (
    <div className={`ps-tool-layout${className ? ` ${className}` : ''}`}>
      {header && <div className="ps-tool-header">{header}</div>}
      {toolbar && <div className="ps-tool-toolbar">{toolbar}</div>}
      <div className="ps-tool-body">
        <div className={`ps-tool-stage${stageClassName ? ` ${stageClassName}` : ''}`}>{stage}</div>
        {inspector && (
          <ShellInspectorPortal title={inspectorTitle}>
            <aside
              className={`ps-tool-inspector${inspectorClassName ? ` ${inspectorClassName}` : ''}`}
            >
              {inspector}
            </aside>
          </ShellInspectorPortal>
        )}
      </div>
      {footer && <div className="ps-tool-footer">{footer}</div>}
    </div>
  );
}

// Re-export Studio composite widgets so `@pixospritz/ui` is the single canonical entrypoint.
export {
  ShellInspectorProvider,
  ShellInspectorScope,
  ShellInspectorPortal,
  useShellInspector,
} from './ShellInspectorContext.jsx';
export { ButtonGroup } from './studio/buttons/ButtonGroup';
export { ButtonToolbar } from './studio/buttons/ButtonToolbar';
export { InputNumber } from './studio/inputs/InputNumber';
export { InputGroup } from './studio/inputs/InputGroup';
export { Radio, RadioGroup } from './studio/inputs/Radio';
export { Toggle } from './studio/inputs/Toggle';
export { SelectPicker } from './studio/inputs/SelectPicker';
export { ScrubNumber } from './studio/inputs/ScrubNumber';
export { Slider } from './studio/inputs/Slider';
export { Vec2Input, Vec3Input } from './studio/inputs/VecInput';
export { ColorPicker } from './studio/inputs/ColorPicker';
export { SegmentedControl } from './studio/inputs/SegmentedControl';
export { CollapsibleSection } from './studio/layout/CollapsibleSection';
export { Message } from './studio/display/Message';
export { Tag } from './studio/display/Tag';
export { Nav } from './studio/navigation/Nav';
export { ToastProvider, useToast, ToastContainer } from './ToastProvider';
