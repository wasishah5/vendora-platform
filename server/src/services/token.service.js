import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { sha256 } from '../utils/hash.js';
import { RefreshToken } from '../models/RefreshToken.js';

// jwt expiresIn strings ("15m", "7d") map to seconds via this helper since
// we also need the absolute Date for the DB row + cookie.
const UNIT_TO_MS = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
function expiresInToMs(expr) {
  const match = String(expr).match(/^(\d+)([smhd])$/);
  if (!match) throw new Error(`Invalid expiresIn: ${expr}`);
  return Number(match[1]) * UNIT_TO_MS[match[2]];
}

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, type: 'access' },
    env.jwt.accessSecret,
    { expiresIn: env.jwt.accessExpiresIn },
  );
}

export function signRefreshToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: user.id, jti, type: 'refresh' },
    env.jwt.refreshSecret,
    { expiresIn: env.jwt.refreshExpiresIn },
  );
  return { token, jti };
}

export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, env.jwt.accessSecret);
    if (payload.type !== 'access') throw new Error('wrong token type');
    return payload;
  } catch {
    throw ApiError.unauthorized('Invalid or expired access token');
  }
}

export function verifyRefreshToken(token) {
  try {
    const payload = jwt.verify(token, env.jwt.refreshSecret);
    if (payload.type !== 'refresh') throw new Error('wrong token type');
    return payload;
  } catch {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }
}

// Issues a fresh access+refresh pair for `user` and persists the refresh-token
// row so /refresh can find (and rotate) it later.
export async function issueAuthPair(user, { userAgent } = {}) {
  const accessToken = signAccessToken(user);
  const { token: refreshToken, jti } = signRefreshToken(user);

  await RefreshToken.create({
    userId: user.id,
    tokenHash: sha256(refreshToken),
    jti,
    userAgent,
    expiresAt: new Date(Date.now() + expiresInToMs(env.jwt.refreshExpiresIn)),
  });

  return { accessToken, refreshToken };
}
