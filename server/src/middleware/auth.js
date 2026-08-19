import { ApiError } from '../utils/ApiError.js';
import { verifyAccessToken } from '../services/token.service.js';

const BEARER = /^Bearer\s+(.+)$/i;

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(BEARER);
  if (!match) return next(ApiError.unauthorized('Missing access token'));

  const payload = verifyAccessToken(match[1]);
  req.user = { id: payload.sub, role: payload.role };
  next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('Insufficient role'));
    }
    next();
  };
}
