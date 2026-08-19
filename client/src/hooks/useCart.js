import { useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cartService } from '../services/cart.service.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCartStore } from '../stores/cartStore.js';
import { toast } from '../components/ui/Toast.jsx';

const QK_CART = ['cart', 'me'];

// Single source of truth for the cart on the client. When logged in: React
// Query owns the data and mirrors it into the Zustand store so non-React
// callers (and the badge) can read it synchronously. When logged out: the
// Zustand guest cart is the truth.
export function useCart() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const setServerCart = useCartStore((s) => s.setServerCart);
  const resetServerCart = useCartStore((s) => s.resetServerCart);
  const guestCart = useCartStore((s) => s.guestCart);
  const serverCart = useCartStore((s) => s.serverCart);

  const query = useQuery({
    queryKey: QK_CART,
    queryFn: cartService.get,
    enabled: isAuthenticated,
    staleTime: 30_000,
  });

  // Mirror server payload → store. Done in an effect (not onSuccess) so it
  // also runs when React Query restores from cache.
  useEffect(() => {
    if (isAuthenticated && query.data) setServerCart(query.data);
  }, [isAuthenticated, query.data, setServerCart]);

  useEffect(() => {
    if (!isAuthenticated) resetServerCart();
  }, [isAuthenticated, resetServerCart]);

  const view = useMemo(() => {
    if (isAuthenticated) {
      return {
        loggedIn: true,
        loading: query.isLoading,
        items: serverCart.items,
        subtotal: serverCart.subtotal,
        itemCount: serverCart.itemCount,
      };
    }
    const items = guestCart.items.map((g) => ({
      _id: `guest-${g.productId}`,
      productId: g.productId,
      vendorId: g.product?.vendor?._id,
      qty: g.qty,
      priceSnapshot: g.priceSnapshot,
      unavailable: false,
      product: g.product,
    }));
    const subtotal = items.reduce(
      (s, i) => s + (i.product?.price || i.priceSnapshot || 0) * i.qty,
      0,
    );
    return {
      loggedIn: false,
      loading: false,
      items,
      subtotal: Math.round(subtotal * 100) / 100,
      itemCount: items.reduce((s, i) => s + i.qty, 0),
    };
  }, [isAuthenticated, query.isLoading, serverCart, guestCart]);

  return view;
}

export function useCartMutations() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();
  const guestAdd = useCartStore((s) => s.guestAdd);
  const guestUpdate = useCartStore((s) => s.guestUpdate);
  const guestRemove = useCartStore((s) => s.guestRemove);
  const guestClear = useCartStore((s) => s.guestClear);

  // Optimistic helper — rolls back on error using the snapshot.
  const optimistic = (mutator) =>
    useMutation({
      mutationFn: mutator,
      onMutate: async () => {
        await queryClient.cancelQueries({ queryKey: QK_CART });
        const previous = queryClient.getQueryData(QK_CART);
        return { previous };
      },
      onError: (err, _vars, ctx) => {
        if (ctx?.previous) queryClient.setQueryData(QK_CART, ctx.previous);
        const msg = err?.response?.data?.error || 'Cart update failed';
        toast.error(msg);
      },
      onSuccess: (cart) => {
        queryClient.setQueryData(QK_CART, cart);
      },
    });

  const addItemMutation = optimistic(({ productId, qty = 1 }) =>
    cartService.addItem({ productId, qty }),
  );
  const updateItemMutation = optimistic(({ productId, qty }) =>
    cartService.updateItem({ productId, qty }),
  );
  const removeItemMutation = optimistic((productId) =>
    cartService.removeItem(productId),
  );
  const clearMutation = optimistic(() => cartService.clear());

  return {
    addItem: ({ product, qty = 1 }) => {
      if (!isAuthenticated) {
        guestAdd(
          {
            _id: product._id,
            name: product.name,
            slug: product.slug,
            image: product.images?.[0] || product.image || null,
            price: product.price,
            stock: product.stock,
            vendor: product.vendorId
              ? { _id: product.vendorId._id, shopName: product.vendorId.shopName, slug: product.vendorId.slug }
              : product.vendor || null,
          },
          qty,
        );
        toast.success('Added to cart', { duration: 2200 });
        return;
      }
      addItemMutation.mutate(
        { productId: product._id, qty },
        {
          onSuccess: () => toast.success('Added to cart', { duration: 2200 }),
        },
      );
    },
    updateQty: ({ productId, qty }) => {
      if (!isAuthenticated) {
        guestUpdate(productId, qty);
        return;
      }
      updateItemMutation.mutate({ productId, qty });
    },
    remove: (productId) => {
      if (!isAuthenticated) {
        guestRemove(productId);
        return;
      }
      removeItemMutation.mutate(productId);
    },
    clear: () => {
      if (!isAuthenticated) {
        guestClear();
        return;
      }
      clearMutation.mutate();
    },
    addItemMutation,
    updateItemMutation,
    removeItemMutation,
    clearMutation,
  };
}

export const cartQueryKey = QK_CART;
