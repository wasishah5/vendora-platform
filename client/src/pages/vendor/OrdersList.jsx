import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { vendorOrderService } from '../../services/vendor.order.service.js';
import StatusBadge from '../../components/orders/StatusBadge.jsx';
import { formatPrice } from '../../utils/format.js';
import { Input } from '../../components/ui/Input.jsx';

const FILTERS = [
  { key: 'all', label: 'All', statuses: [] },
  { key: 'pending_fulfillment', label: 'Pending Fulfillment', statuses: ['paid', 'processing'] },
  { key: 'paid', label: 'Paid', statuses: ['paid'] },
  { key: 'processing', label: 'Processing', statuses: ['processing'] },
  { key: 'shipped', label: 'Shipped', statuses: ['shipped'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled', 'refunded'] },
];

function fmtDate(d) {
  return new Date(d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function OrdersList() {
  const [params, setParams] = useSearchParams();

  // Default filter is "Pending Fulfillment" — vendors usually open this page
  // to act on orders that need shipping attention. Honors ?status= overrides
  // from the dashboard's stat-card click-throughs.
  const initial = (() => {
    const fromUrl = params.getAll('status');
    if (fromUrl.length === 0) return new Set(['pending_fulfillment']);
    const matching = FILTERS.filter((f) =>
      f.statuses.length > 0 &&
      f.statuses.every((s) => fromUrl.includes(s)) &&
      fromUrl.every((s) => f.statuses.includes(s)),
    );
    if (matching.length) return new Set([matching[0].key]);
    // Custom URL → keep "all" active visually but actually pass through.
    return new Set(['all']);
  })();

  const [active, setActive] = useState(initial);
  const [search, setSearch] = useState(params.get('search') || '');
  const [sort, setSort] = useState(params.get('sort') || 'newest');
  const [page, setPage] = useState(1);

  const statuses = active.has('all')
    ? params.getAll('status') // pass through any URL-only filter
    : FILTERS.filter((f) => active.has(f.key)).flatMap((f) => f.statuses);

  // Sync the active selection back into the URL on change so dashboard
  // links and reloads behave consistently.
  useEffect(() => {
    const next = new URLSearchParams();
    statuses.forEach((s) => next.append('status', s));
    if (search) next.set('search', search);
    if (sort !== 'newest') next.set('sort', sort);
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, search, sort]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['vendor', 'orders', { page, statuses, search, sort }],
    queryFn: () =>
      vendorOrderService.list({ page, limit: 20, status: statuses, search, sort }),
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
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Orders</h1>
          <p className="text-sm text-slate-500">
            Manage incoming orders and update fulfillment status.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-500">Sort</label>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          >
            <option value="newest">Newest first</option>
            <option value="oldest_pending">Oldest first</option>
          </select>
        </div>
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

      <div className="max-w-md">
        <Input
          placeholder="Search by order number or buyer name"
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
        />
      </div>

      {error ? (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Couldn&apos;t load orders. Try again in a moment.
        </p>
      ) : isLoading ? (
        <div className="h-64 animate-pulse rounded-lg bg-slate-100" />
      ) : data?.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-sm text-slate-500">No orders match these filters.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <Th>Order</Th>
                <Th>Buyer</Th>
                <Th>Items</Th>
                <Th>Total</Th>
                <Th>Payment</Th>
                <Th>Status</Th>
                <Th>Placed</Th>
                <Th aria-label="actions" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((o) => (
                <tr key={o._id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      to={`/vendor/orders/${o._id}`}
                      className="font-medium text-navy hover:underline"
                    >
                      {o.orderNumber}
                    </Link>
                  </Td>
                  <Td className="text-slate-700">{o.buyer?.name || '—'}</Td>
                  <Td className="text-slate-700">
                    {o.items.reduce((s, it) => s + it.qty, 0)}
                  </Td>
                  <Td className="font-medium text-slate-900">{formatPrice(o.total)}</Td>
                  <Td>
                    {o.paymentMethod === 'cod' ? (
                      <span className="text-xs font-medium text-amber-800">💰 COD</span>
                    ) : (
                      <span className="text-xs text-slate-600">Card</span>
                    )}
                  </Td>
                  <Td>
                    <StatusBadge status={o.status} />
                  </Td>
                  <Td className="text-slate-600">{fmtDate(o.createdAt)}</Td>
                  <Td>
                    <Link
                      to={`/vendor/orders/${o._id}`}
                      className="text-xs font-medium text-navy hover:underline"
                    >
                      View
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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

function Th({ children, ...rest }) {
  return (
    <th className="px-4 py-3" {...rest}>
      {children}
    </th>
  );
}

function Td({ children, className = '', ...rest }) {
  return (
    <td className={`px-4 py-3 ${className}`} {...rest}>
      {children}
    </td>
  );
}
