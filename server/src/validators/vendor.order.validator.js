import Joi from 'joi';
import { ORDER_STATUSES } from '../models/Order.js';

export const vendorListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
  status: Joi.alternatives()
    .try(
      Joi.array().items(Joi.string().valid(...ORDER_STATUSES)),
      Joi.string().valid(...ORDER_STATUSES),
    )
    .optional(),
  search: Joi.string().trim().allow('').max(120).optional(),
  sort: Joi.string().valid('newest', 'oldest_pending').default('newest'),
});

// Vendor status update. We accept the *target* status; the service layer
// validates the transition. trackingNumber is required when target=shipped
// (enforced both here and in the service for defense in depth).
export const updateStatusSchema = Joi.object({
  status: Joi.string().valid('processing', 'shipped', 'delivered').required(),
  note: Joi.string().trim().allow('').max(500).optional(),
  trackingNumber: Joi.string().trim().min(3).max(60).optional(),
}).custom((value, helpers) => {
  if (value.status === 'shipped' && !value.trackingNumber) {
    return helpers.error('any.custom', {
      message: 'trackingNumber is required when transitioning to shipped',
    });
  }
  return value;
}, 'tracking number required for shipped');
