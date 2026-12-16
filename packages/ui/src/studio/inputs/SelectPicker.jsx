/**
 * SelectPicker Component
 * A dropdown select component with keyboard navigation and ARIA semantics.
 */
import { useState, useRef, useEffect, useId, useMemo } from 'react';
import PropTypes from 'prop-types';
import './SelectPicker.css';

/**
 * Renders the SelectPicker component.
 * @param {{ data?: Array<any>, value: any, defaultValue: any, placeholder?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function SelectPicker({
  data = [],
  value,
  defaultValue,
  placeholder = 'Select...',
  disabled = false,
  cleanable = true,
  searchable = false,
  size = 'md',
  block = false,
  placement = 'bottomStart',
  className = '',
  valueKey = 'value',
  labelKey = 'label',
  groupBy,
  onChange,
  onClean,
  renderMenuItem,
  renderMenuGroup,
  renderValue,
  style,
  ...props
}) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [isOpen, setIsOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef(null);
  const toggleRef = useRef(null);
  const inputRef = useRef(null);
  const listboxId = useId();

  const currentValue = value !== undefined ? value : internalValue;

  // Find selected item
  const selectedItem = data.find(item => item[valueKey] === currentValue);

  // Filter items by search
  const filteredData = useMemo(
    () =>
      searchable && searchText
        ? data.filter(item =>
            String(item[labelKey]).toLowerCase().includes(searchText.toLowerCase())
          )
        : data,
    [data, labelKey, searchText, searchable]
  );

  // Group items if needed
  const groupedData = useMemo(
    () =>
      groupBy
        ? filteredData.reduce((acc, item) => {
            const group = item[groupBy] || 'Other';
            if (!acc[group]) acc[group] = [];
            acc[group].push(item);
            return acc;
          }, {})
        : null,
    [filteredData, groupBy]
  );

  // Flat list matching visual order for keyboard navigation
  const orderedOptions = useMemo(
    () => (groupedData ? Object.values(groupedData).flat() : filteredData),
    [filteredData, groupedData]
  );

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = e => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setSearchText('');
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input when opened and sync initial active index
  useEffect(() => {
    if (isOpen) {
      const selectedIdx = orderedOptions.findIndex(item => item[valueKey] === currentValue);
      setActiveIndex(selectedIdx >= 0 ? selectedIdx : orderedOptions.length > 0 ? 0 : -1);
      if (searchable && inputRef.current) {
        inputRef.current.focus();
      }
    } else {
      setActiveIndex(-1);
    }
  }, [isOpen, searchable, orderedOptions, currentValue, valueKey]);

  const handleSelect = item => {
    const newValue = item[valueKey];
    setInternalValue(newValue);
    setIsOpen(false);
    setSearchText('');
    setActiveIndex(-1);
    onChange?.(newValue, item);
    toggleRef.current?.focus();
  };

  const handleClear = e => {
    e.stopPropagation();
    setInternalValue(undefined);
    onChange?.(null, null);
    onClean?.();
  };

  const handleKeyDown = e => {
    if (disabled) return;
    const count = orderedOptions.length;

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setSearchText('');
        toggleRef.current?.focus();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (count > 0) {
        setActiveIndex(prev => (prev + 1) % count);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (count > 0) {
        setActiveIndex(prev => (prev <= 0 ? count - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Home' && isOpen && count > 0) {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (e.key === 'End' && isOpen && count > 0) {
      e.preventDefault();
      setActiveIndex(count - 1);
      return;
    }

    if (e.key === 'Enter' || (e.key === ' ' && e.target !== inputRef.current)) {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (activeIndex >= 0 && activeIndex < count) {
        handleSelect(orderedOptions[activeIndex]);
      }
    }
  };

  const classes = [
    'px-select-picker',
    `px-select-picker-${size}`,
    isOpen && 'px-select-picker-open',
    disabled && 'px-select-picker-disabled',
    block && 'px-select-picker-block',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const displayValue = selectedItem
    ? renderValue
      ? renderValue(currentValue, selectedItem)
      : selectedItem[labelKey]
    : null;

  const renderItem = item => {
    if (renderMenuItem) {
      return renderMenuItem(item[labelKey], item);
    }
    return item[labelKey];
  };

  const activeOptionId =
    isOpen && activeIndex >= 0 && activeIndex < orderedOptions.length
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  let flatIndex = -1;

  return (
    <div ref={containerRef} className={classes} style={style} {...props}>
      <div
        ref={toggleRef}
        className="px-select-picker-toggle"
        role="combobox"
        tabIndex={disabled ? -1 : 0}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={handleKeyDown}
      >
        <span className="px-select-picker-value">
          {displayValue || <span className="px-select-picker-placeholder">{placeholder}</span>}
        </span>
        {cleanable && currentValue !== undefined && currentValue !== null && !disabled && (
          <button
            type="button"
            className="px-select-picker-clear"
            aria-label="Clear selection"
            onClick={handleClear}
          >
            ×
          </button>
        )}
        <span className="px-select-picker-caret" aria-hidden="true">
          ▼
        </span>
      </div>

      {isOpen && (
        <div className="px-select-picker-menu">
          {searchable && (
            <div className="px-select-picker-search">
              <input
                ref={inputRef}
                type="text"
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search..."
                aria-label="Filter options"
                className="px-select-picker-search-input"
              />
            </div>
          )}
          <div id={listboxId} role="listbox" className="px-select-picker-options">
            {groupedData
              ? Object.entries(groupedData).map(([group, items]) => (
                  <div key={group} className="px-select-picker-group" role="group">
                    <div className="px-select-picker-group-title">
                      {renderMenuGroup ? renderMenuGroup(group, items) : group}
                    </div>
                    {items.map(item => {
                      flatIndex += 1;
                      const idx = flatIndex;
                      const isSelected = item[valueKey] === currentValue;
                      const isActive = idx === activeIndex;
                      return (
                        <div
                          key={item[valueKey]}
                          id={`${listboxId}-opt-${idx}`}
                          role="option"
                          aria-selected={isSelected}
                          className={`px-select-picker-option ${isSelected ? 'px-select-picker-option-selected' : ''} ${isActive ? 'px-select-picker-option-active' : ''}`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleSelect(item)}
                        >
                          {renderItem(item)}
                        </div>
                      );
                    })}
                  </div>
                ))
              : filteredData.map((item, idx) => {
                  const isSelected = item[valueKey] === currentValue;
                  const isActive = idx === activeIndex;
                  return (
                    <div
                      key={item[valueKey]}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isSelected}
                      className={`px-select-picker-option ${isSelected ? 'px-select-picker-option-selected' : ''} ${isActive ? 'px-select-picker-option-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(item)}
                    >
                      {renderItem(item)}
                    </div>
                  );
                })}
            {filteredData.length === 0 && (
              <div className="px-select-picker-no-results">No results found</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

SelectPicker.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object),
  value: PropTypes.any,
  defaultValue: PropTypes.any,
  placeholder: PropTypes.string,
  disabled: PropTypes.bool,
  cleanable: PropTypes.bool,
  searchable: PropTypes.bool,
  size: PropTypes.string,
  block: PropTypes.bool,
  placement: PropTypes.string,
  className: PropTypes.string,
  valueKey: PropTypes.string,
  labelKey: PropTypes.string,
  groupBy: PropTypes.string,
  onChange: PropTypes.func,
  onClean: PropTypes.func,
  renderMenuItem: PropTypes.func,
  renderMenuGroup: PropTypes.func,
  renderValue: PropTypes.func,
  style: PropTypes.object,
};
