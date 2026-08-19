import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationService } from '../../services/notification.service.js';
import { useAuthStore } from '../../stores/authStore.js';

// Unread count + dropdown live in this single component so we can keep the
// poll → badge → dropdown wiring local. Polling cadence is 30 s per spec.
export default function NotificationBell() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const unreadQ = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: notificationService.unreadCount,
    enabled: isAuthenticated,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });

  // Close on outside click. Same pattern UserMenu uses.
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  if (!isAuthenticated) return null;

  const count = unreadQ.data || 0;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative grid h-9 w-9 place-items-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-navy"
        aria-label={`Notifications (${count} unread)`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Notifications"
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {count > 0 && (
          <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && <NotificationDropdown onClose={() => setOpen(false)} />}
    </div>
  );
}

function NotificationDropdown({ onClose }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const listQ = useQuery({
    queryKey: ['notifications', 'list', 'dropdown'],
    queryFn: () => notificationService.list({ page: 1, limit: 10 }),
  });

  const markRead = useMutation({
    mutationFn: (id) => notificationService.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAll = useMutation({
    mutationFn: () => notificationService.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const onItemClick = (n) => {
    if (!n.isRead) markRead.mutate(n._id);
    onClose();
    if (n.link) navigate(n.link);
  };

  const items = listQ.data?.items || [];

  return (
    <div
      role="menu"
      className="absolute right-0 z-20 mt-2 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
    >
      <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
        <button
          type="button"
          onClick={() => markAll.mutate()}
          disabled={markAll.isPending || items.every((n) => n.isRead)}
          className="text-xs font-medium text-navy hover:underline disabled:cursor-not-allowed disabled:opacity-50"
        >
          Mark all read
        </button>
      </header>

      <div className="max-h-[60vh] overflow-y-auto">
        {listQ.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">
            No notifications yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((n) => (
              <li key={n._id}>
                <NotificationRow notification={n} onClick={() => onItemClick(n)} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-center">
        <Link
          to="/notifications"
          onClick={onClose}
          className="text-xs font-medium text-navy hover:underline"
        >
          View all
        </Link>
      </footer>
    </div>
  );
}

// Type → emoji icon. Anything else falls back to a generic bell.
const ICONS = {
  order_paid: '📦',
  new_order: '📦',
  new_order_cod: '💰',
  payment_failed: '⚠️',
  order_status: '📦',
  order_status_changed: '📦',
  order_cancelled_by_buyer: '✖️',
  refund_issued: '💰',
};

function iconFor(type) {
  return ICONS[type] || '🔔';
}

function NotificationRow({ notification, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 ${
        notification.isRead ? '' : 'bg-blue-50/40'
      }`}
    >
      <span className="text-lg leading-none" aria-hidden="true">
        {iconFor(notification.type)}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`truncate text-sm ${
            notification.isRead ? 'font-normal text-slate-700' : 'font-semibold text-slate-900'
          }`}
        >
          {notification.title}
        </p>
        {notification.body && (
          <p className="truncate text-xs text-slate-500">{notification.body}</p>
        )}
        <p className="mt-0.5 text-[11px] text-slate-400">
          {relativeTime(notification.createdAt)}
        </p>
      </div>
      {!notification.isRead && (
        <span className="mt-1 h-2 w-2 flex-none rounded-full bg-rose-500" aria-hidden="true" />
      )}
    </button>
  );
}

function relativeTime(d) {
  if (!d) return '';
  const ms = Date.now() - new Date(d).getTime();
  const sec = Math.round(ms / 1000);
  if (sec < 60) return 'just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Re-export so the full /notifications page can reuse the same row.
export { NotificationRow, iconFor, relativeTime };
