import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { useCart } from '../hooks/useCart.js';
import { addressService } from '../services/address.service.js';
import { checkoutService } from '../services/checkout.service.js';
import { getStripePromise, hasStripeKey } from '../lib/stripe.js';
import { formatPrice } from '../utils/format.js';
import { toast } from '../components/ui/Toast.jsx';
import { Button } from '../components/ui/Button.jsx';
import EmptyState from '../components/storefront/EmptyState.jsx';
import AddressFormModal from '../components/account/AddressFormModal.jsx';
import SecurityBadge from '../components/checkout/SecurityBadge.jsx';

const SHIPPING_PER_VENDOR = 200; // mirror of server-side constant — for the
// summary breakdown only. The server is the source of truth for the total.

export default function CheckoutPage() {
  const cart = useCart();
  const navigate = useNavigate();

  // Validate cart inline. Empty cart → bounce to /cart, unavailable items
  // → bounce too. We do this in an effect so we render the redirect once
  // the cart query resolves.
  useEffect(() => {
    if (cart.loading) return;
    if (!cart.loggedIn) {
      navigate('/login', { replace: true, state: { from: '/checkout' } });
      return;
    }
    if (cart.items.length === 0) {
      toast.info('Your cart is empty');
      navigate('/cart', { replace: true });
      return;
    }
    if (cart.items.some((i) => i.unavailable)) {
      toast.error('Please remove unavailable items before checkout');
      navigate('/cart', { replace: true });
    }
  }, [cart.loading, cart.loggedIn, cart.items, navigate]);

  // Per-vendor breakdown for the right-hand summary.
  const vendorGroups = useMemo(() => {
    const groups = new Map();
    for (const item of cart.items) {
      const v = item.product?.vendor;
      const key = v?._id || 'unknown';
      if (!groups.has(key)) {
        groups.set(key, { vendor: v, items: [], subtotal: 0 });
      }
      const g = groups.get(key);
      g.items.push(item);
      g.subtotal += (item.product?.price || item.priceSnapshot || 0) * item.qty;
    }
    return [...groups.values()];
  }, [cart.items]);

  const totalShipping = vendorGroups.length * SHIPPING_PER_VENDOR;
  const grandTotal = (cart.subtotal || 0) + totalShipping;

  if (cart.loading || cart.items.length === 0) {
    return (
      <div className="container py-12 text-sm text-slate-500">Loading checkout…</div>
    );
  }

  if (!hasStripeKey()) {
    return (
      <div className="container py-12">
        <EmptyState
          icon="search"
          title="Stripe is not configured"
          description="Set VITE_STRIPE_PUBLISHABLE_KEY in client/.env and reload."
          action={
            <Link
              to="/cart"
              className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
            >
              Back to cart
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-navy">Checkout</h1>
        <p className="text-sm text-slate-500">
          Review your order, choose where to ship, and pay securely.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <CheckoutForm vendorGroups={vendorGroups} grandTotal={grandTotal} />
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <OrderSummary
            vendorGroups={vendorGroups}
            subtotal={cart.subtotal}
            shipping={totalShipping}
            total={grandTotal}
          />
        </aside>
      </div>
    </div>
  );
}

// ---- Sections ----

function CheckoutForm({ vendorGroups, grandTotal }) {
  const queryClient = useQueryClient();
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [addingAddress, setAddingAddress] = useState(false);

  const { data: addresses = [], isLoading: addressesLoading } = useQuery({
    queryKey: ['addresses', 'me'],
    queryFn: addressService.list,
  });

  // Auto-select on first load: prefer default, else first.
  useEffect(() => {
    if (selectedAddressId) return;
    if (!addresses.length) return;
    const def = addresses.find((a) => a.isDefault);
    setSelectedAddressId(def?._id || addresses[0]._id);
  }, [addresses, selectedAddressId]);

  const stripePromise = useMemo(() => getStripePromise(), []);

  // 'stripe' (default — opens Elements) or 'cod' (skips Stripe entirely).
  const [paymentMethod, setPaymentMethod] = useState('stripe');

  // Eager PaymentIntent flow: when paymentMethod==='stripe' and an address
  // is selected we ask the backend for a clientSecret, then mount
  // <Elements options={{ clientSecret }}>. Stripe doesn't react to
  // clientSecret changing inside an already-mounted <Elements>, so we must
  // withhold the provider until the secret is in hand.
  const [clientSecret, setClientSecret] = useState(null);
  const [piLoading, setPiLoading] = useState(false);
  const [piError, setPiError] = useState(null);

  useEffect(() => {
    // Only fetch a PaymentIntent for the Stripe path. COD doesn't need one.
    if (!selectedAddressId || paymentMethod !== 'stripe') {
      setClientSecret(null);
      return undefined;
    }
    let cancelled = false;
    setPiLoading(true);
    setPiError(null);
    setClientSecret(null);
    // eslint-disable-next-line no-console
    console.log('[checkout] requesting PaymentIntent for address', selectedAddressId);
    checkoutService
      .createPaymentIntent({ addressId: selectedAddressId })
      .then((data) => {
        if (cancelled) return;
        // eslint-disable-next-line no-console
        console.log('[checkout] clientSecret received', {
          paymentIntentId: data.paymentIntentId,
          hasSecret: Boolean(data.clientSecret),
          total: data.total,
        });
        setClientSecret(data.clientSecret);
      })
      .catch((err) => {
        if (cancelled) return;
        // eslint-disable-next-line no-console
        console.error('[checkout] createPaymentIntent failed', err);
        const apiErr = err?.response?.data;
        setPiError(
          apiErr?.details?.[0]?.reason ||
            apiErr?.error ||
            err?.message ||
            'Could not start checkout',
        );
      })
      .finally(() => {
        if (!cancelled) setPiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedAddressId, paymentMethod]);

  const elementsOptions = useMemo(
    () => (clientSecret ? { clientSecret, appearance: { theme: 'stripe' } } : null),
    [clientSecret],
  );

  return (
    <div className="space-y-6">
      {/* Section 1 */}
      <section id="address" className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <header className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">1. Shipping Address</h2>
          {addresses.length > 0 && (
            <button
              type="button"
              onClick={() => setAddingAddress(true)}
              className="text-xs font-medium text-navy hover:underline"
            >
              + Add new address
            </button>
          )}
        </header>

        {addressesLoading ? (
          <div className="h-24 animate-pulse rounded bg-slate-100" />
        ) : addresses.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-200 p-4 text-center">
            <p className="text-sm text-slate-600">
              You don&apos;t have any saved addresses yet. Add one to continue.
            </p>
            <Button className="mt-3" onClick={() => setAddingAddress(true)}>
              Add address
            </Button>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {addresses.map((a) => (
              <li key={a._id}>
                <label
                  className={`flex cursor-pointer flex-col rounded-md border p-3 text-sm transition ${
                    selectedAddressId === a._id
                      ? 'border-navy ring-2 ring-navy/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{a.label}</span>
                    <input
                      type="radio"
                      name="addressId"
                      value={a._id}
                      checked={selectedAddressId === a._id}
                      onChange={() => setSelectedAddressId(a._id)}
                      className="h-4 w-4 accent-navy"
                    />
                  </div>
                  <p className="mt-1 text-slate-700">{a.fullName}</p>
                  <p className="text-slate-500">
                    {a.line1}
                    {a.line2 ? `, ${a.line2}` : ''}
                  </p>
                  <p className="text-slate-500">
                    {a.city}, {a.province} {a.postalCode}
                  </p>
                  <p className="text-xs text-slate-400">{a.phone}</p>
                </label>
              </li>
            ))}
          </ul>
        )}

        <AddressFormModal
          open={addingAddress}
          onClose={() => setAddingAddress(false)}
          onSaved={async (saved) => {
            setAddingAddress(false);
            // Refetch then auto-select the new address.
            const fresh = await queryClient.fetchQuery({
              queryKey: ['addresses', 'me'],
              queryFn: addressService.list,
            });
            const found = saved?._id
              ? fresh.find((a) => String(a._id) === String(saved._id))
              : null;
            if (found) setSelectedAddressId(found._id);
            else if (fresh.length === 1) setSelectedAddressId(fresh[0]._id);
          }}
        />
      </section>

      {/* Section 2 */}
      <section id="review" className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <header className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">2. Review Order</h2>
          <Link to="/cart" className="text-xs font-medium text-navy hover:underline">
            Edit cart
          </Link>
        </header>
        <div className="space-y-4">
          {vendorGroups.map((g) => (
            <VendorReviewCard key={g.vendor?._id || 'unknown'} group={g} />
          ))}
        </div>
      </section>

      {/* Section 3 */}
      <section id="payment" className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <header>
          <h2 className="text-base font-semibold text-slate-900">3. Payment Method</h2>
          <p className="text-xs text-slate-500">
            Pay now with a card, or pay cash when your order arrives.
          </p>
        </header>

        <PaymentMethodSelector
          value={paymentMethod}
          onChange={setPaymentMethod}
          disabled={!selectedAddressId}
        />

        {!selectedAddressId ? (
          <p className="text-sm text-slate-500">
            Select a shipping address above to load the payment form.
          </p>
        ) : paymentMethod === 'cod' ? (
          <CodPanel
            grandTotal={grandTotal}
            selectedAddressId={selectedAddressId}
            disabled={!selectedAddressId}
          />
        ) : piLoading ? (
          <div className="h-32 animate-pulse rounded-md bg-slate-100" />
        ) : piError ? (
          <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">{piError}</p>
        ) : clientSecret && elementsOptions ? (
          <Elements stripe={stripePromise} options={elementsOptions}>
            <PaymentForm grandTotal={grandTotal} disabled={!selectedAddressId} />
          </Elements>
        ) : null}

        <SecurityBadge />
      </section>
    </div>
  );
}

function PaymentMethodSelector({ value, onChange, disabled }) {
  const opts = [
    {
      key: 'stripe',
      label: 'Pay with Card',
      hint: 'Stripe — Visa, Mastercard. Test card 4242 4242 4242 4242.',
    },
    {
      key: 'cod',
      label: 'Cash on Delivery',
      hint: 'Pay in cash when the courier hands you the package.',
    },
  ];
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2" disabled={disabled}>
      <legend className="sr-only">Payment method</legend>
      {opts.map((o) => {
        const selected = value === o.key;
        return (
          <label
            key={o.key}
            className={`flex cursor-pointer flex-col rounded-md border p-3 text-sm transition ${
              selected
                ? 'border-navy ring-2 ring-navy/20'
                : 'border-slate-200 hover:border-slate-300'
            } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">{o.label}</span>
              <input
                type="radio"
                name="paymentMethod"
                value={o.key}
                checked={selected}
                onChange={() => onChange?.(o.key)}
                className="h-4 w-4 accent-navy"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">{o.hint}</p>
          </label>
        );
      })}
    </fieldset>
  );
}

function CodPanel({ grandTotal, selectedAddressId, disabled }) {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const placeOrder = async () => {
    setError(null);
    setSubmitting(true);
    try {
      // eslint-disable-next-line no-console
      console.log('[checkout] placing COD order');
      const data = await checkoutService.placeCod({ addressId: selectedAddressId });
      const params = new URLSearchParams({ orderIds: data.orderIds.join(',') });
      navigate(`/orders/success?${params.toString()}`, { replace: true });
    } catch (err) {
      const apiErr = err?.response?.data;
      setError(apiErr?.details?.[0]?.reason || apiErr?.error || err.message || 'Could not place order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        Pay with cash when your order arrives. The vendor will collect from
        you on delivery.
      </div>
      {error && (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>
      )}
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={disabled || submitting}
        onClick={placeOrder}
      >
        {submitting ? 'Placing order…' : `Place Order (COD) — ${formatPrice(grandTotal)}`}
      </Button>
    </div>
  );
}

function VendorReviewCard({ group }) {
  const vendorSubtotal = group.subtotal;
  const total = vendorSubtotal + SHIPPING_PER_VENDOR;
  return (
    <div className="rounded-md border border-slate-100 bg-slate-50/50 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          {group.vendor?.shopName || 'Unknown shop'}
        </p>
        <p className="text-xs text-slate-500">
          {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
        </p>
      </div>
      <ul className="space-y-2">
        {group.items.map((item) => (
          <li key={item._id} className="flex items-center gap-3 text-sm">
            <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded bg-white">
              {item.product?.image?.url ? (
                <img src={item.product.image.url} alt="" className="h-full w-full object-cover" />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-slate-800">{item.product?.name}</p>
              <p className="text-xs text-slate-500">Qty {item.qty}</p>
            </div>
            <span className="text-sm font-medium text-slate-900">
              {formatPrice((item.product?.price || 0) * item.qty)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-1 border-t border-slate-200 pt-2 text-xs">
        <span className="text-slate-500">Subtotal</span>
        <span className="text-right font-medium text-slate-900">{formatPrice(vendorSubtotal)}</span>
        <span className="text-slate-500">Shipping</span>
        <span className="text-right font-medium text-slate-900">{formatPrice(SHIPPING_PER_VENDOR)}</span>
        <span className="font-semibold text-slate-700">Vendor total</span>
        <span className="text-right font-semibold text-slate-900">{formatPrice(total)}</span>
      </div>
    </div>
  );
}

function PaymentForm({ grandTotal, disabled }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (stripe && elements) {
      // eslint-disable-next-line no-console
      console.log('[checkout] Stripe Elements ready (PaymentElement mounted)');
    }
  }, [stripe, elements]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!stripe || !elements) return;

    setSubmitting(true);
    try {
      // clientSecret was provided to <Elements> at mount, so confirmPayment
      // reads it from the provider — no need to pass it explicitly here.
      // eslint-disable-next-line no-console
      console.log('[checkout] confirmPayment called');
      const { error: confirmError } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/orders/success`,
        },
      });
      if (confirmError) {
        setError(confirmError.message || 'Payment failed');
      }
      // On success Stripe redirects — no need to navigate ourselves.
    } catch (err) {
      const apiErr = err?.response?.data;
      const detail = apiErr?.details?.[0]?.reason || apiErr?.error || err.message;
      setError(detail || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const ready = Boolean(stripe && elements);

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <PaymentElement />
      {error && (
        <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>
      )}
      <Button
        type="submit"
        size="lg"
        disabled={disabled || !ready || submitting}
        className="w-full"
      >
        {submitting ? 'Processing…' : `Pay ${formatPrice(grandTotal)}`}
      </Button>
    </form>
  );
}

function OrderSummary({ vendorGroups, subtotal, shipping, total }) {
  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">Order Summary</h2>
      <dl className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <dt className="text-slate-600">Subtotal</dt>
          <dd className="font-medium text-slate-900">{formatPrice(subtotal)}</dd>
        </div>
        {vendorGroups.length > 1 ? (
          <div className="space-y-1 text-xs text-slate-500">
            {vendorGroups.map((g) => (
              <div
                key={g.vendor?._id || 'unknown'}
                className="flex items-center justify-between"
              >
                <span>Shipping ({g.vendor?.shopName || 'shop'})</span>
                <span>{formatPrice(SHIPPING_PER_VENDOR)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">Shipping</dt>
            <dd className="font-medium text-slate-900">{formatPrice(shipping)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base">
          <dt className="font-semibold text-slate-900">Total</dt>
          <dd className="text-lg font-bold text-slate-900">{formatPrice(total)}</dd>
        </div>
      </dl>
      <SecurityBadge />
    </div>
  );
}
