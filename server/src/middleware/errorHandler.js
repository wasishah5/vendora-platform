import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { isProd } from '../config/env.js';

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  // Translate Mongoose validation errors into a 400 — they originate from the
  // user-supplied payload, not server faults, so a 500 would be misleading.
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({
      path: e.path,
      message: e.message,
    }));
    err = ApiError.badRequest('Validation failed', { details });
  } else if (err?.name === 'ValidationError' && err?.errors) {
    err = ApiError.badRequest(err.message);
  } else if (err?.code === 11000) {
    // Duplicate key
    err = ApiError.conflict('Duplicate value', { details: err.keyValue });
  }

  const isApi = err instanceof ApiError;
  const statusCode = isApi ? err.statusCode : 500;
  const message = isApi || !isProd ? err.message : 'Internal server error';

  if (!isApi || statusCode >= 500) {
    // eslint-disable-next-line no-console
    console.error('[error]', err);
  }

  res.status(statusCode).json({
    success: false,
    error: message,
    ...(err.details ? { details: err.details } : {}),
    ...(!isProd && err.stack ? { stack: err.stack } : {}),
  });
}
