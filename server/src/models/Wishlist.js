import mongoose from 'mongoose';

export const WISHLIST_MAX_ITEMS = 100;

const wishlistSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    productIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
      validate: {
        validator: (arr) =>
          Array.isArray(arr) && arr.length <= WISHLIST_MAX_ITEMS,
        message: `Wishlist cannot contain more than ${WISHLIST_MAX_ITEMS} items`,
      },
    },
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

export const Wishlist = mongoose.model('Wishlist', wishlistSchema);
export default Wishlist;
