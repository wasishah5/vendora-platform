import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import vendorRoutes from './admin.vendor.routes.js';
import categoryRoutes from './admin.category.routes.js';
import dashboardRoutes from './admin.dashboard.routes.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));
router.use('/vendors', vendorRoutes);
router.use('/categories', categoryRoutes);
// Dashboard, users, cross-vendor orders, reports — mounted at the admin
// router root so paths read as /api/v1/admin/stats etc.
router.use('/', dashboardRoutes);

export default router;
