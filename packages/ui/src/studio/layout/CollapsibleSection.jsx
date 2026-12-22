import { useId, useState } from 'react';
import './CollapsibleSection.css';

/**
 * Accessible collapsible inspector/settings section with optional badge and header actions.
 */
export function CollapsibleSection({
  title,
  defaultOpen = true,
  open: controlledOpen,
  onToggle,
  badge,
  actions,
  children,
  className = '',
  contentClassName = '',
  id,
}) {
  const autoId = useId();
  const contentId = id || `${autoId}-content`;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? Boolean(controlledOpen) : internalOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (!isControlled) setInternalOpen(next);
    onToggle?.(next);
  };

  return (
    <section
      className={`ps-collapsible${isOpen ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
    >
      <div className="ps-collapsible__header">
        <button
          type="button"
          className="ps-collapsible__trigger"
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={handleToggle}
        >
          <svg
            className="ps-collapsible__chevron"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 4l4 4-4 4"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="ps-collapsible__title">{title}</span>
          {badge !== undefined && badge !== null && (
            <span className="ps-collapsible__badge">{badge}</span>
          )}
        </button>
        {actions && <div className="ps-collapsible__actions">{actions}</div>}
      </div>
      {isOpen && (
        <div
          id={contentId}
          className={`ps-collapsible__body${contentClassName ? ` ${contentClassName}` : ''}`}
        >
          {children}
        </div>
      )}
    </section>
  );
}
