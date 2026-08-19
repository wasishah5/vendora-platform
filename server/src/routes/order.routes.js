import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  buyerListQuerySchema,
  cancelOrderSchema,
} from '../validators/order.validator.js';
import {
  myOrders,
  myOrder,
  myOrdersByPaymentIntent,
  cancelOrder,
} from '../controllers/order.controller.js';

const router = Router();

router.use(requireAuth, requireRole('buyer'));

router.get('/', validate(buyerListQuerySchema, 'query'), myOrders);
router.get('/by-payment-intent/:paymentIntentId', myOrdersByPaymentIntent);
router.get('/:id', myOrder);
router.post('/:id/cancel', validate(cancelOrderSchema), cancelOrder);

export default router;
