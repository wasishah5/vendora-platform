import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { orderService } from '../../services/order.service.js';
import { cartService } from '../../services/cart.service.js';
import { chatService } from '../../services/chat.service.js';
import { reviewService } from '../../services/review.service.js';
import ReviewModal from '../../components/reviews/ReviewModal.jsx';
import StatusBadge from '../../components/orders/StatusBadge.jsx';
import StatusTimeline from '../../components/orders/StatusTimeline.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { toast } from '../../components/ui/Toast.jsx';
import { formatPrice } from '../../utils/format.js';

const CANCELLABLE = new Set(['paid', 'processing']);

function fmtDateTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function OrderDetail() {
  const { id } = useParams();
  const queryClient = useQueryClient();

  const { data: order, isLoading, error } = useQuery({
    queryKey: ['orders', 'mine', id],
    queryFn: () => orderService.getMine(id),
  });

  const [cancelOpen, setCancelOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="container py-8">
        <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
      </div>
    );
  }
  if (error || !order) {
    return (
      <div className="container py-12">
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Couldn&apos;t load this order. It may have been removed.
        </p>
        <Link to="/orders" className="mt-3 inline-block text-sm text-navy hover:underline">
          Back to my orders
        </Link>
      </div>
    );
  }

  const cancellable = CANCELLABLE.has(order.status);

  return (
    <div className="container space-y-6 py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/orders" className="text-xs text-navy hover:underline">
            ← All orders
          </Link>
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
          {order.trackingNumber && <TrackingCard tracking={order.trackingNumber} />}
          <HistoryCard
            history={order.statusHistory}
            open={historyOpen}
            onToggle={() => setHistoryOpen((v) => !v)}
          />
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <ActionsPanel
            order={order}
            cancellable={cancellable}
            onCancelClick={() => setCancelOpen(true)}
          />
        </aside>
      </div>

      <CancelModal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        order={order}
        onCancelled={() => {
          queryClient.invalidateQueries({ queryKey: ['orders'] });
        }}
      />
    </div>
  );
}

