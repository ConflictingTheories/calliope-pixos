/**
 * Input Component
 */
import React from 'react';
import PropTypes from 'prop-types';
import './Input.css';

export const Input = React.forwardRef(function Input(
  {
    value,
    defaultValue,
    placeholder,
    size = 'md',
    disabled = false,
    readOnly = false,
    as = 'input',
    className = '',
    onChange,
    onPressEnter,
    style,
    ...props
  },
  ref
) {
  const Component = as === 'textarea' ? 'textarea' : 'input';

  const classes = ['px-input', `px-input-${size}`, disabled && 'px-input-disabled', className]
    .filter(Boolean)
    .join(' ');

  const handleKeyDown = e => {
    if (e.key === 'Enter' && onPressEnter) {
      onPressEnter(e);
    }
    props.onKeyDown?.(e);
  };

  // The design-system inputs (InputNumber, SelectPicker, Checkbox...) all
  // report their *value*. Do the same here so `onChange={setValue}` works
  // and editors can't accidentally serialize a React event into a document.
  // The native event is still supplied as a second argument when needed.
  const handleChange = e => onChange?.(e.target.value, e);

  return (
    <Component
      ref={ref}
      className={classes}
      value={value}
      defaultValue={defaultValue}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      onChange={onChange ? handleChange : undefined}
      onKeyDown={handleKeyDown}
      style={style}
      {...props}
    />
  );
});

Input.propTypes = {
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  defaultValue: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  placeholder: PropTypes.string,
  size: PropTypes.string,
  disabled: PropTypes.bool,
  readOnly: PropTypes.bool,
  as: PropTypes.elementType,
  className: PropTypes.string,
  onChange: PropTypes.func,
  onPressEnter: PropTypes.func,
  onKeyDown: PropTypes.func,
  style: PropTypes.object,
};
