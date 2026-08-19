import Joi from 'joi';

export const listNotificationsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
  filter: Joi.string().valid('all', 'unread', 'read').default('all'),
});
