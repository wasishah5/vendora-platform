import Joi from 'joi';

const objectId = Joi.string().hex().length(24);

export const createReviewSchema = Joi.object({
  productId: objectId.required(),
  orderId: objectId.required(),
  rating: Joi.number().integer().min(1).max(5).required(),
  title: Joi.string().trim().min(3).max(100).required(),
  comment: Joi.string().trim().min(10).max(1000).required(),
});

// PATCH lets buyers edit any subset of their review's mutable fields. We
// require at least one field so we can return 400 instead of silently doing
// nothing on an empty body.
export const updateReviewSchema = Joi.object({
  rating: Joi.number().integer().min(1).max(5),
  title: Joi.string().trim().min(3).max(100),
  comment: Joi.string().trim().min(10).max(1000),
}).min(1);

export const listForProductQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(10),
  sort: Joi.string().valid('newest', 'highest', 'lowest').default('newest'),
});

export const myReviewsQuerySchema = Joi.object({
  orderId: objectId.optional(),
});
