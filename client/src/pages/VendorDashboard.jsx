import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '../components/ui/Input.jsx';
import { Button } from '../components/ui/Button.jsx';
import { vendorService } from '../services/vendor.service.js';
import { vendorOrderService } from '../services/vendor.order.service.js';
import StatusBadge from '../components/orders/StatusBadge.jsx';
import { formatPrice } from '../utils/format.js';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = /^image\/(jpeg|png|webp)$/;

const fileSchema = z
  .custom((v) => v instanceof FileList && v.length === 1, {
    message: 'Please select an image',
  })
  .refine((f) => f[0].size <= MAX_BYTES, 'Max 5 MB')
  .refine((f) => ALLOWED.test(f[0].type), 'Must be JPEG, PNG, or WebP');

const applySchema = z.object({
  shopName: z.string().trim().min(2, 'At least 2 characters').max(120),
  description: z
    .string()
    .trim()
    .min(20, 'Tell buyers about your shop (at least 20 characters)')
    .max(2000),
  nicNumber: z.string().trim().min(5, 'Required').max(50),
  logo: fileSchema,
  nicImage: fileSchema,
});

export default function VendorDashboard() {
  const { data: vendor, isLoading, error } = useQuery({
    queryKey: ['vendor', 'me'],
    queryFn: vendorService.me,
  });

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading…</p>;
  }
  if (error) {
    return (
      <p className="text-sm text-red-600">
        Couldn’t load your vendor profile. Try again in a moment.
      </p>
    );
  }
  if (!vendor) return <ApplyState />;

  switch (vendor.status) {
    case 'pending':
      return <PendingState vendor={vendor} />;
    case 'rejected':
      return <RejectedState vendor={vendor} />;
    case 'suspended':
      return <SuspendedState vendor={vendor} />;
    case 'approved':
      return <ApprovedState vendor={vendor} />;
    default:
      return <ApplyState />;
  }
}

function StateCard({ tone = 'slate', title, children }) {
  const tones = {
    slate: 'border-slate-200 bg-white',
    amber: 'border-amber-200 bg-amber-50',
    red: 'border-red-200 bg-red-50',
    green: 'border-green-200 bg-green-50',
  };
  return (
    <section className={`rounded-lg border ${tones[tone]} p-6`}>
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <div className="mt-2 text-sm text-slate-700">{children}</div>
    </section>
  );
}

function PendingState({ vendor }) {
  return (
    <div className="space-y-6">
      <Header subtitle="Under review" />
      <StateCard tone="amber" title="Your application is under review">
        <p>
          Thanks for applying! An admin will review <strong>{vendor.shopName}</strong>{' '}
          shortly. You’ll be able to add products as soon as you’re approved.
        </p>
      </StateCard>
      <VendorSummary vendor={vendor} />
    </div>
  );
}

function RejectedState({ vendor }) {
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="space-y-6">
      <Header subtitle="Application rejected" />
      <StateCard tone="red" title="Your application was rejected">
        <p className="mb-3">{vendor.rejectionReason || 'Please review the application details and try again.'}</p>
        {!showForm && (
          <Button onClick={() => setShowForm(true)}>Re-apply</Button>
        )}
      </StateCard>
      {showForm && (
        <ApplyForm
          defaults={{
            shopName: vendor.shopName,
            description: vendor.description,
            nicNumber: vendor.nicNumber,
          }}
        />
      )}
    </div>
  );
}

function SuspendedState({ vendor }) {
  return (
    <div className="space-y-6">
      <Header subtitle="Suspended" />
      <StateCard tone="red" title={`${vendor.shopName} is currently suspended`}>
        <p>
          Your shop is suspended. Contact support to discuss reinstatement.
        </p>
      </StateCard>
    </div>
  );
}

function ApprovedState({ vendor }) {
  return (
    <div className="space-y-6">
      <Header subtitle={`Welcome back to ${vendor.shopName}`} />
      <StatsGrid />
      <RecentOrdersPanel />
    </div>
  );
}

function StatsGrid() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['vendor', 'stats'],
    queryFn: vendorOrderService.stats,
    staleTime: 30_000,
  });

  if (error) {
    return (
      <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
        Couldn&apos;t load dashboard stats.
      </p>
    );
  }

  // Skeleton uses the same grid so the page layout doesn't jump on load.
  const stats = isLoading
    ? Array.from({ length: 4 }).map(() => null)
    : [
        {
          label: 'Total Orders',
          value: data.ordersTotal.toLocaleString(),
          href: '/vendor/orders',
        },
        {
          label: 'Pending Fulfillment',
          value: data.ordersPending.toLocaleString(),
          // Click-through honors the filter chip group on /vendor/orders.
          href: '/vendor/orders?status=paid&status=processing',
        },
        {
          label: 'Revenue (30 days)',
          value: formatPrice(data.revenue30d),
          href: '/vendor/orders',
        },
        {
          label: 'Active Products',
          value: data.productsActive.toLocaleString(),
          href: '/vendor/products?status=active',
        },
      ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((s, i) =>
        s ? (
          <Link
            key={s.label}
            to={s.href}
            className="block rounded-lg border border-slate-200 bg-white p-4 transition hover:border-navy hover:shadow-sm"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {s.label}
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{s.value}</p>
          </Link>
        ) : (
          <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-100" />
        ),
      )}
    </div>
  );
}

