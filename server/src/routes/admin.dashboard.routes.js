import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import {
  usersListQuerySchema,
  adminOrdersListQuerySchema,
  reportsRangeSchema,
} from '../validators/admin.dashboard.validator.js';
import {
  stats,
  usersIndex,
  userDetail,
  usersSuspend,
  usersUnsuspend,
  ordersIndex,
  orderDetail,
  reportsSales,
  reportsTopProducts,
  reportsTopVendors,
} from '../controllers/admin.dashboard.controller.js';

const router = Router();

router.get('/stats', stats);

router.get('/users', validate(usersListQuerySchema, 'query'), usersIndex);
router.get('/users/:id', userDetail);
router.patch('/users/:id/suspend', usersSuspend);
router.patch('/users/:id/unsuspend', usersUnsuspend);

router.get('/orders', validate(adminOrdersListQuerySchema, 'query'), ordersIndex);
router.get('/orders/:id', orderDetail);

router.get('/reports/sales', validate(reportsRangeSchema, 'query'), reportsSales);
router.get('/reports/top-products', validate(reportsRangeSchema, 'query'), reportsTopProducts);
router.get('/reports/top-vendors', validate(reportsRangeSchema, 'query'), reportsTopVendors);

export default router;