function ItemsCard({ order }) {
  const queryClient = useQueryClient();
  const canReview = order.status === 'delivered';

  // Pull this buyer's reviews for this order so we know which items to show
  // "Write a review" vs. "Edit review" for. Skipped entirely on non-delivered
  // orders (the button doesn't render).
  const { data: myReviews = [] } = useQuery({
    queryKey: ['reviews', 'mine', 'order', order._id],
    queryFn: () => reviewService.listMineForOrder(order._id),
    enabled: canReview,
    staleTime: 30_000,
  });
  const reviewByProduct = new Map(
    myReviews.map((r) => [String(r.productId), r]),
  );

  const [reviewing, setReviewing] = useState(null); // { item, existingReview }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 flex items-center justify-between text-base font-semibold text-slate-900">
        <span>Items</span>
        {order.vendor?.shopName && (
          <Link
            to={`/shops/${order.vendor.slug}`}
            className="text-xs font-medium text-navy hover:underline"
          >
            {order.vendor.shopName}
          </Link>
        )}
      </h2>
      <ul className="divide-y divide-slate-100">
        {order.items.map((it, i) => {
          const existing = reviewByProduct.get(String(it.productId));
          return (
            <li key={`${it.productId}-${i}`} className="flex items-center gap-4 py-3">
              <div className="h-14 w-14 flex-none overflow-hidden rounded bg-slate-100">
                {it.image ? (
                  <img src={it.image} alt="" className="h-full w-full object-cover" />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <Link
                  to={`/products/${it.productId}`}
                  className="text-sm font-medium text-slate-900 hover:text-navy"
                >
                  {it.name}
                </Link>
                <p className="text-xs text-slate-500">
                  {formatPrice(it.price)} × {it.qty}
                </p>
              </div>
              {canReview && (
                <button
                  type="button"
                  onClick={() =>
                    setReviewing({ item: it, existingReview: existing || null })
                  }
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-navy hover:text-navy"
                >
                  {existing ? 'Edit review' : 'Write a review'}
                </button>
              )}
              <span className="ml-2 text-sm font-semibold text-slate-900">
                {formatPrice(it.price * it.qty)}
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
        <Row label="Subtotal" value={formatPrice(order.subtotal)} />
        <Row label="Shipping" value={formatPrice(order.shippingFee)} />
        <Row label="Total" value={formatPrice(order.total)} bold />
      </dl>

      {reviewing && (
        <ReviewModal
          open
          onClose={() => setReviewing(null)}
          orderId={order._id}
          product={reviewing.item}
          existingReview={reviewing.existingReview}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['reviews', 'mine', 'order', order._id] });
            queryClient.invalidateQueries({ queryKey: ['reviews', 'product', reviewing.item.productId] });
            queryClient.invalidateQueries({ queryKey: ['storefront', 'product'] });
          }}
        />
      )}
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
      <p className="text-sm text-slate-600">
        {address.line1}
        {address.line2 ? `, ${address.line2}` : ''}
      </p>
      <p className="text-sm text-slate-600">
        {address.city}, {address.province} {address.postalCode}
      </p>
      <p className="text-sm text-slate-600">{address.country}</p>
      <p className="mt-1 text-xs text-slate-500">{address.phone}</p>
    </section>
  );
}

function PaymentCard({ order }) {
  const isCod = order.paymentMethod === 'cod';
  const statusLabel = paymentStatusLabel(order);
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-base font-semibold text-slate-900">Payment</h2>
      <dl className="grid grid-cols-2 gap-y-1 text-sm">
        <dt className="text-slate-500">Method</dt>
        <dd className="text-slate-900">{isCod ? 'Cash on Delivery' : 'Card payment'}</dd>
        <dt className="text-slate-500">Status</dt>
        <dd className="text-slate-900">{statusLabel}</dd>
        {order.refundId && (
          <>
            <dt className="text-slate-500">Refund</dt>
            <dd className="font-mono text-xs text-slate-700">{order.refundId}</dd>
          </>
        )}
      </dl>
      {isCod && order.status === 'cancelled' && (
        <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
          This order was cancelled — no payment was taken (Cash on Delivery).
        </p>
      )}
    </section>
  );
}

// Render-friendly label combining paymentMethod + paymentStatus. The DB
// values are technically accurate ("unpaid", "collected") but most buyers
// don't recognize them — surface human copy instead.
function paymentStatusLabel(order) {
  const isCod = order.paymentMethod === 'cod';
  if (!isCod) {
    if (order.paymentStatus === 'succeeded') return 'Paid';
    if (order.paymentStatus === 'refunded') return 'Refunded';
    if (order.paymentStatus === 'failed') return 'Failed';
    return 'Pending';
  }
  if (order.paymentStatus === 'collected') return 'Collected';
  if (order.paymentStatus === 'unpaid' && order.status === 'cancelled') {
    return 'Not collected (cancelled)';
  }
  return 'Pending collection';
}

function TrackingCard({ tracking }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tracking);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-base font-semibold text-slate-900">Tracking</h2>
      <div className="flex items-center gap-3">
        <code className="flex-1 truncate rounded bg-slate-50 px-2 py-1 font-mono text-sm text-slate-900">
          {tracking}
        </code>
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </section>
  );
}

