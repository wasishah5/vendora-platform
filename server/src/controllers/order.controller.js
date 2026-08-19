import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listMyOrders,
  getMyOrder,
  listOrdersByPaymentIntent,
  cancelMyOrder,
} from '../services/order.service.js';

export const myOrders = asyncHandler(async (req, res) => {
  const result = await listMyOrders(req.user.id, req.query);
  res.json({ success: true, data: result });
});

export const myOrder = asyncHandler(async (req, res) => {
  const order = await getMyOrder(req.user.id, req.params.id);
  res.json({ success: true, data: { order } });
});

export const myOrdersByPaymentIntent = asyncHandler(async (req, res) => {
  const result = await listOrdersByPaymentIntent(req.user.id, req.params.paymentIntentId);
  res.json({ success: true, data: result });
});

export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await cancelMyOrder(req.user.id, req.params.id, req.body);
  res.json({ success: true, data: { order } });
});
