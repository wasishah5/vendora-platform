import Joi from 'joi';
import { ORDER_STATUSES } from '../models/Order.js';
import { USER_ROLES, USER_STATUSES } from '../models/User.js';

const objectId = Joi.string().hex().length(24);

export const usersListQuerySchema = Joi.object({
  role: Joi.string().valid(...USER_ROLES).optional(),
  status: Joi.string().valid(...USER_STATUSES).optional(),
  q: Joi.string().trim().allow('').max(120).optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  sort: Joi.string().valid('newest', 'name').default('newest'),
});

export const adminOrdersListQuerySchema = Joi.object({
  status: Joi.alternatives()
    .try(
      Joi.array().items(Joi.string().valid(...ORDER_STATUSES)),
      Joi.string().valid(...ORDER_STATUSES),
    )
    .optional(),
  vendor: Joi.string().trim().max(120).optional(), // vendor slug
  buyer: Joi.string().trim().max(120).optional(), // buyer name search
  paymentMethod: Joi.string().valid('stripe', 'cod').optional(),
  startDate: Joi.date().iso().optional(),
  endDate: Joi.date().iso().optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const reportsRangeSchema = Joi.object({
  startDate: Joi.date().iso().optional(),
  endDate: Joi.date().iso().optional(),
  groupBy: Joi.string().valid('day', 'week', 'month').default('day'),
  metric: Joi.string().valid('revenue', 'units', 'orders').optional(),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

// Path-param helpers
export const userIdParamSchema = Joi.object({
  id: objectId.required(),
});
