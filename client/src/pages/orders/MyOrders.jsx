import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { orderService } from '../../services/order.service.js';
import OrderCard from '../../components/orders/OrderCard.jsx';
import EmptyState from '../../components/storefront/EmptyState.jsx';

const FILTERS = [
  { key: 'all', label: 'All', statuses: [] },
  { key: 'pending_payment', label: 'Pending', statuses: ['pending_payment'] },
  { key: 'paid', label: 'Paid', statuses: ['paid'] },
  { key: 'processing', label: 'Processing', statuses: ['processing'] },
  { key: 'shipped', label: 'Shipped', statuses: ['shipped'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled', 'refunded'] },
];

export default function MyOrders() {
  // Multi-select chips: persists which filter keys are active. "all" is a
  // special key that maps to [] (no filter); selecting any other clears it.
  const [active, setActive] = useState(new Set(['all']));
  const [page, setPage] = useState(1);

  const statuses = active.has('all')
    ? []
    : FILTERS.filter((f) => active.has(f.key)).flatMap((f) => f.statuses);

  const { data, isLoading, error } = useQuery({
    queryKey: ['orders', 'mine', { page, statuses }],
    queryFn: () => orderService.listMine({ page, limit: 20, status: statuses }),
    placeholderData: (prev) => prev,
  });

  const toggle = (key) => {
    setPage(1);
    setActive((prev) => {
      const next = new Set(prev);
      if (key === 'all') return new Set(['all']);
      next.delete('all');
      if (next.has(key)) next.delete(key);
      else next.add(key);
      if (next.size === 0) next.add('all');
      return next;
    });
  };

  return (
    <div className="container space-y-6 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-navy">My Orders</h1>
        <p className="text-sm text-slate-500">
          Track every order you&apos;ve placed across the marketplace.
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => toggle(f.key)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              active.has(f.key)
                ? 'border-navy bg-navy text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Couldn&apos;t load your orders. Try again in a moment.
        </p>
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : data?.items.length === 0 ? (
        <EmptyState
          icon="search"
          title={active.has('all') ? 'No orders yet' : 'No orders match this filter'}
          description={
            active.has('all')
              ? 'When you place an order, it shows up here.'
              : 'Try a different filter or clear them all.'
          }
          action={
            <Link
              to="/products"
              className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
            >
              Start shopping
            </Link>
          }
        />
      ) : (
        <>
          <div className="space-y-3">
            {data.items.map((o) => (
              <OrderCard key={o._id} order={o} detailHref={`/orders/${o._id}`} />
            ))}
          </div>
          {data.totalPages > 1 && (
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
        </>
      )}
    </div>
  );
}
