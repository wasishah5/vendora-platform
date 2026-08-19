import Joi from 'joi';
import { VENDOR_STATUSES } from '../models/Vendor.js';

export const listVendorsQuerySchema = Joi.object({
  status: Joi.string().valid(...VENDOR_STATUSES, 'all').default('pending'),
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(20),
  q: Joi.string().trim().min(1).max(100).optional(),
});

export const rejectVendorSchema = Joi.object({
  reason: Joi.string().trim().min(3).max(500).required(),
});
