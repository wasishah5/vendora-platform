import { useQueryClient } from '@tanstack/react-query';
import { cartService } from '../services/cart.service.js';
import { readGuestCart, clearGuestCart } from '../stores/cartStore.js';
import { cartQueryKey } from './useCart.js';
import { toast } from '../components/ui/Toast.jsx';

// Best-effort merge: POST each guest item to /cart/items in sequence,
// swallowing per-item errors (most likely stock changes between guest add
// and login). Surfaces a single toast at the end so the user knows the
// merge happened, and primes the React Query cache with the final cart.
export function useGuestCartSync() {
  const queryClient = useQueryClient();

  return async function sync() {
    const guest = readGuestCart();
    if (!guest.items?.length) return;

    let merged = 0;
    let lastCart = null;
    for (const item of guest.items) {
      try {
        lastCart = await cartService.addItem({
          productId: item.productId,
          qty: item.qty,
        });
        merged += 1;
      } catch {
        // skip — out of stock, removed product, etc.
      }
    }

    clearGuestCart();
    if (lastCart) {
      queryClient.setQueryData(cartQueryKey, lastCart);
    } else {
      queryClient.invalidateQueries({ queryKey: cartQueryKey });
    }

    if (merged > 0) {
      toast.success(
        merged === 1 ? 'Cart synced (1 item)' : `Cart synced (${merged} items)`,
      );
    }
  };
}
