import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// Lightweight modal — backdrop click + Escape close, focuses first focusable
// element on open, restores focus on close. Renders via portal to body so it
// escapes any transformed/clipping ancestors.
export function Modal({ open, onClose, title, children, footer, widthClass = 'max-w-md' }) {
  const dialogRef = useRef(null);
  const previouslyFocused = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    previouslyFocused.current = document.activeElement;

    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);

    // Focus first focusable in dialog
    const focusable = dialogRef.current?.querySelector(
      'input,select,textarea,button,[tabindex]:not([tabindex="-1"])',
    );
    focusable?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'modal-title' : undefined}
    >
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        className={`relative w-full ${widthClass} rounded-lg bg-white shadow-xl`}
      >
        {title && (
          <div className="border-b border-slate-200 px-5 py-3">
            <h2 id="modal-title" className="text-base font-semibold text-slate-900">
              {title}
            </h2>
          </div>
        )}
        <div className="px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default Modal;
