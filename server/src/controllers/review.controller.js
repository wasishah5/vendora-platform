import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createReview,
  listForProduct,
  listMine,
  updateReview,
  deleteReview,
} from '../services/review.service.js';

export const create = asyncHandler(async (req, res) => {
  const review = await createReview(req.user.id, req.body);
  res.status(201).json({ success: true, data: { review } });
});

export const listProduct = asyncHandler(async (req, res) => {
  const result = await listForProduct(req.params.productId, req.query);
  res.json({ success: true, data: result });
});

export const myReviews = asyncHandler(async (req, res) => {
  const result = await listMine(req.user.id, req.query);
  res.json({ success: true, data: result });
});

export const update = asyncHandler(async (req, res) => {
  const review = await updateReview(req.user.id, req.params.id, req.body);
  res.json({ success: true, data: { review } });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await deleteReview(req.user.id, req.params.id);
  res.json({ success: true, data: result });
});
