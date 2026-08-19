import Joi from 'joi';

const objectId = Joi.string().regex(/^[a-f\d]{24}$/i);

export const createPaymentIntentSchema = Joi.object({
  addressId: objectId.required(),
});

export const placeCodOrderSchema = Joi.object({
  addressId: objectId.required(),
});
