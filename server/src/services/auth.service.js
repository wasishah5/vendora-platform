import { User } from '../models/User.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { ApiError } from '../utils/ApiError.js';
import {
  issueAuthPair,
  verifyRefreshToken,
} from './token.service.js';
import { sha256 } from '../utils/hash.js';

export async function registerUser({ name, email, password, role }, { userAgent } = {}) {
  const existing = await User.findOne({ email }).lean();
  if (existing) throw ApiError.conflict('Email already registered');

  const user = new User({ name, email, role });
  user.password = password;
  await user.save();

  const tokens = await issueAuthPair(user, { userAgent });
  return { user: user.toJSON(), ...tokens };
}

export async function loginUser({ email, password }, { userAgent } = {}) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) throw ApiError.unauthorized('Invalid credentials');
  if (user.status === 'suspended') throw ApiError.forbidden('Account suspended');

  const ok = await user.comparePassword(password);
  if (!ok) throw ApiError.unauthorized('Invalid credentials');

  const tokens = await issueAuthPair(user, { userAgent });
  return { user: user.toJSON(), ...tokens };
}

// Refresh-token rotation with reuse-detection.
// Steps:
//   1. Verify JWT signature.
//   2. Look up the row by tokenHash.
//   3. If row missing but signature was valid → reuse attempt → revoke ALL of
//      that user's refresh tokens (defensive) and reject.
//   4. Otherwise delete the old row, issue a new pair, return the user.
export async function refreshSession(rawToken, { userAgent } = {}) {
  if (!rawToken) throw ApiError.unauthorized('Missing refresh token');

  const payload = verifyRefreshToken(rawToken);

  const stored = await RefreshToken.findOne({ tokenHash: sha256(rawToken) });
  if (!stored) {
    await RefreshToken.deleteMany({ userId: payload.sub });
    throw ApiError.unauthorized('Refresh token reuse detected');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.status === 'suspended') {
    await RefreshToken.deleteMany({ userId: payload.sub });
    throw ApiError.unauthorized('Account is no longer active');
  }

  await stored.deleteOne();
  const tokens = await issueAuthPair(user, { userAgent });
  return { user: user.toJSON(), ...tokens };
}

export async function logoutSession(rawToken) {
  if (!rawToken) return;
  await RefreshToken.deleteByRawToken(rawToken);
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');
  return user.toJSON();
}
