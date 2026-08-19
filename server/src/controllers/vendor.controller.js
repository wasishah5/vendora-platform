import { asyncHandler } from '../utils/asyncHandler.js';
import { applyAsVendor, getMyVendor } from '../services/vendor.service.js';

export const apply = asyncHandler(async (req, res) => {
  const vendor = await applyAsVendor({
    userId: req.user.id,
    body: req.body,
    files: req.files,
  });
  res.status(201).json({ success: true, data: { vendor } });
});

export const me = asyncHandler(async (req, res) => {
  const vendor = await getMyVendor(req.user.id);
  res.json({ success: true, data: { vendor } });
});
