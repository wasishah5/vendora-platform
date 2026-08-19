import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationService } from '../services/notification.service.js';
import { NotificationRow } from '../components/notifications/NotificationBell.jsx';
import { Button } from '../components/ui/Button.jsx';
import { toast } from '../components/ui/Toast.jsx';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'read', label: 'Read' },
];

export default function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);

  const listQ = useQuery({
    queryKey: ['notifications', 'list', 'page', { filter, page }],
    queryFn: () => notificationService.list({ page, limit: 20, filter }),
    placeholderData: (prev) => prev,
  });

  const markRead = useMutation({
    mutationFn: (id) => notificationService.markRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAll = useMutation({
    mutationFn: () => notificationService.markAllRead(),
    onSuccess: ({ modified }) => {
      toast.success(`${modified} marked as read`);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const remove = useMutation({
    mutationFn: (id) => notificationService.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const onClickRow = (n) => {
    if (!n.isRead) markRead.mutate(n._id);
    if (n.link) navigate(n.link);
  };

  const data = listQ.data;

  return (
    <div className="container space-y-5 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Notifications</h1>
          <p className="text-sm text-slate-500">
            Order events, refunds, and platform alerts.
            {data ? ` ${data.unreadCount} unread.` : ''}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => markAll.mutate()}
          disabled={markAll.isPending || (data?.unreadCount ?? 0) === 0}
        >
          Mark all as read
        </Button>
      </header>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => {
              setPage(1);
              setFilter(f.key);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              filter === f.key
                ? 'border-navy bg-navy text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {listQ.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-sm text-slate-500">
            {filter === 'unread'
              ? 'You’re all caught up.'
              : filter === 'read'
                ? 'No read notifications yet.'
                : 'No notifications yet.'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {data.items.map((n) => (
            <li key={n._id} className="flex items-stretch">
              <div className="flex-1">
                <NotificationRow notification={n} onClick={() => onClickRow(n)} />
              </div>
              <button
                type="button"
                onClick={() => remove.mutate(n._id)}
                className="px-3 text-xs font-medium text-slate-400 hover:text-rose-600"
                aria-label="Delete notification"
                title="Delete"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      {data?.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <p className="text-xs text-slate-500">
            Page {data.page} of {data.totalPages}
          </p>
          <button
            type="button"
            disabled={page >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