function RecentOrdersPanel() {
  const { data, isLoading } = useQuery({
    queryKey: ['vendor', 'orders', 'recent'],
    queryFn: () => vendorOrderService.list({ page: 1, limit: 5, sort: 'newest' }),
  });

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="text-base font-semibold text-slate-900">Recent orders</h2>
        <Link to="/vendor/orders" className="text-xs font-medium text-navy hover:underline">
          View all →
        </Link>
      </header>
      {isLoading ? (
        <div className="space-y-2 p-5">
          <div className="h-10 animate-pulse rounded bg-slate-100" />
          <div className="h-10 animate-pulse rounded bg-slate-100" />
          <div className="h-10 animate-pulse rounded bg-slate-100" />
        </div>
      ) : data?.items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">No orders yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.items.map((o) => (
            <li key={o._id}>
              <Link
                to={`/vendor/orders/${o._id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <span className="font-medium text-navy">{o.orderNumber}</span>
                  <StatusBadge status={o.status} />
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-slate-600">{o.buyer?.name || ''}</span>
                  <span className="font-semibold text-slate-900">
                    {formatPrice(o.total)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ApplyState() {
  return (
    <div className="space-y-6">
      <Header subtitle="Apply to become a vendor" />
      <p className="text-sm text-slate-600">
        Tell us about your shop. An admin will review your application and verify
        your NIC before you can list products.
      </p>
      <ApplyForm />
    </div>
  );
}

function Header({ subtitle }) {
  return (
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold text-navy">Vendor dashboard</h1>
      <p className="text-sm text-slate-500">{subtitle}</p>
    </header>
  );
}

function VendorSummary({ vendor }) {
  return (
    <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-6 sm:grid-cols-2">
      <div className="space-y-1">
        <Label>Shop name</Label>
        <p className="text-sm text-slate-700">{vendor.shopName}</p>
      </div>
      <div className="space-y-1">
        <Label>Slug</Label>
        <p className="text-sm text-slate-700">{vendor.slug}</p>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label>Description</Label>
        <p className="text-sm text-slate-700">{vendor.description}</p>
      </div>
      <div className="space-y-1">
        <Label>Logo</Label>
        <img
          src={vendor.logo?.url}
          alt="Shop logo"
          className="h-20 w-20 rounded border border-slate-200 object-cover"
        />
      </div>
      <div className="space-y-1">
        <Label>NIC</Label>
        <p className="text-sm text-slate-700">{vendor.nicNumber}</p>
      </div>
    </section>
  );
}

function Label({ children }) {
  return <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{children}</p>;
}

function ApplyForm({ defaults = {} }) {
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(applySchema),
    defaultValues: defaults,
  });

  const logoFiles = watch('logo');
  const nicFiles = watch('nicImage');

  const onSubmit = async (values) => {
    setSubmitError(null);
    try {
      await vendorService.apply({
        shopName: values.shopName,
        description: values.description,
        nicNumber: values.nicNumber,
        logo: values.logo[0],
        nicImage: values.nicImage[0],
      });
      queryClient.invalidateQueries({ queryKey: ['vendor', 'me'] });
    } catch (err) {
      const apiErr = err.response?.data;
      const detail = apiErr?.details?.[0]?.message;
      setSubmitError(detail || apiErr?.error || 'Submission failed');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
      <Input
        label="Shop name"
        {...register('shopName')}
        error={errors.shopName?.message}
      />

      <div className="space-y-1">
        <label htmlFor="description" className="block text-sm font-medium text-slate-700">
          Description
        </label>
        <textarea
          id="description"
          rows={4}
          {...register('description')}
          aria-invalid={Boolean(errors.description) || undefined}
          className={`block w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30 ${
            errors.description ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : 'border-slate-300'
          }`}
        />
        {errors.description && (
          <p className="text-xs text-red-600">{errors.description.message}</p>
        )}
      </div>

      <Input
        label="NIC number"
        {...register('nicNumber')}
        error={errors.nicNumber?.message}
        hint="The number printed on your national ID card"
      />

      <FileField
        label="Shop logo"
        files={logoFiles}
        error={errors.logo?.message}
        registration={register('logo')}
      />
      <FileField
        label="NIC photo"
        files={nicFiles}
        error={errors.nicImage?.message}
        registration={register('nicImage')}
      />

      {submitError && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{submitError}</p>
      )}

      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Submitting…' : 'Submit application'}
      </Button>
    </form>
  );
}

function FileField({ label, files, error, registration }) {
  const file = files?.[0];
  const previewUrl = file ? URL.createObjectURL(file) : null;

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-slate-700">{label}</label>
      <div className="flex items-center gap-4">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          {...registration}
          className="block text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-navy-800"
        />
        {previewUrl && (
          <img
            src={previewUrl}
            alt={`${label} preview`}
            className="h-16 w-16 rounded border border-slate-200 object-cover"
          />
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
