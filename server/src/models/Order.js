import mongoose from 'mongoose';
import { nextSeq } from './Counter.js';

export const ORDER_STATUSES = Object.freeze([
  'pending_payment',
  'paid', // Stripe entry point
  'confirmed', // COD entry point — equivalent to 'paid' for the vendor
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
]);

export const PAYMENT_STATUSES = Object.freeze([
  'pending',
  'succeeded',
  'failed',
  'refunded',
  'unpaid', // COD pre-collection
  'collected', // COD post-delivery
]);

export const PAYMENT_METHODS = Object.freeze(['stripe', 'cod']);

// Snapshots — *not* refs. Once an order ships we want the address, name,
// price, and image as they were at purchase time, even if the user/product
// is later edited or deleted.
const lineItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: { type: String, required: true },
    image: { type: String, default: null }, // primary image url
    qty: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 }, // unit price snapshot
  },
  { _id: false },
);

const shippingAddressSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    line1: { type: String, required: true },
    line2: { type: String, default: '' },
    city: { type: String, required: true },
    province: { type: String, required: true },
    postalCode: { type: String, required: true },
    country: { type: String, required: true },
  },
  { _id: false },
);

const statusEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, default: () => new Date() },
    note: { type: String, default: '' },
    byUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      required: true,
      index: true,
    },
    orderNumber: { type: String, unique: true, index: true },

    items: { type: [lineItemSchema], required: true, validate: (a) => a.length > 0 },

    subtotal: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, required: true, min: 0, default: 200 },
    total: { type: Number, required: true, min: 0 },

    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'pending_payment',
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: 'stripe',
      required: true,
      index: true,
    },
    paymentIntentId: { type: String, default: null, index: true },
    refundId: { type: String, default: null },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'pending',
    },

    shippingAddress: { type: shippingAddressSchema, required: true },
    trackingNumber: { type: String, default: '' },

    statusHistory: { type: [statusEntrySchema], default: [] },
    cancellationReason: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
    toObject: { virtuals: true },
  },
);

orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ vendorId: 1, status: 1, createdAt: -1 });

// Auto-generate orderNumber on first save. We use pre-validate (not pre-save)
// so the `unique` validator on orderNumber sees the generated value. The
// counter is fetched via findOneAndUpdate $inc so two concurrent inserts
// never collide.
orderSchema.pre('validate', async function autoOrderNumber(next) {
  if (this.orderNumber || !this.isNew) return next();
  try {
    const session = this.$session?.();
    const seq = await nextSeq('order', session);
    const year = new Date().getFullYear();
    this.orderNumber = `VND-${year}-${String(seq).padStart(6, '0')}`;
    next();
  } catch (err) {
    next(err);
  }
});

export const Order = mongoose.model('Order', orderSchema);
export default Order;
