import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  similar,
  forYou,
  trending,
} from '../controllers/recommendations.controller.js';

const router = Router();

// Public — no auth gate, surfaced under product detail and home rails.
router.get('/similar/:productId', similar);
router.get('/trending', trending);

// Personalised — buyer only.
router.get('/for-you', requireAuth, requireRole('buyer'), forYou);

export default router;
