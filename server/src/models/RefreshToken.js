import mongoose from 'mongoose';
import { sha256 } from '../utils/hash.js';

const refreshTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // sha256 of the raw refresh JWT — DB leak alone can't be replayed.
    tokenHash: { type: String, required: true, unique: true, index: true },
    // jti from the JWT, useful for log correlation when debugging sessions.
    jti: { type: String, required: true, unique: true },
    userAgent: { type: String },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// Mongo TTL: docs vanish automatically once expiresAt is in the past.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

refreshTokenSchema.statics.findByRawToken = function findByRawToken(rawToken) {
  return this.findOne({ tokenHash: sha256(rawToken) });
};

refreshTokenSchema.statics.deleteByRawToken = function deleteByRawToken(rawToken) {
  return this.deleteOne({ tokenHash: sha256(rawToken) });
};

export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);
export default RefreshToken;
