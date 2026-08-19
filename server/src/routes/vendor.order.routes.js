import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import {
  vendorListQuerySchema,
  updateStatusSchema,
} from '../validators/vendor.order.validator.js';
import {
  listOrders,
  getOrder,
  updateStatus,
  stats,
} from '../controllers/vendor.order.controller.js';

const router = Router();

router.get('/', validate(vendorListQuerySchema, 'query'), listOrders);
router.get('/stats', stats);
router.get('/:id', getOrder);
router.patch('/:id/status', validate(updateStatusSchema), updateStatus);

export default router;
