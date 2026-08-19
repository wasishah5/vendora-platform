import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createAddressSchema,
  updateAddressSchema,
} from '../validators/address.validator.js';
import {
  list,
  create,
  patch,
  remove,
  setDefault,
} from '../controllers/address.controller.js';

const router = Router();

// /api/v1/users/me/* — buyer, vendor, admin all manage their own addresses.
router.use(requireAuth);

router.get('/me/addresses', list);
router.post('/me/addresses', validate(createAddressSchema), create);
router.patch('/me/addresses/:id', validate(updateAddressSchema), patch);
router.delete('/me/addresses/:id', remove);
router.patch('/me/addresses/:id/set-default', setDefault);

export default router;
