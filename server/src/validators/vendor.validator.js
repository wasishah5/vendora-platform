import Joi from 'joi';

export const applyVendorSchema = Joi.object({
  shopName: Joi.string().trim().min(2).max(120).required(),
  description: Joi.string().trim().min(20).max(2000).required(),
  nicNumber: Joi.string().trim().min(5).max(50).required(),
});
