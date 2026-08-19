import { useId } from 'react';

// Generic label/input/error wrapper. Pass children when you need anything
// beyond a plain <input> (e.g. a textarea, select, or a custom control).
export function FormField({ label, error, hint, htmlFor, children, className = '' }) {
  const reactId = useId();
  const id = htmlFor ?? reactId;
  const describedBy = error
    ? `${id}-error`
    : hint
      ? `${id}-hint`
      : undefined;

  return (
    <div className={`space-y-1 ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
      )}
      {typeof children === 'function'
        ? children({ id, 'aria-invalid': Boolean(error) || undefined, 'aria-describedby': describedBy })
        : children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export default FormField;
