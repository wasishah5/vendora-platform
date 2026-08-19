import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { createRefund } from './payment.service.js';
import { notify, notifyMany } from './notification.service.js';

const POPULATE = [
  { path: 'vendorId', select: 'shopName slug logo userId' },
];

const POPULATE_WITH_BUYER = [
  ...POPULATE,
  { path: 'buyerId', select: 'name email' },
];

function serialize(order) {
  const buyer =
    order.buyerId && typeof order.buyerId === 'object' && order.buyerId.name
      ? { _id: order.buyerId._id, name: order.buyerId.name, email: order.buyerId.email }
      : null;
  return {
    _id: order._id,
    orderNumber: order.orderNumber,
    buyerId: buyer ? buyer._id : order.buyerId,
    buyer,
    vendor: order.vendorId
      ? {
          _id: order.vendorId._id,
          shopName: order.vendorId.shopName,
          slug: order.vendorId.slug,
          logo: order.vendorId.logo,
        }
      : null,
    vendorId: order.vendorId?._id || order.vendorId,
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

// Mirror of the helper in checkout.service.js — runs `fn(session)` inside a
// txn when supported, falls back to non-transactional execution on standalone
// Mongo (mongodb-memory-server's default).
async function withTxn(fn) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => fn(session));
  } catch (err) {
    if (
      /Transaction numbers are only allowed|Transactions are not supported/i.test(
        err?.message || '',
      )
    ) {
      return await fn(null);
    }
    throw err;
  } finally {
    await session.endSession().catch(() => {});
  }
}

function normalizeStatusFilter(status) {
  if (!status) return null;
  return Array.isArray(status) ? status : [status];
}

