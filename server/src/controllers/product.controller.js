import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createProduct,
  listVendorProducts,
  getVendorProduct,
  updateProduct,
  deleteProduct,
  listPublicProducts,
  getPublicProductBySlug,
  listProductsByVendorSlug,
} from '../services/product.service.js';

export const vendorCreate = asyncHandler(async (req, res) => {
  const product = await createProduct({
    vendorId: req.vendor._id,
    body: req.body,
    files: req.files,
  });
  res.status(201).json({ success: true, data: { product } });
});

export const vendorList = asyncHandler(async (req, res) => {
  const result = await listVendorProducts(req.vendor._id, req.query);
  res.json({ success: true, data: result });
});

export const vendorGetOne = asyncHandler(async (req, res) => {
  const product = await getVendorProduct(req.vendor._id, req.params.id);
  res.json({ success: true, data: { product } });
});

export const vendorUpdate = asyncHandler(async (req, res) => {
  const product = await updateProduct({
    vendorId: req.vendor._id,
    id: req.params.id,
    body: req.body,
    files: req.files,
  });
  res.json({ success: true, data: { product } });
});

export const vendorDelete = asyncHandler(async (req, res) => {
  const result = await deleteProduct({
    vendorId: req.vendor._id,
    id: req.params.id,
  });
  res.json({ success: true, data: result });
});

export const publicList = asyncHandler(async (req, res) => {
  const result = await listPublicProducts(req.query);
  res.json({ success: true, data: result });
});

export const publicGetBySlug = asyncHandler(async (req, res) => {
  const product = await getPublicProductBySlug(req.params.slug);
  res.json({ success: true, data: { product } });
});

export const publicVendorProducts = asyncHandler(async (req, res) => {
  const result = await listProductsByVendorSlug(req.params.vendorSlug, req.query);
  res.json({ success: true, data: result });
});
