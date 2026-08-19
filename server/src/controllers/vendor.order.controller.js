import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listVendorOrders,
  getVendorOrder,
  updateVendorOrderStatus,
  getVendorStats,
} from '../services/vendor.order.service.js';

export const listOrders = asyncHandler(async (req, res) => {
  const result = await listVendorOrders(req.vendor._id, req.query);
  res.json({ success: true, data: result });
});

export const getOrder = asyncHandler(async (req, res) => {
  const order = await getVendorOrder(req.vendor._id, req.params.id);
  res.json({ success: true, data: { order } });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const order = await updateVendorOrderStatus(
    req.vendor._id,
    req.params.id,
    req.user.id,
    req.body,
  );
  res.json({ success: true, data: { order } });
});

export const stats = asyncHandler(async (req, res) => {
  const data = await getVendorStats(req.vendor._id);
  res.json({ success: true, data });
});