export async function listMyOrders(buyerId, { page = 1, limit = 20, status } = {}) {
  const skip = (page - 1) * limit;
  const filter = { buyerId };
  const statuses = normalizeStatusFilter(status);
  if (statuses?.length) filter.status = { $in: statuses };

  const [items, total] = await Promise.all([
    Order.find(filter)
      .populate(POPULATE)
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

export async function getMyOrder(buyerId, orderId) {
  if (!mongoose.isValidObjectId(orderId)) {
    throw ApiError.notFound('Order not found');
  }
  const order = await Order.findOne({ _id: orderId, buyerId }).populate(POPULATE);
  if (!order) throw ApiError.notFound('Order not found');
  return serialize(order);
}

// Used by /orders/success — buyer sees the orders linked to a PaymentIntent
// they kicked off, after Stripe redirects them back. Scoped by buyerId so a
// stray PI id from somewhere else doesn't leak data.
export async function listOrdersByPaymentIntent(buyerId, paymentIntentId) {
  if (!paymentIntentId) {
    throw ApiError.badRequest('paymentIntentId is required');
  }
  const orders = await Order.find({ buyerId, paymentIntentId })
    .populate(POPULATE)
    .sort({ createdAt: 1 });
  return { items: orders.map(serialize) };
}

// COD orders enter the cancellable window from `confirmed` (the COD twin
// of `paid`); both methods exit it at `shipped` since once it's on the way
// the buyer can't pull the plug unilaterally.
const CANCELLABLE_STATUSES = new Set(['paid', 'confirmed', 'processing']);

// Buyer cancels an order. Two-phase to avoid Stripe/DB drift:
//   1. DB transaction: flip status to cancelled, push history, restore stock.
//      Stock restore uses $inc + a follow-up flip-from-out_of_stock so we
//      don't need to load each Product into memory just to trigger the
//      pre-save hook.
//   2. After commit: call Stripe refund, persist refundId + paymentStatus on
//      the order. If the refund call fails the cancellation is still
//      recorded; we surface the error and leave reconciliation to support.
export async function cancelMyOrder(buyerId, orderId, { reason }) {
  if (!mongoose.isValidObjectId(orderId)) {
    throw ApiError.notFound('Order not found');
  }

  let cancelledOrder = null;
  let vendorUserId = null;

  await withTxn(async (session) => {
    const query = Order.findOne({ _id: orderId, buyerId }).populate(POPULATE);
    if (session) query.session(session);
    const order = await query;
    if (!order) throw ApiError.notFound('Order not found');

    if (!CANCELLABLE_STATUSES.has(order.status)) {
      throw ApiError.badRequest(
        `Cannot cancel order in status '${order.status}'. Only paid or processing orders can be cancelled.`,
      );
    }

    order.status = 'cancelled';
    order.cancellationReason = reason;
    // COD: no refund needed (no money was charged). Stripe path still runs
    // through createRefund below and that flips paymentStatus to 'refunded'.
    const isCod = order.paymentMethod === 'cod';
    order.statusHistory.push({
      status: 'cancelled',
      note: isCod ? `${reason} (COD — no refund needed)` : reason,
      byUserId: buyerId,
    });
    await order.save({ session: session || undefined });

    // Restore stock per line item. $inc bypasses the pre-save hook on
    // Product, so we manually flip 'out_of_stock' → 'active' when the
    // increment puts stock above 0.
    for (const item of order.items) {
      const updated = await Product.findByIdAndUpdate(
        item.productId,
        { $inc: { stock: item.qty } },
        { new: true, session: session || undefined },
      );
      if (updated && updated.status === 'out_of_stock' && updated.stock > 0) {
        updated.status = 'active';
        await updated.save({ session: session || undefined });
      }
    }

    cancelledOrder = order;
    vendorUserId = order.vendorId?.userId || null;
  });

  // ---- After commit: external side effects ----

  // COD orders never went to Stripe, so there's nothing to refund. We
  // leave paymentStatus='unpaid' and refundId=null untouched, then notify
  // with the COD-specific copy below.
  const wasCod = cancelledOrder.paymentMethod === 'cod';

  let refundError = null;
  if (!wasCod) {
    try {
      const refund = await createRefund({
        paymentIntentId: cancelledOrder.paymentIntentId,
        amount: cancelledOrder.total,
        reason: 'requested_by_customer',
      });
      cancelledOrder.refundId = refund.id;
      cancelledOrder.paymentStatus = 'refunded';
      await cancelledOrder.save();
    } catch (err) {
      refundError = err;
    }
  }

  // Notifications — best-effort, never block the cancel response.
  try {
    const buyerBody = wasCod
      ? `Order ${cancelledOrder.orderNumber} has been cancelled. No payment was taken (Cash on Delivery).`
      : refundError
        ? `Order ${cancelledOrder.orderNumber} was cancelled. We'll retry the refund shortly.`
        : `Order ${cancelledOrder.orderNumber} has been cancelled and a refund of Rs ${cancelledOrder.total} was issued.`;
    const buyerTitle = wasCod
      ? 'Order cancelled'
      : refundError
        ? 'Order cancelled — refund pending'
        : 'Refund issued';
    const entries = [
      {
        userId: buyerId,
        type: 'refund_issued',
        title: buyerTitle,
        body: buyerBody,
        link: `/orders/${cancelledOrder._id}`,
        meta: {
          orderId: String(cancelledOrder._id),
          refundId: cancelledOrder.refundId,
          paymentMethod: cancelledOrder.paymentMethod,
        },
      },
    ];
    if (vendorUserId) {
      entries.push({
        userId: vendorUserId,
        type: 'order_cancelled_by_buyer',
        title: 'Order cancelled by buyer',
        body: `Order ${cancelledOrder.orderNumber} was cancelled. Reason: ${reason}`,
        link: `/vendor/orders/${cancelledOrder._id}`,
        meta: { orderId: String(cancelledOrder._id) },
      });
    }
    await notifyMany(entries);
  } catch {
    // Notifications are not critical to the cancel result; swallow.
  }

  if (refundError) {
    // Surface the Stripe error to the caller so the UI knows refund didn't
    // post. The order itself is already cancelled.
    throw ApiError.internal(
      `Order cancelled but Stripe refund failed: ${refundError.message}`,
      { details: { orderId: String(cancelledOrder._id) } },
    );
  }

  return serialize(cancelledOrder);
}

// Exported for use by vendor.order.service when status changes need to
// notify the buyer. Keeps the notification shape consistent.
export async function notifyBuyerStatusChange(order, { note } = {}) {
  return notify({
    userId: order.buyerId,
    type: 'order_status_changed',
    title: `Order ${order.orderNumber} is now ${order.status}`,
    body: note ? note : `Status updated to ${order.status}.`,
    link: `/orders/${order._id}`,
    meta: { orderId: String(order._id), status: order.status },
  });
}
