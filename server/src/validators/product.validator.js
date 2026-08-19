import Joi from 'joi';
import { PRODUCT_STATUSES } from '../models/Product.js';

const objectId = Joi.string().regex(/^[a-f\d]{24}$/i);

// Multipart numeric fields arrive as strings — accept either form via
// Joi's `convert: true` (already enabled in the validate middleware).
const num = Joi.number();
const intnum = Joi.number().integer();

export const createProductSchema = Joi.object({
  name: Joi.string().trim().min(3).max(120).required(),
  description: Joi.string().trim().min(20).max(5000).required(),
  price: num.min(0).required(),
  compareAtPrice: num.min(0).optional().allow('', null),
  stock: intnum.min(0).required(),
  categoryId: objectId.required(),
  status: Joi.string().valid('active', 'draft').default('draft'),
});

// Update accepts a subset, plus an `imagesToRemove` list (publicIds) which
// the controller pairs with newly-uploaded files.
export const updateProductSchema = Joi.object({
  name: Joi.string().trim().min(3).max(120).optional(),
  description: Joi.string().trim().min(20).max(5000).optional(),
  price: num.min(0).optional(),
  compareAtPrice: num.min(0).optional().allow('', null),
  stock: intnum.min(0).optional(),
  categoryId: objectId.optional(),
  status: Joi.string().valid('active', 'draft').optional(),
  // Multipart sends arrays as repeated keys OR a single string — accept both.
  imagesToRemove: Joi.alternatives()
    .try(Joi.array().items(Joi.string()), Joi.string())
    .optional(),
}).min(1);

export const vendorListProductsQuerySchema = Joi.object({
  q: Joi.string().trim().min(1).max(100).optional(),
  status: Joi.string().valid(...PRODUCT_STATUSES, 'all').default('all'),
  category: objectId.optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  sort: Joi.string()
    .valid('newest', 'oldest', 'price_asc', 'price_desc')
    .default('newest'),
});

export const publicListProductsQuerySchema = Joi.object({
  q: Joi.string().trim().min(1).max(100).optional(),
  category: Joi.string().trim().min(1).max(800).optional(), // slug or comma-separated slug list
  vendor: Joi.string().trim().min(1).max(80).optional(), // slug
  minPrice: num.min(0).optional(),
  maxPrice: num.min(0).optional(),
  minRating: num.min(0).max(5).optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  sort: Joi.string()
    .valid('newest', 'price_asc', 'price_desc', 'rating', 'relevance')
    .default('newest'),
}).custom((value, helpers) => {
  if (value.sort === 'relevance' && !value.q) {
    return helpers.error('any.invalid', {
      message: 'sort=relevance requires a search query (q)',
    });
  }
  return value;
}, 'sort/q coupling');
