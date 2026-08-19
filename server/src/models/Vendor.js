import mongoose from 'mongoose';

export const VENDOR_STATUSES = Object.freeze([
  'pending',
  'approved',
  'rejected',
  'suspended',
]);

const cloudImageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false },
);

const vendorSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true, // one application per user
      index: true,
    },
    shopName: { type: String, required: true, trim: true, maxlength: 120 },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    description: { type: String, required: true, trim: true, maxlength: 2000 },

    logo: { type: cloudImageSchema, required: true },
    banner: { type: cloudImageSchema, default: null },

    nicNumber: { type: String, required: true, trim: true, maxlength: 50 },
    nicImage: { type: cloudImageSchema, required: true },

    status: {
      type: String,
      enum: VENDOR_STATUSES,
      default: 'pending',
      index: true,
    },
    rejectionReason: { type: String, default: null },

    // Audit
    appliedAt: { type: Date, default: () => new Date() },
    decidedAt: { type: Date, default: null },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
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

export const Vendor = mongoose.model('Vendor', vendorSchema);
export default Vendor;
