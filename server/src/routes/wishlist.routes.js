import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  getMyWishlist,
  addWishlistItem,
  deleteWishlistItem,
  moveWishlistItemToCart,
} from '../controllers/wishlist.controller.js';

const router = Router();

router.use(requireAuth, requireRole('buyer'));

router.get('/', getMyWishlist);
router.post('/:productId', addWishlistItem);
router.delete('/:productId', deleteWishlistItem);
router.post('/:productId/move-to-cart', moveWishlistItemToCart);

export default router;
