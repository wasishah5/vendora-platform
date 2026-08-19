import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { Vendor } from '../models/Vendor.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serialize(order) {
  const vendor = order.vendorId && typeof order.vendorId === 'object' && order.vendorId.shopName
    ? {
        _id: order.vendorId._id,
        shopName: order.vendorId.shopName,
        slug: order.vendorId.slug,
        logo: order.vendorId.logo,
      }
    : null;
  const buyer = order.buyerId && typeof order.buyerId === 'object' && order.buyerId.name
    ? { _id: order.buyerId._id, name: order.buyerId.name, email: order.buyerId.email }
    : null;
  return {
    _id: order._id,
    orderNumber: order.orderNumber,
    buyer,
    buyerId: buyer?._id || order.buyerId,
    vendor,
    vendorId: vendor?._id || order.vendorId,
    items: order.items,
    subtotal: order.subtotal,
    shippingFee: order.shippingFee,
    total: order.total,
    status: order.status,
    paymentMethod: order.paymentMethod || 'stripe',
    paymentStatus: order.paymentStatus,
    paymentIntentId: order.paymentIntentId,
    refundId: order.refundId || null,
    cancellationReason: order.cancellationReason || '',
    shippingAddress: order.shippingAddress,
    statusHistory: order.statusHistory,
    trackingNumber: order.trackingNumber,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function normalizeStatus(status) {
  if (!status) return null;
  return Array.isArray(status) ? status : [status];
}

// Cross-vendor admin order list. We resolve the vendor slug → _id and the
// buyer search → User _ids before hitting Order so each filter is an exact
// $in match (no expensive cross-collection regex).
export async function listOrders({
  status,
  vendor: vendorSlug,
  buyer: buyerQuery,
  paymentMethod,
  startDate,
  endDate,
  page = 1,
  limit = 20,
} = {}) {
  const filter = {};
  const statuses = normalizeStatus(status);
  if (statuses?.length) filter.status = { $in: statuses };
  if (paymentMethod) filter.paymentMethod = paymentMethod;

  if (vendorSlug) {
    const v = await Vendor.findOne({ slug: vendorSlug }).select('_id');
    if (!v) return { items: [], page, limit, total: 0, totalPages: 1 };
    filter.vendorId = v._id;
  }

  if (buyerQuery?.trim()) {
    const re = new RegExp(escapeRegex(buyerQuery.trim()), 'i');
    const users = await User.find({ $or: [{ name: re }, { email: re }] })
      .select('_id')
      .limit(500);
    if (users.length === 0) return { items: [], page, limit, total: 0, totalPages: 1 };
    filter.buyerId = { $in: users.map((u) => u._id) };
  }

  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Order.find(filter)
      .populate({ path: 'vendorId', select: 'shopName slug logo' })
      .populate({ path: 'buyerId', select: 'name email' })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  return {
    items: items.map(serialize),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getOrder(orderId) {
  if (!mongoose.isValidObjectId(orderId)) throw ApiError.notFound('Order not found');
  const order = await Order.findById(orderId)
    .populate({ path: 'vendorId', select: 'shopName slug logo' })
    .populate({ path: 'buyerId', select: 'name email' });
  if (!order) throw ApiError.notFound('Order not found');
  return serialize(order);
}
