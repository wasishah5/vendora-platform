import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
  moveToCart,
} from '../services/wishlist.service.js';
import { getCart } from '../services/cart.service.js';

export const getMyWishlist = asyncHandler(async (req, res) => {
  const wishlist = await getWishlist(req.user.id);
  res.json({ success: true, data: { wishlist } });
});

export const addWishlistItem = asyncHandler(async (req, res) => {
  const wishlist = await addToWishlist(req.user.id, req.params.productId);
  res.json({ success: true, data: { wishlist } });
});

export const deleteWishlistItem = asyncHandler(async (req, res) => {
  const wishlist = await removeFromWishlist(req.user.id, req.params.productId);
  res.json({ success: true, data: { wishlist } });
});

export const moveWishlistItemToCart = asyncHandler(async (req, res) => {
  const { wishlist } = await moveToCart(req.user.id, req.params.productId);
  // Return the cart too so the client can update its drawer in one round trip.
  const cart = await getCart(req.user.id);
  res.json({ success: true, data: { wishlist, cart } });
});
