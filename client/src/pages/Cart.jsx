import { Link, useNavigate } from 'react-router-dom';
import { useCart, useCartMutations } from '../hooks/useCart.js';
import { useAuthStore } from '../stores/authStore.js';
import { CartLineList } from '../components/cart/CartLines.jsx';
import EmptyState from '../components/storefront/EmptyState.jsx';
import { formatPrice } from '../utils/format.js';

export default function CartPage() {
  const cart = useCart();
  const muts = useCartMutations();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  if (cart.loading) {
    return (
      <div className="container py-8">
        <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-md bg-slate-100" />
            ))}
          </div>
          <div className="h-48 animate-pulse rounded-md bg-slate-100" />
        </div>
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container py-12">
        <h1 className="mb-6 text-2xl font-semibold text-navy">Your cart</h1>
        <EmptyState
          icon="box"
          title="Your cart is empty"
          description="Browse our products to find something you love."
          action={
            <Link
              to="/products"
              className="inline-flex items-center justify-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
            >
              Browse products
            </Link>
          }
        />
      </div>
    );
  }

  const unavailableCount = cart.items.filter((i) => i.unavailable).length;

  return (
    <div className="container py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-navy">
          Your cart ({cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'})
        </h1>
        {!isAuthenticated && (
          <Link to="/login" className="text-sm font-medium text-navy hover:underline">
            Sign in to save your cart
          </Link>
        )}
      </div>

      {unavailableCount > 0 && (
        <div className="mb-4 flex items-center justify-between rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>
            {unavailableCount === 1
              ? '1 item is no longer available.'
              : `${unavailableCount} items are no longer available.`}
          </span>
          <button
            type="button"
            onClick={() => {
              cart.items
                .filter((i) => i.unavailable)
                .forEach((i) => muts.remove(i.productId));
            }}
            className="rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            Remove unavailable
          </button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
          <CartLineList
            items={cart.items}
            onUpdate={(productId, qty) => muts.updateQty({ productId, qty })}
            onRemove={(productId) => muts.remove(productId)}
          />

          <div className="flex items-center justify-between border-t border-slate-200 pt-4">
            <Link to="/products" className="text-sm font-medium text-navy hover:underline">
              ← Continue shopping
            </Link>
            <button
              type="button"
              onClick={() => muts.clear()}
              className="text-xs font-medium text-slate-500 hover:text-rose-600"
            >
              Clear cart
            </button>
          </div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-base font-semibold text-slate-900">Order Summary</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-medium text-slate-900">{formatPrice(cart.subtotal)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Shipping</dt>
                <dd className="text-xs text-slate-500">Calculated at checkout</dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base">
                <dt className="font-semibold text-slate-900">Total</dt>
                <dd className="font-semibold text-slate-900">{formatPrice(cart.subtotal)}</dd>
              </div>
            </dl>
            <button
              type="button"
              disabled={cart.items.length === 0 || unavailableCount > 0 || !isAuthenticated}
              onClick={() => navigate('/checkout')}
              className="w-full rounded-md bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {!isAuthenticated
                ? 'Sign in to checkout'
                : unavailableCount > 0
                  ? 'Remove unavailable items first'
                  : 'Proceed to Checkout'}
            </button>
            <Link
              to="/products"
              className="block text-center text-xs text-slate-500 hover:text-navy"
            >
              Continue Shopping
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
