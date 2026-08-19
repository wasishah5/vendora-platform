import mongoose from 'mongoose';

// Lightweight notifications row — Step 7 only writes them; Step 10 wires the
// real read API + websocket fan-out. Kept here so checkout has somewhere to
// emit "Payment confirmed" / "New order received" messages today.
export const NOTIFICATION_TYPES = Object.freeze([
  'order_paid',
  'new_order',
  'payment_failed',
  'order_status',
  'order_status_changed',
  'order_cancelled_by_buyer',
  'refund_issued',
  'new_order_cod',
]);

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: { type: String, default: '' },
    read: { type: Boolean, default: false, index: true },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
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

notificationSchema.index({ userId: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;
