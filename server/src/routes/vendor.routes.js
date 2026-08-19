import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireApprovedVendor } from '../middleware/vendor.js';
import { validate } from '../middleware/validate.js';
import { uploadFields } from '../middleware/upload.js';
import { applyVendorSchema } from '../validators/vendor.validator.js';
import { apply, me } from '../controllers/vendor.controller.js';
import productRoutes from './vendor.product.routes.js';
import vendorOrderRoutes from './vendor.order.routes.js';

const router = Router();

router.use(requireAuth, requireRole('vendor'));

router.post(
  '/apply',
  uploadFields([
    { name: 'logo', maxCount: 1 },
    { name: 'nicImage', maxCount: 1 },
  ]),
  validate(applyVendorSchema),
  apply,
);

router.get('/me', me);

// Product management — gated to approved vendors only.
router.use('/products', requireApprovedVendor, productRoutes);
router.use('/orders', requireApprovedVendor, vendorOrderRoutes);

export default router;