function HistoryCard({ history, open, onToggle }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <span className="text-base font-semibold text-slate-900">
          Status history ({history.length})
        </span>
        <span className="text-xs text-slate-500">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 px-5 py-3">
          {history.map((h, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="flex items-center gap-2">
                <StatusBadge status={h.status} />
                {h.note && <span className="text-xs text-slate-600">{h.note}</span>}
              </div>
              <span className="text-xs text-slate-500">{fmtDateTime(h.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ActionsPanel({ order, cancellable, onCancelClick }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Reorder: best-effort additive merge with the current cart. Pulls each
  // line item's current price + status before adding so we skip products
  // that are now inactive/out-of-stock with a per-item toast.
  const reorder = useMutation({
    mutationFn: async () => {
      let added = 0;
      let skipped = 0;
      for (const item of order.items) {
        try {
          // Server validates availability + stock; we just react to the
          // failure per item and keep going.
          await cartService.addItem({ productId: item.productId, qty: item.qty });
          added += 1;
        } catch (err) {
          skipped += 1;
          const msg = err?.response?.data?.error || 'no longer available';
          toast.info(`Skipped "${item.name}" — ${msg}`);
        }
      }
      return { added, skipped };
    },
    onSuccess: ({ added, skipped }) => {
      if (added === 0) {
        toast.error('Nothing could be added to your cart');
        return;
      }
      toast.success(`Added ${added} item${added > 1 ? 's' : ''} to your cart`);
      if (skipped > 0) {
        toast.info(`${skipped} item${skipped > 1 ? 's' : ''} skipped`);
      }
      queryClient.invalidateQueries({ queryKey: ['cart', 'me'] });
      navigate('/cart');
    },
  });

  // Special-case pending_payment so the buyer gets a useful nudge instead
  // of the generic "no actions" line. We don't link to /checkout because
  // the buyer might be on this page from a different session — the cart
  // and PaymentIntent flow already handle re-entry.
  if (order.status === 'pending_payment') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-5">
        <h2 className="mb-2 text-base font-semibold text-amber-900">Payment pending</h2>
        <p className="text-sm text-amber-800">
          Your payment hasn&apos;t completed yet. Once Stripe confirms the charge, this
          order will move to <strong>Paid</strong> and the seller can start fulfillment.
        </p>
      </div>
    );
  }

  // Contact seller — get-or-create the conversation, then jump to the
  // messages page with that conversation pre-selected.
  const contactSeller = useMutation({
    mutationFn: () =>
      chatService.start({
        vendorId: order.vendorId || order.vendor?._id,
        orderId: order._id,
      }),
    onSuccess: (conv) => {
      navigate(`/messages?c=${encodeURIComponent(conv._id)}`);
    },
    onError: (err) => {
      toast.error(err?.response?.data?.error || 'Could not open chat');
    },
  });

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">Actions</h2>
      <Button
        variant="outline"
        className="w-full"
        onClick={() => contactSeller.mutate()}
        disabled={contactSeller.isPending || !(order.vendorId || order.vendor?._id)}
      >
        {contactSeller.isPending ? 'Opening chat…' : 'Contact seller'}
      </Button>
      {cancellable && (
        <Button variant="outline" className="w-full" onClick={onCancelClick}>
          Cancel order
        </Button>
      )}
      {order.status === 'delivered' && (
        <Button
          className="w-full"
          onClick={() => reorder.mutate()}
          disabled={reorder.isPending}
        >
          {reorder.isPending ? 'Adding…' : 'Reorder'}
        </Button>
      )}
    </div>
  );
}

function CancelModal({ open, onClose, order, onCancelled }) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    setError(null);
    if (reason.trim().length < 5) {
      setError('Please tell us a bit more (at least 5 characters)');
      return;
    }
    setSubmitting(true);
    try {
      await orderService.cancelMine(order._id, reason.trim());
      toast.success('Order cancelled — refund issued');
      onCancelled?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not cancel order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cancel ${order.orderNumber}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Keep order
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? 'Cancelling…' : 'Confirm cancel'}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">
        We&apos;ll restore stock and issue a refund to your card. This can&apos;t be undone.
      </p>
      <label className="block text-sm font-medium text-slate-700" htmlFor="reason">
        Reason
      </label>
      <textarea
        id="reason"
        rows={3}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Help us understand why (5–300 characters)"
        className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
      />
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </Modal>
  );
}
