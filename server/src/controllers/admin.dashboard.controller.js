import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getStats,
  getSalesReport,
  getTopProducts,
  getTopVendors,
} from '../services/admin.stats.service.js';
import {
  listUsers,
  getUser,
  suspendUser,
  unsuspendUser,
} from '../services/admin.users.service.js';
import {
  listOrders,
  getOrder,
} from '../services/admin.orders.service.js';

export const stats = asyncHandler(async (_req, res) => {
  const data = await getStats();
  res.json({ success: true, data });
});

export const usersIndex = asyncHandler(async (req, res) => {
  const data = await listUsers(req.query);
  res.json({ success: true, data });
});

export const userDetail = asyncHandler(async (req, res) => {
  const user = await getUser(req.params.id);
  res.json({ success: true, data: { user } });
});

export const usersSuspend = asyncHandler(async (req, res) => {
  const user = await suspendUser(req.user.id, req.params.id);
  res.json({ success: true, data: { user } });
});

export const usersUnsuspend = asyncHandler(async (req, res) => {
  const user = await unsuspendUser(req.params.id);
  res.json({ success: true, data: { user } });
});

export const ordersIndex = asyncHandler(async (req, res) => {
  const data = await listOrders(req.query);
  res.json({ success: true, data });
});

export const orderDetail = asyncHandler(async (req, res) => {
  const order = await getOrder(req.params.id);
  res.json({ success: true, data: { order } });
});

export const reportsSales = asyncHandler(async (req, res) => {
  const items = await getSalesReport(req.query);
  res.json({ success: true, data: { items } });
});

export const reportsTopProducts = asyncHandler(async (req, res) => {
  const items = await getTopProducts(req.query);
  res.json({ success: true, data: { items } });
});

export const reportsTopVendors = asyncHandler(async (req, res) => {
  const items = await getTopVendors(req.query);
  res.json({ success: true, data: { items } });
});
