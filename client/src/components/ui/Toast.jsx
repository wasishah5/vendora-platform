import { useEffect } from 'react';
import { create } from 'zustand';

let nextId = 1;

const useToastStore = create((set) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId++;
    set((s) => ({ toasts: [...s.toasts, { id, ...toast }] }));
    return id;
  },
  remove: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

const push = (tone, message, opts = {}) =>
  useToastStore.getState().push({ tone, message, duration: opts.duration ?? 3500 });

export const toast = {
  success: (msg, opts) => push('success', msg, opts),
  error: (msg, opts) => push('error', msg, opts),
  info: (msg, opts) => push('info', msg, opts),
};

const tones = {
  success: 'border-green-300 bg-green-50 text-green-800',
  error: 'border-red-300 bg-red-50 text-red-800',
  info: 'border-slate-300 bg-white text-slate-800',
};

function ToastItem({ id, tone, message, duration }) {
  const remove = useToastStore((s) => s.remove);
  useEffect(() => {
    const t = setTimeout(() => remove(id), duration);
    return () => clearTimeout(t);
  }, [id, duration, remove]);

  return (
    <div
      role="status"
      className={`pointer-events-auto rounded-md border px-4 py-2 text-sm shadow-md ${tones[tone] || tones.info}`}
    >
      {message}
    </div>
  );
}

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <ToastItem key={t.id} {...t} />
      ))}
    </div>
  );
}

export default Toaster;
