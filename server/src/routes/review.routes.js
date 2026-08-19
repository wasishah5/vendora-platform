import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createReviewSchema,
  updateReviewSchema,
  listForProductQuerySchema,
  myReviewsQuerySchema,
} from '../validators/review.validator.js';
import {
  create,
  listProduct,
  myReviews,
  update,
  remove,
} from '../controllers/review.controller.js';

const router = Router();

// Public — product detail page lists every review.
router.get(
  '/product/:productId',
  validate(listForProductQuerySchema, 'query'),
  listProduct,
);

// Buyer-only writes. PATCH/DELETE additionally check ownership inside the
// service so an authed-but-not-author user gets a 403, not a 404.
router.use(requireAuth);

router.get('/mine', requireRole('buyer'), validate(myReviewsQuerySchema, 'query'), myReviews);
router.post('/', requireRole('buyer'), validate(createReviewSchema), create);
router.patch('/:id', validate(updateReviewSchema), update);
router.delete('/:id', remove);

export default router;
