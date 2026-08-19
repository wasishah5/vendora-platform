import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { addItemSchema, patchItemSchema } from '../validators/cart.validator.js';
import {
  getMyCart,
  addCartItem,
  patchCartItem,
  deleteCartItem,
  clearMyCart,
} from '../controllers/cart.controller.js';

const router = Router();

router.use(requireAuth, requireRole('buyer'));

router.get('/', getMyCart);
router.post('/items', validate(addItemSchema), addCartItem);
router.patch('/items/:productId', validate(patchItemSchema), patchCartItem);
router.delete('/items/:productId', deleteCartItem);
router.delete('/', clearMyCart);

export default router;
