import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { uploadArray } from '../middleware/upload.js';
import {
  createProductSchema,
  updateProductSchema,
  vendorListProductsQuerySchema,
} from '../validators/product.validator.js';
import {
  vendorCreate,
  vendorList,
  vendorGetOne,
  vendorUpdate,
  vendorDelete,
} from '../controllers/product.controller.js';

const router = Router();

// Cloudinary subfolder hint. On create we don't yet have a productId, so all
// new uploads land under `products/_new`; on update we nest under the id.
const folderForCreate = (req, _res, next) => {
  req.uploadFolder = 'products/_new';
  next();
};
const folderForUpdate = (req, _res, next) => {
  req.uploadFolder = `products/${req.params.id}`;
  next();
};

router.get('/', validate(vendorListProductsQuerySchema, 'query'), vendorList);
router.get('/:id', vendorGetOne);
router.post(
  '/',
  folderForCreate,
  uploadArray('images', 5),
  validate(createProductSchema),
  vendorCreate,
);
router.patch(
  '/:id',
  folderForUpdate,
  uploadArray('images', 5),
  validate(updateProductSchema),
  vendorUpdate,
);
router.delete('/:id', vendorDelete);

export default router;
