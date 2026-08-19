import mongoose from 'mongoose';

export const PRODUCT_STATUSES = Object.freeze(['active', 'draft', 'out_of_stock']);

const cloudImageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false },
);

const productSchema = new mongoose.Schema(
  {
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 20,
      maxlength: 5000,
    },
    price: { type: Number, required: true, min: 0 },
    compareAtPrice: { type: Number, default: null, min: 0 },
    stock: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
      index: true,
    },
    images: {
      type: [cloudImageSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1 && arr.length <= 5,
        message: 'A product must have between 1 and 5 images',
      },
    },
    status: {
      type: String,
      enum: PRODUCT_STATUSES,
      default: 'draft',
      index: true,
    },
    ratingsAvg: { type: Number, default: 0, min: 0, max: 5 },
    ratingsCount: { type: Number, default: 0, min: 0 },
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

// compareAtPrice must be strictly above price when set. Surfaced via the
// model's path validator so it bubbles as a 400 through the centralized
// error handler instead of a 500.
productSchema.path('compareAtPrice').validate(function checkCompareAt(value) {
  if (value == null) return true;
  return value > this.price;
}, 'compareAtPrice must be greater than price');

// Auto-flip status on stock changes:
//   stock → 0    : status becomes 'out_of_stock' (preserves 'draft')
//   stock 0 → >0 : if status was 'out_of_stock', revert to 'active'
// Only runs when `stock` is modified so manual draft↔active toggles aren't
// stomped on save.
productSchema.pre('save', function autoStatus(next) {
  if (this.isModified('stock')) {
    if (this.stock === 0 && this.status === 'active') {
      this.status = 'out_of_stock';
    } else if (this.stock > 0 && this.status === 'out_of_stock') {
      this.status = 'active';
    }
  }
  next();
});

productSchema.index({ vendorId: 1, slug: 1 }, { unique: true });
productSchema.index({ name: 'text', description: 'text' });

export const Product = mongoose.model('Product', productSchema);
export default Product;
