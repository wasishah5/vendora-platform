import { create } from 'zustand';

const GUEST_KEY = 'vendora.guest_cart.v1';

// Guest cart shape (matches server-side shape closely so the Drawer can
// render the same way). The fields we need locally:
//   { items: [{ productId, qty, product: { _id, name, slug, image, price, stock, vendor } }] }
// We store the snapshot at the time of add so the drawer has something to
// show without an API roundtrip.

function readGuest() {
  if (typeof window === 'undefined') return { items: [] };
  try {
    const raw = sessionStorage.getItem(GUEST_KEY);
    if (!raw) return { items: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return { items: [] };
    return parsed;
  } catch {
    return { items: [] };
  }
}

function writeGuest(state) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      GUEST_KEY,
      JSON.stringify({ items: state.items.slice(0, 50) }),
    );
  } catch {
    // Storage quota / private mode — silently ignore.
  }
}

export function clearGuestCart() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(GUEST_KEY);
  } catch {
    // ignore
  }
}

export function readGuestCart() {
  return readGuest();
}

const initialServer = { _id: null, items: [], subtotal: 0, itemCount: 0 };

export const useCartStore = create((set, get) => ({
  // Authenticated cart, populated from React Query.
  serverCart: initialServer,

  // Guest cart, persisted to sessionStorage.
  guestCart: readGuest(),

  // UI flag for the right-side drawer.
  drawerOpen: false,

  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  openDrawer: () => set({ drawerOpen: true }),
  closeDrawer: () => set({ drawerOpen: false }),

  // Called by the cart query's onSuccess (or wherever the cart payload lands).
  setServerCart: (cart) =>
    set({
      serverCart: cart
        ? {
            _id: cart._id,
            items: cart.items || [],
            subtotal: cart.subtotal ?? 0,
            itemCount:
              cart.itemCount ??
              (cart.items || []).reduce((s, i) => s + (i.qty || 0), 0),
          }
        : initialServer,
    }),

  resetServerCart: () => set({ serverCart: initialServer }),

  // ---- Guest cart mutations (sessionStorage-backed) ----

  guestAdd: (productSummary, qty = 1) => {
    const state = get();
    const items = [...state.guestCart.items];
    const idx = items.findIndex(
      (i) => String(i.productId) === String(productSummary._id),
    );
    const stockCap = Math.min(productSummary.stock ?? 99, 99);
    if (idx >= 0) {
      items[idx] = {
        ...items[idx],
        qty: Math.min(items[idx].qty + qty, stockCap),
      };
    } else {
      items.push({
        productId: productSummary._id,
        qty: Math.min(qty, stockCap),
        priceSnapshot: productSummary.price,
        product: productSummary,
      });
    }
    const next = { items };
    writeGuest(next);
    set({ guestCart: next });
  },

  guestUpdate: (productId, qty) => {
    const state = get();
    let items = [...state.guestCart.items];
    if (qty <= 0) {
      items = items.filter((i) => String(i.productId) !== String(productId));
    } else {
      items = items.map((i) =>
        String(i.productId) === String(productId)
          ? { ...i, qty: Math.min(qty, i.product?.stock ?? 99, 99) }
          : i,
      );
    }
    const next = { items };
    writeGuest(next);
    set({ guestCart: next });
  },

  guestRemove: (productId) => {
    const state = get();
    const items = state.guestCart.items.filter(
      (i) => String(i.productId) !== String(productId),
    );
    const next = { items };
    writeGuest(next);
    set({ guestCart: next });
  },

  guestClear: () => {
    clearGuestCart();
    set({ guestCart: { items: [] } });
  },
}));

// Convenience selector — returns the count of items the header badge should
// show, picking the right source based on auth state. Pass isAuthenticated
// from the auth store at the call site.
export const selectCartCount = (isAuthenticated) => (state) => {
  if (isAuthenticated) return state.serverCart.itemCount || 0;
  return state.guestCart.items.reduce((s, i) => s + i.qty, 0);
};
