import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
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
    // Optional — links the conversation to the order that prompted it
    // (the "Contact seller" button on order detail). Buyers can also start
    // a conversation without an order in the future, but every Step 11
    // entry point passes one.
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    lastMessageAt: { type: Date, default: () => new Date() },
    lastMessagePreview: { type: String, default: '', maxlength: 100 },
    unreadByBuyer: { type: Number, default: 0, min: 0 },
    unreadByVendor: { type: Number, default: 0, min: 0 },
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

// One conversation per buyer-vendor pair. The orderId is metadata, not a
// uniqueness component — re-ordering from the same vendor reuses the same
// thread.
conversationSchema.index({ buyerId: 1, vendorId: 1 }, { unique: true });
conversationSchema.index({ lastMessageAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);
export default Conversation;
