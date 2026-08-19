import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listVendors,
  getVendorById,
  approveVendor,
  rejectVendor,
  suspendVendor,
} from '../services/admin.vendor.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await listVendors(req.query);
  res.json({ success: true, data: result });
});

export const getOne = asyncHandler(async (req, res) => {
  const vendor = await getVendorById(req.params.id);
  res.json({ success: true, data: { vendor } });
});

export const approve = asyncHandler(async (req, res) => {
  const vendor = await approveVendor(req.params.id, req.user.id);
  res.json({ success: true, data: { vendor } });
});

export const reject = asyncHandler(async (req, res) => {
  const vendor = await rejectVendor(req.params.id, req.user.id, req.body.reason);
  res.json({ success: true, data: { vendor } });
});

export const suspend = asyncHandler(async (req, res) => {
  const vendor = await suspendVendor(req.params.id, req.user.id);
  res.json({ success: true, data: { vendor } });
});
