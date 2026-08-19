import { ApiError } from '../utils/ApiError.js';

// Joi validation factory. Defaults to validating req.body but can be pointed
// at any req key (`query`, `params`).
export function validate(schema, where = 'body') {
  return (req, _res, next) => {
    const { value, error } = schema.validate(req[where], {
      abortEarly: false,
      stripUnknown: true,
      convert: true,
    });

    if (error) {
      const details = error.details.map((d) => ({
        path: d.path.join('.'),
        message: d.message,
      }));
      return next(ApiError.badRequest('Validation failed', { details }));
    }

    req[where] = value;
    next();
  };
}
