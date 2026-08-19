import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { publicListProductsQuerySchema } from '../validators/product.validator.js';
import {
  publicList,
  publicGetBySlug,
  publicVendorProducts,
} from '../controllers/product.controller.js';
import {
  featuredProducts,
  topRatedProducts,
} from '../controllers/public.vendor.controller.js';

const router = Router();

router.get('/', validate(publicListProductsQuerySchema, 'query'), publicList);
// /featured + /top-rated must be declared before /:slug so they aren't
// swallowed by the slug route.
router.get('/featured', featuredProducts);
router.get('/top-rated', topRatedProducts);
router.get('/vendor/:vendorSlug/products', publicVendorProducts);
router.get('/:slug', publicGetBySlug);

export default router;
