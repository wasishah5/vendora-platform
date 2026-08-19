import Joi from 'joi';

export const listVendorsQuerySchema = Joi.object({
  q: Joi.string().trim().min(1).max(100).optional(),
  category: Joi.string().trim().min(1).max(80).optional(),
  sort: Joi.string().valid('newest', 'name', 'rating').default('newest'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});
