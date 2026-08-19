import Joi from 'joi';

const phone = Joi.string().trim().min(5).max(30);

export const createAddressSchema = Joi.object({
  label: Joi.string().trim().min(2).max(30).required(),
  fullName: Joi.string().trim().min(2).max(100).required(),
  phone: phone.required(),
  line1: Joi.string().trim().min(5).max(200).required(),
  line2: Joi.string().trim().max(200).allow('', null).optional(),
  city: Joi.string().trim().min(1).max(80).required(),
  province: Joi.string().trim().min(1).max(80).required(),
  postalCode: Joi.string().trim().min(1).max(20).required(),
  country: Joi.string().trim().min(2).max(80).default('Pakistan'),
  isDefault: Joi.boolean().default(false),
});

// PATCH accepts a subset; require at least one field so empty PATCHes don't
// quietly succeed.
export const updateAddressSchema = Joi.object({
  label: Joi.string().trim().min(2).max(30).optional(),
  fullName: Joi.string().trim().min(2).max(100).optional(),
  phone: phone.optional(),
  line1: Joi.string().trim().min(5).max(200).optional(),
  line2: Joi.string().trim().max(200).allow('', null).optional(),
  city: Joi.string().trim().min(1).max(80).optional(),
  province: Joi.string().trim().min(1).max(80).optional(),
  postalCode: Joi.string().trim().min(1).max(20).optional(),
  country: Joi.string().trim().min(2).max(80).optional(),
  isDefault: Joi.boolean().optional(),
}).min(1);
