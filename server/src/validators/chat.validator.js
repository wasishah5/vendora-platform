import Joi from 'joi';

const objectId = Joi.string().hex().length(24);

export const startConversationSchema = Joi.object({
  vendorId: objectId.required(),
  orderId: objectId.optional(),
});

export const sendMessageSchema = Joi.object({
  body: Joi.string().trim().min(1).max(2000).required(),
});
