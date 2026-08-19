import { useState } from 'react';

const SIZE_CLASSES = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
};

export default function StarRating({
  value = 0,
  count,
  size = 'sm',
  interactive = false,
  onChange,
  showLabel = false,
}) {
  const [hover, setHover] = useState(0);
  const display = interactive && hover ? hover : value;
  const cls = SIZE_CLASSES[size] || SIZE_CLASSES.sm;

  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-flex" aria-label={`Rating: ${value.toFixed(1)} of 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            index={i}
            value={display}
            sizeCls={cls}
            interactive={interactive}
            onHover={interactive ? () => setHover(i) : undefined}
            onLeave={interactive ? () => setHover(0) : undefined}
            onClick={interactive ? () => onChange?.(i) : undefined}
          />
        ))}
      </span>
      {showLabel && value > 0 && (
        <span className="text-xs font-medium text-slate-700">{value.toFixed(1)}</span>
      )}
      {typeof count === 'number' && (
        <span className="text-xs text-slate-500">({count})</span>
      )}
    </span>
  );
}

function Star({ index, value, sizeCls, interactive, onHover, onLeave, onClick }) {
  // Clamped fill 0..1 so .5 stars render correctly.
  const fill = Math.max(0, Math.min(1, value - (index - 1)));
  const filledPct = Math.round(fill * 100);

  return (
    <button
      type={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : -1}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onFocus={onHover}
      onBlur={onLeave}
      onClick={onClick}
      className={`relative inline-block ${interactive ? 'cursor-pointer' : 'cursor-default'} bg-transparent p-0`}
      aria-label={interactive ? `Rate ${index} stars` : undefined}
    >
      {/* base (gray) star */}
      <StarSvg className={`${sizeCls} text-slate-300`} />
      {/* fill overlay clipped to fillPct width */}
      <span
        className="absolute inset-0 overflow-hidden"
        style={{ width: `${filledPct}%` }}
        aria-hidden="true"
      >
        <StarSvg className={`${sizeCls} text-amber-400`} />
      </span>
    </button>
  );
}

function StarSvg({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.366 2.446a1 1 0 00-.364 1.118l1.287 3.957c.3.922-.755 1.688-1.54 1.118L10 15.347l-3.367 2.444c-.784.57-1.838-.196-1.539-1.118l1.287-3.957a1 1 0 00-.364-1.118L2.652 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69l1.286-3.957z" />
    </svg>
  );
}
