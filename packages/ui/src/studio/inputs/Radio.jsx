/**
 * Radio and RadioGroup Components
 */
import React, { createContext, useContext } from 'react';
import PropTypes from 'prop-types';
import './Radio.css';

const RadioContext = createContext(null);

/**
 * @param {{ children: React.ReactNode, value: any, defaultValue: any, name: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function RadioGroup({
  children,
  value,
  defaultValue,
  name,
  inline = false,
  className = '',
  onChange,
  style,
  ...props
}) {
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const currentValue = value !== undefined ? value : internalValue;

  const handleChange = (newValue, event) => {
    setInternalValue(newValue);
    onChange?.(newValue, event);
  };

  const classes = ['px-radio-group', inline && 'px-radio-group-inline', className]
    .filter(Boolean)
    .join(' ');

  return (
    <RadioContext.Provider value={{ value: currentValue, name, onChange: handleChange }}>
      <div className={classes} style={style} {...props}>
        {children}
      </div>
    </RadioContext.Provider>
  );
}

/**
 * @param {{ children: React.ReactNode, value: any, disabled?: boolean, className?: string, style: Record<string, any> }} props - Component props.
 * @returns {JSX.Element}
 */
export function Radio({
  children,
  value,
  disabled = false,
  className = '',
  style,
  checked: checkedProp,
  name: nameProp,
  onChange: onChangeProp,
  ...props
}) {
  const context = useContext(RadioContext);
  const checked = context ? context.value === value : checkedProp;
  const name = context?.name || nameProp;

  const handleChange = e => {
    if (context) {
      context.onChange(value, e);
    }
    onChangeProp?.(value, e);
  };

  const classes = ['px-radio', disabled && 'px-radio-disabled', className]
    .filter(Boolean)
    .join(' ');

  return (
    <label className={classes} style={style}>
      <input
        type="radio"
        className="px-radio-input"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={handleChange}
        {...props}
      />
      <span className="px-radio-control" />
      {children && <span className="px-radio-label">{children}</span>}
    </label>
  );
}

RadioGroup.propTypes = {
  children: PropTypes.node,
  value: PropTypes.any,
  defaultValue: PropTypes.any,
  name: PropTypes.string,
  inline: PropTypes.bool,
  className: PropTypes.string,
  onChange: PropTypes.func,
  style: PropTypes.object,
};

Radio.propTypes = {
  children: PropTypes.node,
  value: PropTypes.any,
  name: PropTypes.string,
  disabled: PropTypes.bool,
  checked: PropTypes.bool,
  className: PropTypes.string,
  onChange: PropTypes.func,
  style: PropTypes.object,
};
