import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import {
  listVendorsQuerySchema,
  rejectVendorSchema,
} from '../validators/admin.validator.js';
import {
  list,
  getOne,
  approve,
  reject,
  suspend,
} from '../controllers/admin.vendor.controller.js';

const router = Router();

router.get('/', validate(listVendorsQuerySchema, 'query'), list);
router.get('/:id', getOne);
router.patch('/:id/approve', approve);
router.patch('/:id/reject', validate(rejectVendorSchema), reject);
router.patch('/:id/suspend', suspend);

export default router;
