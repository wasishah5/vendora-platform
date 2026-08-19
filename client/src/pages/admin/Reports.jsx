import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { adminService } from '../../services/admin.service.js';
import DateRangePicker from '../../components/admin/DateRangePicker.jsx';
import { formatPrice } from '../../utils/format.js';

const TABS = [
  { key: 'sales', label: 'Sales Over Time' },
  { key: 'products', label: 'Top Products' },
  { key: 'vendors', label: 'Top Vendors' },
];

function lastNDays(n) {
  const end = new Date();
  const start = new Date(end.getTime() - n * 24 * 60 * 60 * 1000);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export default function AdminReports() {
  const initial = lastNDays(30);
  const [range, setRange] = useState({ startDate: initial.start, endDate: initial.end });
  // The "applied" range is what the queries actually run on; users hit
  // Apply to commit. Avoids re-fetching on every keystroke in the date input.
  const [applied, setApplied] = useState(range);
  const [tab, setTab] = useState('sales');

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-navy">Reports</h1>
        <p className="text-sm text-slate-500">Sales, top products, top vendors.</p>
      </header>

      <DateRangePicker
        startDate={range.startDate}
        endDate={range.endDate}
        onChange={setRange}
        onApply={() => setApplied(range)}
      />

      <div className="border-b border-slate-200">
        <nav className="flex gap-6">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`-mb-px border-b-2 px-1 py-3 text-sm font-medium transition-colors ${
                tab === t.key ? 'border-navy text-navy' : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'sales' && <SalesTab range={applied} />}
      {tab === 'products' && <TopProductsTab range={applied} />}
      {tab === 'vendors' && <TopVendorsTab range={applied} />}
    </div>
  );
}

function SalesTab({ range }) {
  const [groupBy, setGroupBy] = useState('day');
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'reports', 'sales', { range, groupBy }],
    queryFn: () => adminService.reportsSales({ ...range, groupBy }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-medium text-slate-500">Group by</span>
        {['day', 'week', 'month'].map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroupBy(g)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              groupBy === g
                ? 'border-navy bg-navy text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            {g.charAt(0).toUpperCase() + g.slice(1)}
          </button>
        ))}
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        {error ? (
          <p className="text-sm text-rose-700">Couldn&apos;t load sales report.</p>
        ) : isLoading || !data ? (
          <div className="h-64 animate-pulse rounded bg-slate-100" />
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="period" fontSize={11} tick={{ fill: '#64748b' }} />
              <YAxis fontSize={11} tick={{ fill: '#64748b' }} />
              <Tooltip
                formatter={(value, name) =>
                  name === 'revenue' ? formatPrice(value) : value
                }
              />
              <Line type="monotone" dataKey="revenue" stroke="#1e3a8a" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </section>

      <SimpleTable
        loading={isLoading}
        rows={data || []}
        columns={[
          { key: 'period', label: 'Period' },
          { key: 'revenue', label: 'Revenue', render: (v) => formatPrice(v) },
          { key: 'orderCount', label: 'Orders' },
          { key: 'avgOrderValue', label: 'Avg order value', render: (v) => formatPrice(v) },
        ]}
      />
    </div>
  );
}

function TopProductsTab({ range }) {
  const [metric, setMetric] = useState('revenue');
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'reports', 'top-products', { range, metric }],
    queryFn: () => adminService.reportsTopProducts({ ...range, metric, limit: 10 }),
  });

  const chartData = useMemo(
    () =>
      (data || []).map((r) => ({
        name: r.productName,
        value: metric === 'units' ? r.totalUnits : r.totalRevenue,
      })),
    [data, metric],
  );

  return (
    <div className="space-y-4">
      <MetricToggle metric={metric} setMetric={setMetric} options={['revenue', 'units']} />

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        {error ? (
          <p className="text-sm text-rose-700">Couldn&apos;t load report.</p>
        ) : isLoading || !data ? (
          <div className="h-64 animate-pulse rounded bg-slate-100" />
        ) : data.length === 0 ? (
          <p className="text-sm text-slate-500">No product data in this range.</p>
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(260, 40 * chartData.length + 40)}>
            <BarChart data={chartData} layout="vertical" margin={{ left: 80 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" fontSize={11} tick={{ fill: '#64748b' }} />
              <YAxis dataKey="name" type="category" fontSize={11} tick={{ fill: '#64748b' }} width={140} />
              <Tooltip formatter={(v) => (metric === 'revenue' ? formatPrice(v) : v)} />
              <Bar dataKey="value" fill="#1e3a8a" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </section>

      <SimpleTable
        loading={isLoading}
        rows={data || []}
        columns={[
          { key: 'productName', label: 'Product' },
          { key: 'vendorName', label: 'Vendor' },
          { key: 'totalUnits', label: 'Units' },
          { key: 'totalRevenue', label: 'Revenue', render: (v) => formatPrice(v) },
        ]}
      />
    </div>
  );
}

function TopVendorsTab({ range }) {
  const [metric, setMetric] = useState('revenue');
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'reports', 'top-vendors', { range, metric }],
    queryFn: () => adminService.reportsTopVendors({ ...range, metric, limit: 10 }),
  });

  const chartData = useMemo(
    () =>
      (data || []).map((r) => ({
        name: r.vendorName,
        value: metric === 'orders' ? r.totalOrders : r.totalRevenue,
      })),
    [data, metric],
  );

  return (
    <div className="space-y-4">
      <MetricToggle metric={metric} setMetric={setMetric} options={['revenue', 'orders']} />

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        {error ? (
          <p className="text-sm text-rose-700">Couldn&apos;t load report.</p>
        ) : isLoading || !data ? (
          <div className="h-64 animate-pulse rounded bg-slate-100" />
        ) : data.length === 0 ? (
          <p className="text-sm text-slate-500">No vendor data in this range.</p>
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(260, 40 * chartData.length + 40)}>
            <BarChart data={chartData} layout="vertical" margin={{ left: 80 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" fontSize={11} tick={{ fill: '#64748b' }} />
              <YAxis dataKey="name" type="category" fontSize={11} tick={{ fill: '#64748b' }} width={140} />
              <Tooltip formatter={(v) => (metric === 'revenue' ? formatPrice(v) : v)} />
              <Bar dataKey="value" fill="#1e3a8a" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </section>

      <SimpleTable
        loading={isLoading}
        rows={data || []}
        columns={[
          { key: 'vendorName', label: 'Vendor' },
          { key: 'totalOrders', label: 'Orders' },
          { key: 'totalRevenue', label: 'Revenue', render: (v) => formatPrice(v) },
          { key: 'productsCount', label: 'Products' },
        ]}
      />
    </div>
  );
}

function MetricToggle({ metric, setMetric, options }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-xs font-medium text-slate-500">Metric</span>
      {options.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => setMetric(m)}
          className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
            metric === m
              ? 'border-navy bg-navy text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
          }`}
        >
          {m}
        </button>
      ))}
    </div>
  );
}

function SimpleTable({ loading, rows, columns }) {
  if (loading) return <div className="h-32 animate-pulse rounded-lg bg-slate-100" />;
  if (rows.length === 0) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className="px-4 py-3">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-slate-50">
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3 text-slate-700">
                  {c.render ? c.render(row[c.key]) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
