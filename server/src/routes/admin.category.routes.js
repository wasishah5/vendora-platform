import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { upload } from '../middleware/upload.js';
import {
  createCategorySchema,
  updateCategorySchema,
  listCategoriesQuerySchema,
} from '../validators/category.validator.js';
import {
  create,
  list,
  getOne,
  update,
  remove,
} from '../controllers/category.controller.js';
import { ApiError } from '../utils/ApiError.js';
import multer from 'multer';

// Wrap multer's single-file middleware so its errors flow through ApiError.
function singleImage(field) {
  const handler = (req, _res, next) => {
    req.uploadFolder = 'categories';
    next();
  };
  const inner = upload.single(field);
  return [
    handler,
    (req, res, next) => {
      inner(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError) {
          return next(ApiError.badRequest(`Upload error: ${err.message}`));
        }
        if (err instanceof ApiError) return next(err);
        return next(ApiError.badRequest(err.message || 'Upload failed'));
      });
    },
  ];
}

const router = Router();

router.get('/', validate(listCategoriesQuerySchema, 'query'), list);
router.get('/:id', getOne);
router.post(
  '/',
  ...singleImage('image'),
  validate(createCategorySchema),
  create,
);
router.patch(
  '/:id',
  ...singleImage('image'),
  validate(updateCategorySchema),
  update,
);
router.delete('/:id', remove);

export default router;
