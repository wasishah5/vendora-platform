import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import vendorRoutes from './vendor.routes.js';
import adminRoutes from './admin.routes.js';
import publicCategoryRoutes from './public.category.routes.js';
import publicProductRoutes from './public.product.routes.js';
import publicVendorRoutes from './public.vendor.routes.js';
import cartRoutes from './cart.routes.js';
import wishlistRoutes from './wishlist.routes.js';
import userRoutes from './user.routes.js';
import checkoutRoutes from './checkout.routes.js';
import orderRoutes from './order.routes.js';
import reviewRoutes from './review.routes.js';
import notificationRoutes from './notification.routes.js';
import recommendationsRoutes from './recommendations.routes.js';
import chatRoutes from './chat.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/vendor', vendorRoutes);
router.use('/admin', adminRoutes);
router.use('/categories', publicCategoryRoutes);
router.use('/products', publicProductRoutes);
router.use('/vendors', publicVendorRoutes);
router.use('/cart', cartRoutes);
router.use('/wishlist', wishlistRoutes);
router.use('/users', userRoutes);
router.use('/checkout', checkoutRoutes);
router.use('/orders', orderRoutes);
router.use('/reviews', reviewRoutes);
router.use('/notifications', notificationRoutes);
router.use('/recommendations', recommendationsRoutes);
router.use('/chat', chatRoutes);

export default router;
