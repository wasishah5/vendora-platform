import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createPaymentIntentLimiter } from '../middleware/rateLimit.js';
import {
  createPaymentIntentSchema,
  placeCodOrderSchema,
} from '../validators/checkout.validator.js';
import {
  createPaymentIntent,
  placeCod,
} from '../controllers/checkout.controller.js';

// NB: the Stripe webhook is mounted directly on the app in app.js (it needs
// express.raw() instead of express.json() for signature verification) — it
// is NOT routed through here. Anything you add to this router runs through
// the global JSON body parser like normal.
const router = Router();

router.use(requireAuth, requireRole('buyer'));

router.post(
  '/create-payment-intent',
  createPaymentIntentLimiter,
  validate(createPaymentIntentSchema),
  createPaymentIntent,
);

// COD path — same rate limit as the Stripe one. No webhook involved; the
// service does the order create + stock decrement + cart clear inline.
router.post(
  '/place-cod',
  createPaymentIntentLimiter,
  validate(placeCodOrderSchema),
  placeCod,
);

export default router;
