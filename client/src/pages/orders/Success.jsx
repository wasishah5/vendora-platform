import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { orderService } from '../../services/order.service.js';
import { formatPrice } from '../../utils/format.js';
import EmptyState from '../../components/storefront/EmptyState.jsx';

const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 10_000;

// Two entry points:
//   1. Stripe redirects buyers here with `payment_intent`,
//      `payment_intent_client_secret`, and `redirect_status` query params.
//      The webhook confirms the orders asynchronously, so we poll
//      /orders/by-payment-intent until at least one order moves to
//      paid/processing, or 10 s elapses.
//   2. The COD path lands here with `?orderIds=id1,id2`. There's no
//      webhook involved — the orders are already 'confirmed' in the DB —
//      so we fetch them directly via /orders/:id and skip polling.
export default function OrdersSuccessPage() {
  const [params] = useSearchParams();
  const paymentIntentId = params.get('payment_intent');
  const redirectStatus = params.get('redirect_status');
  const orderIdsParam = params.get('orderIds');

  const [orders, setOrders] = useState(null); // null = loading; [] = no rows yet
  const [stillPending, setStillPending] = useState(false);
  const [error, setError] = useState(null);
  const stoppedRef = useRef(false);

  useEffect(() => {
    // ---- COD direct-fetch path ----
    if (orderIdsParam) {
      const ids = orderIdsParam.split(',').map((s) => s.trim()).filter(Boolean);
      if (ids.length === 0) {
        setError('No order ids in URL');
        return undefined;
      }
      Promise.all(ids.map((id) => orderService.getMine(id)))
        .then((items) => setOrders(items))
        .catch((err) =>
          setError(err?.response?.data?.error || 'Could not load your orders'),
        );
      return undefined;
    }

    // ---- Stripe poll path ----
    if (!paymentIntentId) {
      setError('Missing payment_intent in URL');
      return undefined;
    }
    if (redirectStatus && redirectStatus !== 'succeeded') {
      // Stripe couldn't finalize the payment client-side. Send to /orders/failed.
      window.location.replace(`/orders/failed?payment_intent=${encodeURIComponent(paymentIntentId)}`);
      return undefined;
    }

    stoppedRef.current = false;
    const start = Date.now();

    const poll = async () => {
      if (stoppedRef.current) return;
      try {
        const items = await orderService.listByPaymentIntent(paymentIntentId);
        if (stoppedRef.current) return;
        const hasPaid = items.some(
          (o) => o.status === 'paid' || o.status === 'processing',
        );
        if (hasPaid) {
          setOrders(items);
          return;
        }
        if (Date.now() - start >= POLL_TIMEOUT_MS) {
          setOrders(items);
          setStillPending(true);
          return;
        }
        setTimeout(poll, POLL_INTERVAL_MS);
      } catch (err) {
        if (stoppedRef.current) return;
        if (Date.now() - start >= POLL_TIMEOUT_MS) {
          setError(err?.response?.data?.error || 'Could not load your orders');
          return;
        }
        setTimeout(poll, POLL_INTERVAL_MS);
      }
    };

    poll();
    return () => {
      stoppedRef.current = true;
    };
  }, [paymentIntentId, redirectStatus, orderIdsParam]);

  if (error) {
    return (
      <div className="container py-12">
        <EmptyState
          icon="search"
          title="We couldn't find your order"
          description={error}
          action={
            <Link
              to="/orders"
              className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
            >
              View My Orders
            </Link>
          }
        />
      </div>
    );
  }

  if (orders === null) {
    return (
      <div className="container py-16 text-center">
        <div className="mx-auto h-12 w-12 animate-pulse rounded-full bg-slate-200" />
        <p className="mt-4 text-sm text-slate-500">Confirming your payment…</p>
      </div>
    );
  }

  const grandTotal = orders.reduce((s, o) => s + o.total, 0);
  const isCod = orders.every((o) => o.paymentMethod === 'cod');

  return (
    <div className="container py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-2 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-600">
            <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-2xl font-semibold text-navy">
            {isCod
              ? 'Order placed!'
              : stillPending
                ? 'Payment received'
                : 'Thank you for your order!'}
          </h1>
          <p className="text-sm text-slate-600">
            {isCod
              ? 'Your Cash-on-Delivery order is confirmed. Pay in cash when your package arrives.'
              : stillPending
                ? 'Your payment is being processed. Check your orders page in a few moments.'
                : 'We’ve emailed you a confirmation. Each vendor will ship their items separately.'}
          </p>
        </header>

        {orders.length > 0 ? (
          <div className="space-y-4">
            {orders.map((o) => (
              <OrderSuccessCard key={o._id} order={o} />
            ))}
            <div className="flex items-center justify-between rounded-md bg-slate-50 px-4 py-3 text-sm">
              <span className="text-slate-600">Grand total</span>
              <span className="text-base font-semibold text-slate-900">
                {formatPrice(grandTotal)}
              </span>
            </div>
          </div>
        ) : (
          <p className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-800">
            We received your payment but the orders haven&apos;t finished syncing yet.
            Refresh in a moment, or check My Orders.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/orders"
            className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
          >
            View My Orders
          </Link>
          <Link
            to="/products"
            className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Continue shopping
          </Link>
        </div>
      </div>
    </div>
  );
}

function OrderSuccessCard({ order }) {
  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Order</p>
          <p className="text-sm font-semibold text-slate-900">{order.orderNumber}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">Sold by</p>
          <p className="text-sm font-medium text-slate-700">
            {order.vendor?.shopName || 'Vendor'}
          </p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            order.status === 'paid' || order.status === 'confirmed'
              ? 'bg-emerald-50 text-emerald-700'
              : order.status === 'processing'
                ? 'bg-blue-50 text-blue-700'
                : 'bg-amber-50 text-amber-700'
          }`}
        >
          {order.status.replace('_', ' ')}
          {order.paymentMethod === 'cod' ? ' · COD' : ''}
        </span>
      </header>
      <ul className="space-y-2 py-3">
        {order.items.map((it, idx) => (
          <li key={idx} className="flex items-center gap-3 text-sm">
            <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded bg-slate-100">
              {it.image ? <img src={it.image} alt="" className="h-full w-full object-cover" /> : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-slate-800">{it.name}</p>
              <p className="text-xs text-slate-500">Qty {it.qty}</p>
            </div>
            <span className="text-sm font-medium text-slate-900">
              {formatPrice(it.price * it.qty)}
            </span>
          </li>
        ))}
      </ul>
      <footer className="grid grid-cols-2 gap-1 border-t border-slate-100 pt-3 text-xs">
        <span className="text-slate-500">Subtotal</span>
        <span className="text-right text-slate-700">{formatPrice(order.subtotal)}</span>
        <span className="text-slate-500">Shipping</span>
        <span className="text-right text-slate-700">{formatPrice(order.shippingFee)}</span>
        <span className="font-semibold text-slate-900">Order total</span>
        <span className="text-right font-semibold text-slate-900">{formatPrice(order.total)}</span>
      </footer>
    </article>
  );
}
