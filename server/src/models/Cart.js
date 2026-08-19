import mongoose from 'mongoose';

// vendorId is denormalized from the product so the UI can group by vendor
// without re-populating each line item. priceSnapshot freezes the price at
// the moment the item was added — a later vendor price change shouldn't
// silently re-price what's already in someone's cart.
const cartItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      required: true,
    },
    qty: {
      type: Number,
      required: true,
      min: 1,
      max: 99,
      validate: Number.isInteger,
    },
    priceSnapshot: { type: Number, required: true, min: 0 },
  },
  { _id: true, timestamps: false },
);

const cartSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    items: { type: [cartItemSchema], default: [] },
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

export const Cart = mongoose.model('Cart', cartSchema);
export default Cart;
