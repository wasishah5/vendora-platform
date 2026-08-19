import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../../services/admin.service.js';
import StatusBadge from '../../components/orders/StatusBadge.jsx';
import StatusTimeline from '../../components/orders/StatusTimeline.jsx';
import { formatPrice } from '../../utils/format.js';

function fmtDateTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export default function AdminOrderDetail() {
  const { id } = useParams();
  const { data: order, isLoading, error } = useQuery({
    queryKey: ['admin', 'orders', id],
    queryFn: () => adminService.getOrder(id),
  });

  if (isLoading) return <div className="h-32 animate-pulse rounded-lg bg-slate-100" />;
  if (error || !order) {
    return (
      <div>
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">Couldn&apos;t load order.</p>
        <Link to="/admin/orders" className="mt-3 inline-block text-sm text-navy hover:underline">Back to orders</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/admin/orders" className="text-xs text-navy hover:underline">← All orders</Link>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold text-navy">
            {order.orderNumber}
            <StatusBadge status={order.status} />
          </h1>
          <p className="text-sm text-slate-500">Placed {fmtDateTime(order.createdAt)}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">Total</p>
          <p className="text-2xl font-bold text-slate-900">{formatPrice(order.total)}</p>
        </div>
      </header>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Order status</h2>
        <StatusTimeline
          currentStatus={order.status}
          statusHistory={order.statusHistory}
          paymentMethod={order.paymentMethod}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <ItemsCard order={order} />
          <ShippingCard address={order.shippingAddress} />
          <PaymentCard order={order} />
          {order.trackingNumber && (
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="mb-2 text-base font-semibold text-slate-900">Tracking</h2>
              <code className="font-mono text-sm text-slate-900">{order.trackingNumber}</code>
            </section>
          )}
          <HistoryCard history={order.statusHistory} />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <BuyerCard buyer={order.buyer} />
          <VendorCard vendor={order.vendor} />
        </aside>
      </div>
    </div>
  );
}

function ItemsCard({ order }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-base font-semibold text-slate-900">Items</h2>
      <ul className="divide-y divide-slate-100">
        {order.items.map((it, i) => (
          <li key={`${it.productId}-${i}`} className="flex items-center gap-4 py-3">
            <div className="h-14 w-14 flex-none overflow-hidden rounded bg-slate-100">
              {it.image ? <img src={it.image} alt="" className="h-full w-full object-cover" /> : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900">{it.name}</p>
              <p className="text-xs text-slate-500">{formatPrice(it.price)} × {it.qty}</p>
            </div>
            <span className="text-sm font-semibold text-slate-900">{formatPrice(it.price * it.qty)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
        <Row label="Subtotal" value={formatPrice(order.subtotal)} />
        <Row label="Shipping" value={formatPrice(order.shippingFee)} />
        <Row label="Total" value={formatPrice(order.total)} bold />
      </dl>
    </section>
  );
}

function Row({ label, value, bold }) {
  return (
    <div className="flex items-center justify-between">
      <dt className={bold ? 'font-semibold text-slate-900' : 'text-slate-600'}>{label}</dt>
      <dd className={bold ? 'font-bold text-slate-900' : 'text-slate-900'}>{value}</dd>
    </div>
  );
}

function ShippingCard({ address }) {
  if (!address) return null;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-base font-semibold text-slate-900">Shipping address</h2>
      <p className="text-sm text-slate-700">{address.fullName}</p>
      <p className="text-sm text-slate-600">{address.line1}{address.line2 ? `, ${address.line2}` : ''}</p>
      <p className="text-sm text-slate-600">{address.city}, {address.province} {address.postalCode}</p>
      <p className="text-sm text-slate-600">{address.country}</p>
      <p className="mt-1 text-xs text-slate-500">{address.phone}</p>
    </section>
  );
}

function PaymentCard({ order }) {
  const isCod = order.paymentMethod === 'cod';
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-base font-semibold text-slate-900">Payment</h2>
      <dl className="grid grid-cols-2 gap-y-1 text-sm">
        <dt className="text-slate-500">Method</dt>
        <dd className="text-slate-900">{isCod ? 'Cash on Delivery' : 'Card payment (Stripe)'}</dd>
        <dt className="text-slate-500">Status</dt><dd className="capitalize text-slate-900">{order.paymentStatus}</dd>
        {order.paymentIntentId && (
          <>
            <dt className="text-slate-500">PaymentIntent</dt>
            <dd className="font-mono text-xs text-slate-700">{order.paymentIntentId}</dd>
          </>
        )}
        {order.refundId && (
          <>
            <dt className="text-slate-500">Refund</dt>
            <dd className="font-mono text-xs text-slate-700">{order.refundId}</dd>
          </>
        )}
        {order.cancellationReason && (
          <>
            <dt className="text-slate-500">Cancel reason</dt>
            <dd className="text-slate-900">{order.cancellationReason}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

function HistoryCard({ history }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-base font-semibold text-slate-900">Status history</h2>
      <ul className="space-y-2">
        {history.map((h, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2">
              <StatusBadge status={h.status} />
              {h.note && <span className="text-xs text-slate-600">{h.note}</span>}
            </div>
            <span className="text-xs text-slate-500">{fmtDateTime(h.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BuyerCard({ buyer }) {
  if (!buyer) return null;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-2 text-base font-semibold text-slate-900">Buyer</h2>
      <p className="text-sm text-slate-700">{buyer.name}</p>
      <p className="text-sm">
        <a href={`mailto:${buyer.email}`} className="text-navy hover:underline">{buyer.email}</a>
      </p>
      <Link to={`/admin/users?q=${encodeURIComponent(buyer.email)}`} className="mt-2 inline-block text-xs font-medium text-navy hover:underline">
        Find in users →
      </Link>
    </section>
  );
}

function VendorCard({ vendor }) {
  if (!vendor) return null;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-2 text-base font-semibold text-slate-900">Vendor</h2>
      <div className="flex items-center gap-3">
        {vendor.logo?.url ? (
          <img src={vendor.logo.url} alt="" className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <div className="grid h-10 w-10 place-items-center rounded-full bg-slate-200 text-xs text-slate-600">
            {vendor.shopName?.[0] || '?'}
          </div>
        )}
        <div>
          <p className="text-sm font-medium text-slate-900">{vendor.shopName}</p>
          <Link to={`/shops/${vendor.slug}`} className="text-xs font-medium text-navy hover:underline">
            Visit shop →
          </Link>
        </div>
      </div>
    </section>
  );
}
