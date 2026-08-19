export class ApiError extends Error {
  constructor(statusCode, message, { details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message, opts) {
    return new ApiError(400, message, opts);
  }
  static unauthorized(message = 'Unauthorized', opts) {
    return new ApiError(401, message, opts);
  }
  static forbidden(message = 'Forbidden', opts) {
    return new ApiError(403, message, opts);
  }
  static notFound(message = 'Not found', opts) {
    return new ApiError(404, message, opts);
  }
  static conflict(message, opts) {
    return new ApiError(409, message, opts);
  }
  static internal(message = 'Internal server error', opts) {
    return new ApiError(500, message, opts);
  }
}
