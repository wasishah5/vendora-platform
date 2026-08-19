import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getSimilar,
  getForYou,
  getTrending,
} from '../services/recommendations.service.js';

export const similar = asyncHandler(async (req, res) => {
  const items = await getSimilar(req.params.productId, 8);
  res.json({ success: true, data: { items } });
});

export const forYou = asyncHandler(async (req, res) => {
  const items = await getForYou(req.user.id, 12);
  res.json({ success: true, data: { items } });
});

export const trending = asyncHandler(async (_req, res) => {
  const items = await getTrending(12);
  res.json({ success: true, data: { items } });
});
