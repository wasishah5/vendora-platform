import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { listVendorsQuerySchema } from '../validators/public.vendor.validator.js';
import { list, getBySlug } from '../controllers/public.vendor.controller.js';

const router = Router();

router.get('/', validate(listVendorsQuerySchema, 'query'), list);
router.get('/:slug', getBySlug);

export default router;
