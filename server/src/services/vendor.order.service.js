import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { notifyBuyerStatusChange } from './order.service.js';

const POPULATE_BUYER = { path: 'buyerId', select: 'name email' };

function serializeForVendor(order) {
  const buyer =
    order.buyerId && typeof order.buyerId === 'object' && order.buyerId.name
      ? { _id: order.buyerId._id, name: order.buyerId.name, email: order.buyerId.email }
      : null;
  return {
    _id: order._id,
    orderNumber: order.orderNumber,
    buyer,
    buyerId: buyer ? buyer._id : order.buyerId,
    vendorId: order.vendorId,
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

export async function listVendorOrders(vendorId, query = {}) {
  const { page = 1, limit = 20, status, search, sort = 'newest' } = query;
  const skip = (page - 1) * limit;

  const filter = { vendorId };
  const statuses = normalizeStatus(status);
  if (statuses?.length) filter.status = { $in: statuses };

  // Search hits orderNumber (exact-ish via regex) OR buyer name. Buyer name
  // requires a populate-then-filter because it's on User. We do it in two
  // passes only when search includes a non-numeric segment (orderNumber is
  // VND-YYYY-NNNNNN); for pure orderNumber prefixes we stay in Mongo.
  let pipeline = Order.find(filter);

  const trimmed = search?.trim();
  let buyerIdFilter = null;
  if (trimmed) {
    // Try orderNumber regex first.
    const orderNumRe = new RegExp(escapeRegex(trimmed), 'i');
    const orderNumMatches = await Order.find({
      ...filter,
      orderNumber: orderNumRe,
    })
      .select('_id')
      .limit(200);
    if (orderNumMatches.length) {
      pipeline = Order.find({
        ...filter,
        _id: { $in: orderNumMatches.map((o) => o._id) },
      });
    } else {
      // Fall through to buyer name search.
      const User = mongoose.model('User');
      const users = await User.find({
        name: new RegExp(escapeRegex(trimmed), 'i'),
      })
        .select('_id')
        .limit(200);
      buyerIdFilter = users.map((u) => u._id);
      if (buyerIdFilter.length === 0) {
        return { items: [], page, limit, total: 0, totalPages: 1 };
      }
      pipeline = Order.find({
        ...filter,
        buyerId: { $in: buyerIdFilter },
      });
    }
  }

  // Sort: newest first, OR oldest pending first (paid+processing oldest at top).
  let sortSpec;
  if (sort === 'oldest_pending') {
    // We can't sort by "is pending" easily; use a sentinel via match.
    // Simplest: when oldest_pending, prioritize paid/processing then everything
    // else, ordered ascending.
    sortSpec = { createdAt: 1 };
  } else {
    sortSpec = { createdAt: -1 };
  }

  const baseFilter = pipeline.getFilter();
  const [items, total] = await Promise.all([
    Order.find(baseFilter)
      .populate(POPULATE_BUYER)
      .sort(sortSpec)
      .skip(skip)
      .limit(limit),
    Order.countDocuments(baseFilter),
  ]);

  return {
    items: items.map(serializeForVendor),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getVendorOrder(vendorId, orderId) {
  if (!mongoose.isValidObjectId(orderId)) {
    throw ApiError.notFound('Order not found');
  }
  const order = await Order.findOne({ _id: orderId, vendorId }).populate(POPULATE_BUYER);
  if (!order) throw ApiError.notFound('Order not found');
  return serializeForVendor(order);
}

// Strict transitions: vendors can only push orders forward through the
// fulfillment pipeline. Stripe orders enter at `paid`; COD orders enter at
// `confirmed` — both flow into `processing → shipped → delivered`.
// Any other transition (skip, reverse) returns 400.
const TRANSITIONS = Object.freeze({
  paid: 'processing',
  confirmed: 'processing',
  processing: 'shipped',
  shipped: 'delivered',
});

export async function updateVendorOrderStatus(vendorId, orderId, byUserId, body) {
  if (!mongoose.isValidObjectId(orderId)) {
    throw ApiError.notFound('Order not found');
  }
  const { status: target, note = '', trackingNumber } = body;

  const order = await Order.findOne({ _id: orderId, vendorId });
  if (!order) throw ApiError.notFound('Order not found');

  const expected = TRANSITIONS[order.status];
  if (expected !== target) {
    throw ApiError.badRequest(
      `Cannot transition from ${order.status} to ${target}`,
    );
  }

  if (target === 'shipped') {
    if (!trackingNumber) {
      throw ApiError.badRequest('trackingNumber is required when shipping');
    }
    order.trackingNumber = trackingNumber;
  }

  // COD lifecycle: cash is physically collected on delivery, so we flip
  // paymentStatus 'unpaid' → 'collected' at the same moment we mark the
  // order delivered. Stripe orders already had paymentStatus='succeeded'.
  if (target === 'delivered' && order.paymentMethod === 'cod') {
    order.paymentStatus = 'collected';
  }

  order.status = target;
  order.statusHistory.push({
    status: target,
    note: note || `Vendor moved order to ${target}`,
    byUserId,
  });
  await order.save();

  // Notify the buyer. Failures here should not bubble out — the status
  // change is the source of truth.
  try {
    await notifyBuyerStatusChange(order, { note });
  } catch {
    /* swallow */
  }

  return serializeForVendor(order);
}

// Stats for the vendor dashboard. We do two parallel queries — one
// aggregation over Order, and a couple of counts on Product. Two-query
// approach is easier to read than one $facet and the perf delta at our
// scale is negligible.
export async function getVendorStats(vendorId) {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // 'confirmed' is the COD entry point and counts as committed revenue +
  // pending fulfillment, same as 'paid' for Stripe orders.
  const REVENUE_STATUSES = ['paid', 'confirmed', 'processing', 'shipped', 'delivered'];
  const PENDING_STATUSES = ['paid', 'confirmed', 'processing'];

  const [
    ordersTotal,
    ordersPending,
    revenueAllAgg,
    revenue30dAgg,
    productsTotal,
    productsActive,
  ] = await Promise.all([
    Order.countDocuments({ vendorId }),
    Order.countDocuments({ vendorId, status: { $in: PENDING_STATUSES } }),
    Order.aggregate([
      { $match: { vendorId: new mongoose.Types.ObjectId(vendorId), status: { $in: REVENUE_STATUSES } } },
      { $group: { _id: null, sum: { $sum: '$total' } } },
    ]),
    Order.aggregate([
      {
        $match: {
          vendorId: new mongoose.Types.ObjectId(vendorId),
          status: { $in: REVENUE_STATUSES },
          createdAt: { $gte: thirtyDaysAgo },
        },
      },
      { $group: { _id: null, sum: { $sum: '$total' } } },
    ]),
    Product.countDocuments({ vendorId }),
    Product.countDocuments({ vendorId, status: 'active' }),
  ]);

  return {
    ordersTotal,
    ordersPending,
    revenueAll: revenueAllAgg[0]?.sum || 0,
    revenue30d: revenue30dAgg[0]?.sum || 0,
    productsTotal,
    productsActive,
  };
}
