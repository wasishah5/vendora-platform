import Joi from 'joi';
import { ORDER_STATUSES } from '../models/Order.js';

// Buyer-facing list filter. `status` may be a single value or an array; Joi
// coerces ?status=paid&status=shipped into an array of strings, then we
// validate each entry is a known status.
export const buyerListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
  status: Joi.alternatives()
    .try(
      Joi.array().items(Joi.string().valid(...ORDER_STATUSES)),
      Joi.string().valid(...ORDER_STATUSES),
    )
    .optional(),
});

export const cancelOrderSchema = Joi.object({
  reason: Joi.string().trim().min(5).max(300).required(),
});
