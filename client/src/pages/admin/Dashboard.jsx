import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts';
import { adminService, adminVendors } from '../../services/admin.service.js';
import StatCard from '../../components/admin/StatCard.jsx';
import StatusBadge from '../../components/orders/StatusBadge.jsx';
import { formatPrice } from '../../utils/format.js';

function fmtDate(d) {
  return new Date(d).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function AdminDashboard() {
  const queryClient = useQueryClient();

  const statsQ = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: adminService.stats,
    staleTime: 30_000,
  });

  const recentOrdersQ = useQuery({
    queryKey: ['admin', 'orders', 'recent'],
    queryFn: () => adminService.listOrders({ page: 1, limit: 10 }),
    staleTime: 30_000,
  });

  const pendingVendorsQ = useQuery({
    queryKey: ['admin', 'vendors', 'pending', 'home'],
    queryFn: () => adminVendors.list({ status: 'pending', page: 1, pageSize: 5 }),
    staleTime: 30_000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin'] });
  };

  const stats = statsQ.data;

  // Recharts wants the simplest possible records — pre-shape so the JSX
  // stays readable below.
  const revenueData = useMemo(
    () =>
      (stats?.revenue.revenueByDay || []).map((d) => ({
        date: d.date.slice(5), // MM-DD on the axis
        revenue: d.revenue,
        orders: d.orderCount,
      })),
    [stats],
  );

  const orderStatusData = useMemo(() => {
    if (!stats) return [];
    const order = ['pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
    return order
      .map((k) => ({ status: k, count: stats.orders[k] || 0 }))
      .filter((d) => d.count > 0);
  }, [stats]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Dashboard</h1>
          <p className="text-xs text-slate-500">
            {statsQ.dataUpdatedAt
              ? `Last refreshed ${fmtDate(statsQ.dataUpdatedAt)}`
              : 'Loading…'}
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:border-navy hover:text-navy"
        >
          Refresh
        </button>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {!stats ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-slate-100" />
          ))
        ) : (
          <>
            <StatCard
              label="Total Users"
              value={stats.counts.users.total.toLocaleString()}
              subtitle={`${stats.counts.users.buyers} buyers · ${stats.counts.vendors.total} vendors`}
              href="/admin/users"
            />
            <StatCard
              label="Active Vendors"
              value={stats.counts.vendors.approved.toLocaleString()}
              subtitle={
                stats.counts.vendors.pending > 0
                  ? `${stats.counts.vendors.pending} pending approval`
                  : 'No pending approvals'
              }
              href={
                stats.counts.vendors.pending > 0
                  ? '/admin/vendors?status=pending'
                  : '/admin/vendors'
              }
            />
            <StatCard
              label="Total Orders"
              value={stats.orders.total.toLocaleString()}
              subtitle={`${(stats.orders.paid || 0) + (stats.orders.processing || 0)} need attention`}
              href="/admin/orders?status=paid&status=processing"
            />
            <StatCard
              label="Revenue (30 days)"
              value={formatPrice(stats.revenue.last30Days)}
              subtitle={`${formatPrice(stats.revenue.allTime)} all-time`}
              href="/admin/orders"
            />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Revenue — last 30 days</h2>
          {!stats ? (
            <div className="h-64 animate-pulse rounded bg-slate-100" />
          ) : revenueData.every((d) => d.revenue === 0) ? (
            <div className="grid h-64 place-items-center text-sm text-slate-400">
              No revenue in the last 30 days yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={revenueData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" fontSize={11} tick={{ fill: '#64748b' }} />
                <YAxis fontSize={11} tick={{ fill: '#64748b' }} />
                <Tooltip
                  formatter={(value, name) =>
                    name === 'revenue' ? formatPrice(value) : value
                  }
                  labelFormatter={(label) => `Day ${label}`}
                />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  stroke="#1e3a8a"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Orders by status</h2>
          {!stats ? (
            <div className="h-64 animate-pulse rounded bg-slate-100" />
          ) : orderStatusData.length === 0 ? (
            <div className="grid h-64 place-items-center text-sm text-slate-400">
              No orders yet.
            </div>
          ) : (
            // Horizontal bar reads better than a pie when there are 5–7
            // categories in the long tail.
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={orderStatusData} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" fontSize={11} tick={{ fill: '#64748b' }} allowDecimals={false} />
                <YAxis dataKey="status" type="category" fontSize={11} tick={{ fill: '#64748b' }} width={100} />
                <Tooltip />
                <Bar dataKey="count" fill="#1e3a8a" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <RecentOrdersPanel data={recentOrdersQ.data?.items || []} loading={recentOrdersQ.isLoading} />
        <PendingVendorsPanel data={pendingVendorsQ.data?.items || []} loading={pendingVendorsQ.isLoading} />
      </div>
    </div>
  );
}

function RecentOrdersPanel({ data, loading }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="text-base font-semibold text-slate-900">Recent orders</h2>
        <Link to="/admin/orders" className="text-xs font-medium text-navy hover:underline">
          View all →
        </Link>
      </header>
      {loading ? (
        <div className="space-y-2 p-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">No orders yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.slice(0, 10).map((o) => (
            <li key={o._id}>
              <Link
                to={`/admin/orders/${o._id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="font-medium text-navy">{o.orderNumber}</span>
                  <StatusBadge status={o.status} />
                </div>
                <div className="flex items-center gap-3">
                  <span className="hidden truncate text-slate-600 sm:inline">
                    {o.buyer?.name || ''}
                  </span>
                  <span className="font-semibold text-slate-900">{formatPrice(o.total)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PendingVendorsPanel({ data, loading }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="text-base font-semibold text-slate-900">Pending vendor approvals</h2>
        <Link to="/admin/vendors" className="text-xs font-medium text-navy hover:underline">
          Approve queue →
        </Link>
      </header>
      {loading ? (
        <div className="space-y-2 p-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">No vendors awaiting approval.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.map((v) => (
            <li key={v._id}>
              <Link
                to={`/admin/vendors/${v._id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  {v.logo?.url ? (
                    <img src={v.logo.url} alt="" className="h-8 w-8 rounded-full object-cover" />
                  ) : (
                    <div className="grid h-8 w-8 place-items-center rounded-full bg-slate-200 text-xs text-slate-600">
                      {v.shopName?.[0] || '?'}
                    </div>
                  )}
                  <span className="font-medium text-slate-900">{v.shopName}</span>
                </div>
                <span className="text-xs text-slate-500">Review</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
