import mongoose from 'mongoose';
import { Cart } from '../models/Cart.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { createPaymentIntent } from './payment.service.js';
import { notifyMany } from './notification.service.js';

export const SHIPPING_FEE_PER_VENDOR = 200; // PKR, flat per vendor

// ---- Helpers ----

// Run `fn` inside a transaction when the deployment supports it; on
// standalone Mongo (no replica set) — which mongodb-memory-server's default
// mode gives us — fall back to running fn() without a session. The caller
// passes the session through to writes so both modes share one code path.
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
      // Standalone — retry with no session.
      return await fn(null);
    }
    throw err;
  } finally {
    await session.endSession().catch(() => {});
  }
}

function groupByVendor(items) {
  const groups = new Map();
  for (const item of items) {
    const vendorId = String(item.product.vendor._id);
    if (!groups.has(vendorId)) {
      groups.set(vendorId, {
        vendorId: item.product.vendor._id,
        items: [],
      });
    }
    groups.get(vendorId).items.push(item);
  }
  return [...groups.values()];
}

// Shared cart-load + per-vendor split used by both Stripe checkout and the
// COD path. Throws ApiError on validation failures so callers don't need
// extra error plumbing.
async function prepareCheckoutPayload(userId, addressId) {
  const user = await User.findById(userId).select('addresses');
  if (!user) throw ApiError.notFound('User not found');

  const address = user.addresses.id(addressId);
  if (!address) throw ApiError.badRequest('Address not found');

  const cart = await Cart.findOne({ userId }).populate({
    path: 'items.productId',
    select: 'name slug images price stock status vendorId',
    populate: { path: 'vendorId', select: 'shopName slug' },
  });
  if (!cart || cart.items.length === 0) {
    throw ApiError.badRequest('Cart is empty');
  }

  // Reshape into a flat array of { product, qty } and validate inline. We
  // *deliberately* do not trust priceSnapshot for the order total — the
  // user pays the live price (which is what the cart subtotal shows).
  const flat = [];
  const issues = [];
  for (const ci of cart.items) {
    const product = ci.productId;
    if (!product || typeof product !== 'object') {
      issues.push({ qty: ci.qty, reason: 'product no longer exists' });
      continue;
    }
    if (product.status !== 'active') {
      issues.push({ productId: product._id, reason: 'product is not active' });
      continue;
    }
    if (ci.qty > product.stock) {
      issues.push({
        productId: product._id,
        reason: `only ${product.stock} in stock (cart has ${ci.qty})`,
      });
      continue;
    }
    flat.push({
      qty: ci.qty,
      product: {
        _id: product._id,
        name: product.name,
        slug: product.slug,
        image: product.images?.[0]?.url || null,
        price: product.price,
        stock: product.stock,
        vendor: {
          _id: product.vendorId._id,
          shopName: product.vendorId.shopName,
          slug: product.vendorId.slug,
        },
      },
    });
  }
  if (issues.length) {
    throw ApiError.badRequest('Cart has issues — please review before checkout', {
      details: issues,
    });
  }

  const groups = groupByVendor(flat);
  const groupTotals = groups.map((g) => {
    const subtotal = g.items.reduce((s, it) => s + it.product.price * it.qty, 0);
    const shippingFee = SHIPPING_FEE_PER_VENDOR;
    const total = subtotal + shippingFee;
    return { ...g, subtotal, shippingFee, total };
  });
  const grandTotal = groupTotals.reduce((s, g) => s + g.total, 0);

  if (!Number.isFinite(grandTotal) || grandTotal <= 0) {
    throw ApiError.badRequest('Invalid cart total');
  }

  const addressSnapshot = {
    fullName: address.fullName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2 || '',
    city: address.city,
    province: address.province,
    postalCode: address.postalCode,
    country: address.country,
  };

  return { groupTotals, grandTotal, addressSnapshot };
}

// ---- createCheckoutSession ----

