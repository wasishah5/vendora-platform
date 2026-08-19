import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../../services/admin.service.js';
import { storefrontService } from '../../services/storefront.service.js';
import StatusBadge from '../../components/orders/StatusBadge.jsx';
import DateRangePicker from '../../components/admin/DateRangePicker.jsx';
import { formatPrice } from '../../utils/format.js';

const STATUS_OPTIONS = [
  'pending_payment',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
];

function fmtDate(d) {
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function AdminOrdersList() {
  const [params, setParams] = useSearchParams();

  const [statuses, setStatuses] = useState(() => params.getAll('status'));
  const [vendor, setVendor] = useState(params.get('vendor') || '');
  const [buyer, setBuyer] = useState(params.get('buyer') || '');
  const [paymentMethod, setPaymentMethod] = useState(params.get('paymentMethod') || '');
  const [range, setRange] = useState({
    startDate: params.get('startDate') || '',
    endDate: params.get('endDate') || '',
  });
  const [page, setPage] = useState(1);

  // Sync filters → URL so refresh / share-link keeps state.
  useEffect(() => {
    const next = new URLSearchParams();
    statuses.forEach((s) => next.append('status', s));
    if (vendor) next.set('vendor', vendor);
    if (buyer) next.set('buyer', buyer);
    if (paymentMethod) next.set('paymentMethod', paymentMethod);
    if (range.startDate) next.set('startDate', range.startDate);
    if (range.endDate) next.set('endDate', range.endDate);
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statuses, vendor, buyer, paymentMethod, range]);

  // Vendor dropdown — populated from approved vendors. Cheap one-shot
  // fetch; not worth its own admin endpoint.
  const vendorsQ = useQuery({
    queryKey: ['storefront', 'vendors-for-filter'],
    queryFn: () => storefrontService.listVendors({ limit: 100 }),
    staleTime: 5 * 60_000,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'orders', { statuses, vendor, buyer, paymentMethod, range, page }],
    queryFn: () =>
      adminService.listOrders({
        page,
        limit: 20,
        status: statuses,
        vendor: vendor || undefined,
        buyer: buyer || undefined,
        paymentMethod: paymentMethod || undefined,
        startDate: range.startDate || undefined,
        endDate: range.endDate || undefined,
      }),
    placeholderData: (prev) => prev,
  });

  const toggleStatus = (s) => {
    setPage(1);
    setStatuses((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-navy">Orders</h1>
        <p className="text-sm text-slate-500">All orders across every vendor.</p>
      </header>

      <div className="flex flex-wrap gap-2">
        {STATUS_OPTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => toggleStatus(s)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              statuses.includes(s)
                ? 'border-navy bg-navy text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            {s.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-500">Vendor</label>
          <select
            value={vendor}
            onChange={(e) => { setPage(1); setVendor(e.target.value); }}
            className="mt-1 h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          >
            <option value="">All vendors</option>
            {(vendorsQ.data?.items || []).map((v) => (
              <option key={v._id} value={v.slug}>{v.shopName}</option>
            ))}
          </select>
        </div>
        <div className="min-w-[220px] flex-1">
          <label className="block text-xs font-medium text-slate-500">Buyer search</label>
          <input
            type="search"
            value={buyer}
            onChange={(e) => { setPage(1); setBuyer(e.target.value); }}
            placeholder="Name or email"
            className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500">Payment</label>
          <select
            value={paymentMethod}
            onChange={(e) => { setPage(1); setPaymentMethod(e.target.value); }}
            className="mt-1 h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          >
            <option value="">All methods</option>
            <option value="stripe">Card (Stripe)</option>
            <option value="cod">Cash on Delivery</option>
          </select>
        </div>
        <DateRangePicker
          startDate={range.startDate}
          endDate={range.endDate}
          onChange={(next) => { setPage(1); setRange(next); }}
        />
      </div>

      {error ? (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Couldn&apos;t load orders.
        </p>
      ) : isLoading ? (
        <div className="h-64 animate-pulse rounded-lg bg-slate-100" />
      ) : data.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-sm text-slate-500">No orders match these filters.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Vendor</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Placed</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((o) => (
                <tr key={o._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link to={`/admin/orders/${o._id}`} className="font-medium text-navy hover:underline">
                      {o.orderNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{o.buyer?.name || '—'}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {o.vendor?.shopName ? (
                      <Link to={`/shops/${o.vendor.slug}`} className="hover:underline">
                        {o.vendor.shopName}
                      </Link>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    {o.paymentMethod === 'cod' ? (
                      <span className="text-xs font-medium text-amber-800">💰 COD</span>
                    ) : (
                      <span className="text-xs text-slate-600">Card</span>
                    )}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                  <td className="px-4 py-3 font-medium text-slate-900">{formatPrice(o.total)}</td>
                  <td className="px-4 py-3 text-slate-600">{fmtDate(o.createdAt)}</td>
                  <td className="px-4 py-3">
                    <Link to={`/admin/orders/${o._id}`} className="text-xs font-medium text-navy hover:underline">
                      View
                    </Link>
                  </td>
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
          <p className="text-xs text-slate-500">Page {data.page} of {data.totalPages}</p>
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
