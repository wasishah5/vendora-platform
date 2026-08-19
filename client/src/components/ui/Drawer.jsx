import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const widthClassFor = (size) => {
  switch (size) {
    case 'sm':
      return 'w-full sm:max-w-sm';
    case 'lg':
      return 'w-full sm:max-w-lg';
    case 'xl':
      return 'w-full sm:max-w-xl';
    case 'md':
    default:
      return 'w-full sm:max-w-md';
  }
};

// Right- or left-side slide-in drawer with overlay, ESC-to-close, focus trap,
// click-outside-to-close, and a smooth transition. Renders via portal so it
// escapes any clipping/transformed ancestor.
export default function Drawer({
  open,
  onClose,
  side = 'right',
  size = 'md',
  title,
  children,
  footer,
  ariaLabel,
}) {
  const panelRef = useRef(null);
  const lastFocused = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    lastFocused.current = document.activeElement;

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      } else if (e.key === 'Tab') {
        // Trap focus inside the panel.
        const nodes = panelRef.current?.querySelectorAll(FOCUSABLE) || [];
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);

    // Focus first focusable inside panel — falls back to the panel itself.
    const focusable = panelRef.current?.querySelector(FOCUSABLE);
    (focusable || panelRef.current)?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      lastFocused.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const sideClasses =
    side === 'left'
      ? 'left-0 border-r animate-slide-in-left'
      : 'right-0 border-l animate-slide-in-right';

  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={ariaLabel || title}>
      <div
        className="absolute inset-0 bg-slate-900/40 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`absolute top-0 bottom-0 ${sideClasses} flex h-full ${widthClassFor(
          size,
        )} flex-col bg-white shadow-xl outline-none`}
      >
        {(title || onClose) && (
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            {title ? (
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Close"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <div className="border-t border-slate-200 bg-white px-4 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