export async function createCheckoutSession(userId, addressId) {
  const { groupTotals, grandTotal, addressSnapshot } = await prepareCheckoutPayload(
    userId,
    addressId,
  );

  // Create a single Stripe PaymentIntent for the grand total. Metadata
  // carries buyerId so we can correlate webhook events with our records.
  const intent = await createPaymentIntent({
    amount: Math.round(grandTotal),
    currency: env.stripe.currency,
    metadata: {
      buyerId: String(userId),
      addressId: String(addressId),
    },
  });

  const created = await withTxn(async (session) => {
    const orderDocs = groupTotals.map((g) => ({
      buyerId: userId,
      vendorId: g.vendorId,
      items: g.items.map((it) => ({
        productId: it.product._id,
        name: it.product.name,
        image: it.product.image,
        qty: it.qty,
        price: it.product.price,
      })),
      subtotal: g.subtotal,
      shippingFee: g.shippingFee,
      total: g.total,
      status: 'pending_payment',
      paymentMethod: 'stripe',
      paymentStatus: 'pending',
      paymentIntentId: intent.id,
      shippingAddress: addressSnapshot,
      statusHistory: [
        {
          status: 'pending_payment',
          note: 'Order created — awaiting payment',
          byUserId: userId,
        },
      ],
    }));
    // Mongoose requires `ordered: true` when calling create() with a
    // session and >1 docs (so writes serialize and pre-validate hooks for
    // the auto orderNumber don't race on the counter).
    const docs = await Order.create(
      orderDocs,
      session ? { session, ordered: true } : { ordered: true },
    );
    return docs;
  });

  return {
    clientSecret: intent.client_secret,
    paymentIntentId: intent.id,
    orderIds: created.map((o) => String(o._id)),
    orderNumbers: created.map((o) => o.orderNumber),
    total: grandTotal,
    currency: env.stripe.currency,
  };
}

// ---- placeCodOrder ----

// Cash-on-Delivery happy path. Skips Stripe entirely: no PI, no client
// secret, no webhook. The order is born `confirmed` (the COD equivalent
// of `paid`), stock is decremented inline (since the order is committed),
// and the cart is cleared. Vendors fulfill from there using the same
// transition table as Stripe orders. paymentStatus=`unpaid` is flipped to
// `collected` when the vendor marks delivered.
export async function placeCodOrder(userId, addressId) {
  const { groupTotals, grandTotal, addressSnapshot } = await prepareCheckoutPayload(
    userId,
    addressId,
  );

  const { Vendor } = await import('../models/Vendor.js');

  const created = await withTxn(async (session) => {
    const orderDocs = groupTotals.map((g) => ({
      buyerId: userId,
      vendorId: g.vendorId,
      items: g.items.map((it) => ({
        productId: it.product._id,
        name: it.product.name,
        image: it.product.image,
        qty: it.qty,
        price: it.product.price,
      })),
      subtotal: g.subtotal,
      shippingFee: g.shippingFee,
      total: g.total,
      status: 'confirmed',
      paymentMethod: 'cod',
      paymentStatus: 'unpaid',
      paymentIntentId: null,
      shippingAddress: addressSnapshot,
      statusHistory: [
        {
          status: 'confirmed',
          note: 'Cash on Delivery order placed',
          byUserId: userId,
        },
      ],
    }));

    const docs = await Order.create(
      orderDocs,
      session ? { session, ordered: true } : { ordered: true },
    );

    // Decrement stock immediately. We use save() (not $inc) so the Product
    // pre-save hook auto-flips status to out_of_stock when stock hits 0.
    for (const g of groupTotals) {
      for (const it of g.items) {
        const product = await Product.findById(it.product._id).session(
          session || undefined,
        );
        if (!product) continue;
        product.stock = Math.max(0, product.stock - it.qty);
        await product.save({ session: session || undefined });
      }
    }

    // Clear the buyer's cart.
    await Cart.updateOne(
      { userId },
      { $set: { items: [] } },
      { session: session || undefined },
    );

    return docs;
  });

  // Notifications outside the txn — non-critical, mirror Stripe path which
  // notifies on payment_intent.succeeded.
  try {
    const vendorIds = [...new Set(groupTotals.map((g) => String(g.vendorId)))];
    const vendors = await Vendor.find({ _id: { $in: vendorIds } }).select('userId');
    const entries = vendors.map((v) => ({
      userId: v.userId,
      type: 'new_order_cod',
      title: 'New Cash-on-Delivery order',
      body: 'A buyer placed a COD order. Open your dashboard to fulfill it.',
      link: '/vendor/orders',
      meta: {
        orderIds: created.map((o) => String(o._id)),
      },
    }));
    if (entries.length) await notifyMany(entries);
  } catch {
    /* swallow — notifications are not load-bearing for the cancel result */
  }

  return {
    orderIds: created.map((o) => String(o._id)),
    orderNumbers: created.map((o) => o.orderNumber),
    total: grandTotal,
    currency: env.stripe.currency,
    paymentMethod: 'cod',
  };
}

// ---- handlePaymentSucceeded ----

