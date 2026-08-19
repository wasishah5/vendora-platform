import { Link, useNavigate } from 'react-router-dom';
import Drawer from '../ui/Drawer.jsx';
import { useCart, useCartMutations } from '../../hooks/useCart.js';
import { useCartStore } from '../../stores/cartStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { CartLineList } from './CartLines.jsx';
import { formatPrice } from '../../utils/format.js';

export default function CartDrawer() {
  const open = useCartStore((s) => s.drawerOpen);
  const setOpen = useCartStore((s) => s.setDrawerOpen);
  const cart = useCart();
  const muts = useCartMutations();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const close = () => setOpen(false);
  const itemsTotal = cart.itemCount;

  return (
    <Drawer
      open={open}
      onClose={close}
      side="right"
      size="md"
      title={`Cart (${itemsTotal} ${itemsTotal === 1 ? 'item' : 'items'})`}
    >
      {cart.items.length === 0 ? (
        <EmptyCart onClose={close} navigate={navigate} />
      ) : (
        <div className="px-4 py-3">
          {!isAuthenticated && (
            <p className="mb-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <Link to="/login" className="font-medium text-navy hover:underline" onClick={close}>
                Sign in
              </Link>{' '}
              to keep your cart across devices.
            </p>
          )}
          <CartLineList
            items={cart.items}
            onUpdate={(productId, qty) => muts.updateQty({ productId, qty })}
            onRemove={(productId) => muts.remove(productId)}
            compact
          />
        </div>
      )}

      {cart.items.length > 0 && (
        <Footer
          subtotal={cart.subtotal}
          unavailable={cart.items.some((i) => i.unavailable)}
          isAuthenticated={isAuthenticated}
          onViewCart={() => {
            close();
            navigate('/cart');
          }}
          onCheckout={() => {
            close();
            navigate(isAuthenticated ? '/checkout' : '/login');
          }}
        />
      )}
    </Drawer>
  );
}

function EmptyCart({ onClose, navigate }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-400">
        <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            d="M3 3h2l.4 2M7 13h10l3-7H6.4M7 13L5.4 5M7 13l-2 9m12-9l2 9M9 22a1 1 0 100-2 1 1 0 000 2zm10 0a1 1 0 100-2 1 1 0 000 2z"
          />
        </svg>
      </div>
      <div>
        <h3 className="text-base font-semibold text-slate-900">Your cart is empty</h3>
        <p className="mt-1 text-sm text-slate-500">Browse our products to find something you love.</p>
      </div>
      <button
        type="button"
        onClick={() => {
          onClose();
          navigate('/products');
        }}
        className="rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800"
      >
        Browse products
      </button>
    </div>
  );
}

function Footer({ subtotal, unavailable, isAuthenticated, onViewCart, onCheckout }) {
  const disabled = unavailable;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-600">Subtotal</span>
        <span className="text-base font-semibold text-slate-900">
          {formatPrice(subtotal)}
        </span>
      </div>
      <p className="text-xs text-slate-500">Shipping calculated at checkout.</p>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onViewCart}
          className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          View Cart
        </button>
        <button
          type="button"
          onClick={onCheckout}
          disabled={disabled}
          title={
            unavailable
              ? 'Remove unavailable items before checkout'
              : !isAuthenticated
                ? 'Sign in to checkout — your cart will follow you'
                : ''
          }
          className="w-full rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isAuthenticated ? 'Checkout' : 'Sign in to checkout'}
        </button>
      </div>
    </div>
  );
}
