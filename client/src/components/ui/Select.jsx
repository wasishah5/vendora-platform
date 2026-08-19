import { forwardRef } from 'react';

// Styled native <select>. Keep it native so it stays accessible by default
// and plays nice with react-hook-form's `register`. Pass options as
// [{ value, label, disabled? }] OR drop <option> children directly.
export const Select = forwardRef(function Select(
  { options, placeholder, error, className = '', children, ...rest },
  ref,
) {
  const hasError = Boolean(error);
  return (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={`block w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30 ${
        hasError ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : 'border-slate-300'
      } ${className}`}
      {...rest}
    >
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options
        ? options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))
        : children}
    </select>
  );
});

export default Select;
