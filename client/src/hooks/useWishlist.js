import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { wishlistService } from '../services/wishlist.service.js';
import { useAuthStore } from '../stores/authStore.js';
import { toast } from '../components/ui/Toast.jsx';
import { cartQueryKey } from './useCart.js';

const QK_WISHLIST = ['wishlist', 'me'];

export function useWishlist() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const query = useQuery({
    queryKey: QK_WISHLIST,
    queryFn: wishlistService.get,
    enabled: isAuthenticated,
    staleTime: 30_000,
  });
  return {
    loggedIn: isAuthenticated,
    loading: query.isLoading,
    items: query.data?.items || [],
    count: query.data?.count || 0,
    productIdSet: new Set((query.data?.items || []).map((i) => String(i._id))),
  };
}

export function useWishlistMutations() {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const addMutation = useMutation({
    mutationFn: (productId) => wishlistService.add(productId),
    onSuccess: (wishlist) => queryClient.setQueryData(QK_WISHLIST, wishlist),
    onError: (err) =>
      toast.error(err?.response?.data?.error || 'Could not add to wishlist'),
  });

  const removeMutation = useMutation({
    mutationFn: (productId) => wishlistService.remove(productId),
    onSuccess: (wishlist) => queryClient.setQueryData(QK_WISHLIST, wishlist),
    onError: (err) =>
      toast.error(err?.response?.data?.error || 'Could not remove from wishlist'),
  });

  const moveMutation = useMutation({
    mutationFn: (productId) => wishlistService.moveToCart(productId),
    onSuccess: ({ wishlist, cart }) => {
      queryClient.setQueryData(QK_WISHLIST, wishlist);
      queryClient.setQueryData(cartQueryKey, cart);
    },
    onError: (err) =>
      toast.error(err?.response?.data?.error || 'Could not move to cart'),
  });

  return {
    add: (productId) => {
      if (!isAuthenticated) {
        toast.info('Sign in to save items to your wishlist');
        return;
      }
      addMutation.mutate(productId);
    },
    remove: (productId) => {
      if (!isAuthenticated) return;
      removeMutation.mutate(productId);
    },
    toggle: (productId, isInWishlist) => {
      if (!isAuthenticated) {
        toast.info('Sign in to save items to your wishlist');
        return;
      }
      if (isInWishlist) removeMutation.mutate(productId);
      else
        addMutation.mutate(productId, {
          onSuccess: () => toast.success('Saved to wishlist', { duration: 2000 }),
        });
    },
    moveToCart: (productId) => moveMutation.mutate(productId),
    addMutation,
    removeMutation,
    moveMutation,
  };
}

export const wishlistQueryKey = QK_WISHLIST;
