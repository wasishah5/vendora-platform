import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listPublicVendors,
  getPublicVendorBySlug,
  listFeaturedProducts,
  listTopRatedProducts,
  listFeaturedCategories,
} from '../services/public.vendor.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await listPublicVendors(req.query);
  res.json({ success: true, data: result });
});

export const getBySlug = asyncHandler(async (req, res) => {
  const vendor = await getPublicVendorBySlug(req.params.slug);
  res.json({ success: true, data: { vendor } });
});

export const featuredProducts = asyncHandler(async (_req, res) => {
  const items = await listFeaturedProducts();
  res.json({ success: true, data: { items } });
});

export const topRatedProducts = asyncHandler(async (_req, res) => {
  const items = await listTopRatedProducts();
  res.json({ success: true, data: { items } });
});

export const featuredCategories = asyncHandler(async (_req, res) => {
  const items = await listFeaturedCategories();
  res.json({ success: true, data: { items } });
});
