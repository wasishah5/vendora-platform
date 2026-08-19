import Joi from 'joi';

const objectId = Joi.string().regex(/^[a-f\d]{24}$/i);

export const createCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(50).required(),
  parent: objectId.allow('', null).optional(),
});

export const updateCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(50).optional(),
  parent: objectId.allow('', null).optional(),
  isActive: Joi.boolean().optional(),
}).min(1);

export const listCategoriesQuerySchema = Joi.object({
  isActive: Joi.boolean().optional(),
});
