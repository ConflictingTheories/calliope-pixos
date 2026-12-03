/**
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – Unified Toolbar Component
 * ---------------------------------------------------------------
 * A professional toolbar component for consistent tool panels
 * across all editors (Map, Sprite, Script, etc.).
 * Uses design-system tokens for theming consistency.
 */

import React from 'react';
import { Panel } from '../layout/Panel.jsx';
import { Button } from '../buttons/Button.jsx';
import { SelectPicker } from '../inputs/SelectPicker.jsx';
import { InputNumber } from '../inputs/InputNumber.jsx';
import { Input } from '../inputs/Input.jsx';
import './Toolbar.css';

/**
 * Toolbar - Main container for tool panels
 * @param {Object} props
 * @param {React.ReactNode} props.title - Toolbar title
 * @param {React.ReactNode} props.children - Toolbar content sections
 * @param {string} props.className - Additional CSS classes
 * @param {boolean} props.collapsible - Whether toolbar can be collapsed
 * @param {boolean} props.defaultOpen - Initial open state
 */
export function Toolbar({ 
  title, 
  children, 
  className = '', 
  collapsible = false,
  defaultOpen = true,
  onToggle 
}) {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  
  const handleToggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    onToggle?.(next);
  };

  return (
    <div className={`rs-toolbar ${className} ${!isOpen ? 'rs-toolbar--collapsed' : ''}`}>
      <div 
        className="rs-toolbar__header" 
        onClick={collapsible ? handleToggle : undefined}
        role={collapsible ? 'button' : undefined}
        tabIndex={collapsible ? 0 : undefined}
        aria-expanded={isOpen}
        aria-controls="toolbar-content"
      >
        <span className="rs-toolbar__title">{title}</span>
        {collapsible && (
          <span className={`rs-toolbar__chevron ${isOpen ? 'rs-toolbar__chevron--open' : ''}`}>
            ▼
          </span>
        )}
      </div>
      <div 
        id="toolbar-content"
        className="rs-toolbar__body"
        style={{ display: isOpen ? 'flex' : 'none' }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * ToolbarSection - A section within the toolbar
 * @param {Object} props
 * @param {string} props.label - Section label
 * @param {React.ReactNode} props.children - Section content
 * @param {boolean} props.divided - Whether to show divider above
 */
export function ToolbarSection({ label, children, divided = false }) {
  return (
    <div className={`rs-toolbar__section ${divided ? 'rs-toolbar__section--divided' : ''}`}>
      {label && <span className="rs-toolbar__section-label">{label}</span>}
      <div className="rs-toolbar__section-content">{children}</div>
    </div>
  );
}

/**
 * ToolbarToolGroup - Group of tool buttons (radio-style selection)
 * @param {Object} props
 * @param {Array} props.tools - Array of { id, label, icon, hint, shortcut }
 * @param {string} props.activeTool - Currently active tool ID
 * @param {Function} props.onToolChange - Callback when tool changes
 * @param {boolean} props.disabled - Whether group is disabled
 */
export function ToolbarToolGroup({ tools, activeTool, onToolChange, disabled = false }) {
  return (
    <div className="rs-toolbar__tool-group" role="radiogroup" aria-label="Tools">
      {tools.map(tool => (
        <button
          key={tool.id}
          className={`rs-toolbar__tool-btn ${activeTool === tool.id ? 'rs-toolbar__tool-btn--active' : ''} ${disabled ? 'rs-toolbar__tool-btn--disabled' : ''}`}
          onClick={() => !disabled && onToolChange?.(tool.id)}
          disabled={disabled}
          role="radio"
          aria-checked={activeTool === tool.id}
          aria-label={tool.label}
          title={tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label}
        >
          {tool.icon && <span className="rs-toolbar__tool-icon">{tool.icon}</span>}
          <span className="rs-toolbar__tool-label">{tool.label}</span>
          {tool.shortcut && <span className="rs-toolbar__tool-shortcut">{tool.shortcut}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * ToolbarField - Form field within toolbar
 * @param {Object} props
 * @param {string} props.label - Field label
 * @param {React.ReactNode} props.children - Field input component
 * @param {string} props.hint - Optional hint text
 * @param {string} props.error - Optional error text
 */
export function ToolbarField({ label, children, hint, error }) {
  return (
    <div className="rs-toolbar__field">
      {label && <label className="rs-toolbar__field-label">{label}</label>}
      <div className="rs-toolbar__field-input">{children}</div>
      {hint && <span className="rs-toolbar__field-hint">{hint}</span>}
      {error && <span className="rs-toolbar__field-error">{error}</span>}
    </div>
  );
}

/**
 * ToolbarRow - Horizontal row of controls
 * @param {Object} props
 * @param {React.ReactNode} props.children - Row children
 * @param {string} props.align - Alignment (start, center, end, stretch)
 * @param {string} props.gap - Gap size (sm, md, lg)
 */
export function ToolbarRow({ children, align = 'center', gap = 'md' }) {
  return (
    <div className={`rs-toolbar__row rs-toolbar__row--align-${align} rs-toolbar__row--gap-${gap}`}>
      {children}
    </div>
  );
}

/**
 * ToolbarActions - Action buttons group
 * @param {Object} props
 * @param {React.ReactNode} props.children - Action buttons
 * @param {string} props.layout - Layout (vertical, horizontal)
 */
export function ToolbarActions({ children, layout = 'vertical' }) {
  return (
    <div className={`rs-toolbar__actions rs-toolbar__actions--${layout}`}>
      {children}
    </div>
  );
}

/**
 * ToolbarViewToggle - View mode toggle buttons
 * @param {Object} props
 * @param {Array} props.views - Array of { id, label, icon, tooltip }
 * @param {string} props.activeView - Active view ID
 * @param {Function} props.onViewChange - View change handler
 */
export function ToolbarViewToggle({ views, activeView, onViewChange }) {
  return (
    <div className="rs-toolbar__view-toggle" role="group" aria-label="View mode">
      {views.map(view => (
        <button
          key={view.id}
          className={`rs-toolbar__view-btn ${activeView === view.id ? 'rs-toolbar__view-btn--active' : ''}`}
          onClick={() => onViewChange?.(view.id)}
          title={view.tooltip}
          aria-pressed={activeView === view.id}
        >
          {view.icon && <span className="rs-toolbar__view-icon">{view.icon}</span>}
          <span className="rs-toolbar__view-label">{view.label}</span>
        </button>
      ))}
    </div>
  );
}

// Re-export Panel for convenience
export { Panel } from '../layout/Panel.jsx';
export { Button } from '../buttons/Button.jsx';
export { SelectPicker } from '../inputs/SelectPicker.jsx';
export { InputNumber } from '../inputs/InputNumber.jsx';
export { Input } from '../inputs/Input.jsx';