// Idempotent — a Stripe webhook can fire multiple times for the same event,
// and we tolerate that here by skipping orders already marked succeeded.
// Locks down the whole "flip orders → decrement stock → clear cart →
// notify" sequence inside one transaction (with the standalone fallback).
export async function handlePaymentSucceeded(paymentIntentId) {
  if (!paymentIntentId) throw new Error('paymentIntentId required');

  // First, see whether *anything* still needs doing. If every order under
  // this PI is already 'succeeded', we're done — no notifications, no stock
  // double-decrement.
  const pending = await Order.find({
    paymentIntentId,
    paymentStatus: { $ne: 'succeeded' },
  }).select('_id');
  if (pending.length === 0) {
    return { processed: 0, alreadyProcessed: true };
  }

  let buyerId = null;
  const vendorIds = new Set();
  let processedCount = 0;

  await withTxn(async (session) => {
    // Lock all orders for this PI inside the txn. We re-filter by
    // pending-status so a concurrent webhook doesn't double-process.
    const orders = await Order.find({
      paymentIntentId,
      paymentStatus: { $ne: 'succeeded' },
    }).session(session);

    for (const order of orders) {
      buyerId = order.buyerId;
      vendorIds.add(String(order.vendorId));

      order.status = 'paid';
      order.paymentStatus = 'succeeded';
      order.statusHistory.push({
        status: 'paid',
        note: 'Payment confirmed by Stripe webhook',
      });
      await order.save({ session });

      // Decrement stock. We use save() (not $inc) so the Product pre-save
      // auto-flips status to out_of_stock when stock hits 0.
      for (const item of order.items) {
        const product = await Product.findById(item.productId).session(session);
        if (!product) continue;
        product.stock = Math.max(0, product.stock - item.qty);
        await product.save({ session });
      }

      processedCount += 1;
    }

    // Clear the buyer's cart. We do this once after all orders — at this
    // point the cart should match what was just ordered, but even if it
    // doesn't (race), wiping is the right call: payment is confirmed.
    if (buyerId) {
      await Cart.updateOne(
        { userId: buyerId },
        { $set: { items: [] } },
        { session: session || undefined },
      );
    }

    // Notifications — one per buyer, one per vendor. notifyMany takes the
    // session through so the inserts roll back together if anything fails.
    const notifications = [];
    if (buyerId) {
      notifications.push({
        userId: buyerId,
        type: 'order_paid',
        title: 'Payment confirmed',
        body: `Your payment was successful. Your ${
          orders.length === 1 ? 'order has' : `${orders.length} orders have`
        } been placed.`,
        link: '/orders',
        meta: { paymentIntentId },
      });
    }
    // Vendor.userId is the User the vendor signs in as — that's whom we
    // notify, not the Vendor doc id.
    const Vendor = mongoose.model('Vendor');
    const vendors = await Vendor.find({
      _id: { $in: [...vendorIds] },
    })
      .select('userId')
      .session(session);
    for (const vendor of vendors) {
      notifications.push({
        userId: vendor.userId,
        type: 'new_order',
        title: 'New order received',
        body: 'A buyer just paid for an order. Open your dashboard to fulfill it.',
        link: '/vendor/orders',
        meta: { paymentIntentId },
      });
    }
    await notifyMany(notifications, session);
  });

  return { processed: processedCount, alreadyProcessed: false };
}

// ---- handlePaymentFailed ----

export async function handlePaymentFailed(paymentIntentId, reason = 'Payment failed') {
  if (!paymentIntentId) throw new Error('paymentIntentId required');

  let buyerId = null;
  let processedCount = 0;

  await withTxn(async (session) => {
    const orders = await Order.find({
      paymentIntentId,
      paymentStatus: { $ne: 'succeeded' }, // never overwrite a successful payment
    }).session(session);

    for (const order of orders) {
      buyerId = order.buyerId;
      order.paymentStatus = 'failed';
      // Keep status='pending_payment' (the order isn't cancelled by Stripe
      // — buyer can retry). If you want a hard fail, uncomment:
      // order.status = 'cancelled';
      order.statusHistory.push({ status: order.status, note: reason });
      await order.save({ session });
      processedCount += 1;
    }

    if (buyerId) {
      await notifyMany(
        [
          {
            userId: buyerId,
            type: 'payment_failed',
            title: 'Payment failed',
            body: `${reason}. You can retry from your cart.`,
            link: '/cart',
            meta: { paymentIntentId },
          },
        ],
        session,
      );
    }
  });

  return { processed: processedCount };
}
