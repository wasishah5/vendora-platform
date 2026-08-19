import Joi from 'joi';

const objectId = Joi.string().regex(/^[a-f\d]{24}$/i);

export const addItemSchema = Joi.object({
  productId: objectId.required(),
  qty: Joi.number().integer().min(1).max(99).required(),
});

// PATCH allows qty=0 → remove. Bounds checks happen here, but the actual
// stock comparison lives in the service since it needs the live product.
export const patchItemSchema = Joi.object({
  qty: Joi.number().integer().min(0).max(99).required(),
});
