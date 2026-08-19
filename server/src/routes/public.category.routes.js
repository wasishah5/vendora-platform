import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { listCategoriesQuerySchema } from '../validators/category.validator.js';
import { list } from '../controllers/category.controller.js';
import { featuredCategories } from '../controllers/public.vendor.controller.js';

const router = Router();

router.get('/', validate(listCategoriesQuerySchema, 'query'), list);
router.get('/featured', featuredCategories);

export default router;
