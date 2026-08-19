import { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { vendorOrderService } from '../../services/vendor.order.service.js';
import { chatService } from '../../services/chat.service.js';
import StatusBadge from '../../components/orders/StatusBadge.jsx';
import StatusTimeline from '../../components/orders/StatusTimeline.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { toast } from '../../components/ui/Toast.jsx';
import { formatPrice } from '../../utils/format.js';

const NEXT = {
  paid: { label: 'Mark as Processing', target: 'processing', requireTracking: false },
  processing: { label: 'Mark as Shipped', target: 'shipped', requireTracking: true },
  shipped: { label: 'Mark as Delivered', target: 'delivered', requireTracking: false },
};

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

export default function VendorOrderDetail() {
  const { id } = useParams();
  const queryClient = useQueryClient();

  const { data: order, isLoading, error } = useQuery({
    queryKey: ['vendor', 'orders', id],
    queryFn: () => vendorOrderService.get(id),
  });

  if (isLoading) {
    return <div className="h-32 animate-pulse rounded-lg bg-slate-100" />;
  }
  if (error || !order) {
    return (
      <div>
        <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Couldn&apos;t load this order.
        </p>
        <Link to="/vendor/orders" className="mt-3 inline-block text-sm text-navy hover:underline">
          Back to orders
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/vendor/orders" className="text-xs text-navy hover:underline">
            ← All orders
          </Link>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold text-navy">
            {order.orderNumber}
            <StatusBadge status={order.status} />
            {order.paymentMethod === 'cod' && (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
                💰 COD
              </span>
            )}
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
          <BuyerCard buyer={order.buyer} address={order.shippingAddress} />
          <ShippingCard address={order.shippingAddress} />
          <HistoryCard history={order.statusHistory} />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <UpdateStatusCard
            order={order}
            onUpdated={() => {
              queryClient.invalidateQueries({ queryKey: ['vendor', 'orders'] });
            }}
          />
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
              <p className="text-xs text-slate-500">
                {formatPrice(it.price)} × {it.qty}
              </p>
            </div>
            <span className="text-sm font-semibold text-slate-900">
              {formatPrice(it.price * it.qty)}
            </span>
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

function BuyerCard({ buyer, address }) {
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  if (!buyer) return null;

  // Vendors can't *create* a conversation (the backend keeps POST
  // buyer-only). We surface a "Message buyer" button that finds an
  // existing thread and navigates to it; if none exists yet we tell the
  // vendor the buyer needs to initiate.
  const messageBuyer = async () => {
    setOpening(true);
    try {
      const data = await chatService.listConversations();
      const found = (data?.items || []).find(
        (c) => String(c.buyerId) === String(buyer._id),
      );
      if (found) {
        navigate(`/messages?c=${encodeURIComponent(found._id)}`);
      } else {
        toast.info('No conversation yet — the buyer will need to start it from their order page.');
      }
    } catch {
      toast.error('Could not load conversations');
    } finally {
      setOpening(false);
    }
  };

  return (
    <section className="space-y-2 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">Buyer</h2>
      <p className="text-sm text-slate-700">{buyer.name}</p>
      <p className="text-sm">
        <a href={`mailto:${buyer.email}`} className="text-navy hover:underline">
          {buyer.email}
        </a>
      </p>
      {address?.phone && <p className="text-sm text-slate-600">{address.phone}</p>}
      <Button
        variant="outline"
        size="sm"
        className="mt-2 w-full"
        onClick={messageBuyer}
        disabled={opening}
      >
        {opening ? 'Opening…' : 'Message buyer'}
      </Button>
    </section>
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

function UpdateStatusCard({ order, onUpdated }) {
  const next = NEXT[order.status];
  const [note, setNote] = useState('');
  const [tracking, setTracking] = useState(order.trackingNumber || '');

  const update = useMutation({
    mutationFn: (body) => vendorOrderService.updateStatus(order._id, body),
    onSuccess: () => {
      toast.success(`Order moved to ${next.target}`);
      setNote('');
      onUpdated?.();
    },
    onError: (err) => {
      toast.error(err?.response?.data?.error || 'Could not update order');
    },
  });

  // Status-specific empty states. pending_payment must come first — it has
  // no NEXT entry, so the catch-all "complete" message would otherwise lie
  // and tell the vendor to move on.
  if (order.status === 'pending_payment') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-5">
        <h2 className="mb-2 text-base font-semibold text-amber-900">Awaiting payment</h2>
        <p className="text-sm text-amber-800">
          Waiting for the buyer to complete payment. This order isn&apos;t actionable yet.
        </p>
      </div>
    );
  }

  if (order.status === 'cancelled' || order.status === 'refunded') {
    const codNote = order.paymentMethod === 'cod'
      ? ' No payment was taken (Cash on Delivery).'
      : '';
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-2 text-base font-semibold text-slate-900">Update status</h2>
        <p className="text-sm text-slate-600">This order was cancelled.{codNote}</p>
      </div>
    );
  }

  if (order.status === 'delivered') {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-2 text-base font-semibold text-slate-900">Update status</h2>
        <p className="text-sm text-slate-600">This order is complete.</p>
      </div>
    );
  }

  if (!next) {
    // Defensive fallback — shouldn't be reachable given the explicit branches
    // above plus the four pipeline statuses NEXT covers.
    return null;
  }

  const submit = () => {
    if (next.requireTracking && tracking.trim().length < 3) {
      toast.error('Tracking number is required (at least 3 characters)');
      return;
    }
    update.mutate({
      status: next.target,
      note: note.trim() || undefined,
      ...(next.requireTracking ? { trackingNumber: tracking.trim() } : {}),
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">Update status</h2>
      <p className="text-xs text-slate-500">
        Currently <strong className="text-slate-900">{order.status}</strong>. The next valid step
        is <strong className="text-slate-900">{next.target}</strong>.
      </p>

      {next.requireTracking && (
        <div>
          <label htmlFor="tracking" className="block text-xs font-medium text-slate-700">
            Tracking number
          </label>
          <input
            id="tracking"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            placeholder="e.g. TCS-123456789"
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
          />
        </div>
      )}

      <div>
        <label htmlFor="note" className="block text-xs font-medium text-slate-700">
          Note (optional)
        </label>
        <textarea
          id="note"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add a note for the buyer"
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
        />
      </div>

      <Button className="w-full" onClick={submit} disabled={update.isPending}>
        {update.isPending ? 'Updating…' : next.label}
      </Button>
    </div>
  );
}
