import Joi from 'joi';

// Don't validate against the IANA TLD registry — perfectly valid local
// domains (`*.local`, custom internal domains) would be rejected otherwise.
const email = Joi.string().trim().lowercase().email({ tlds: { allow: false } });

const password = Joi.string()
  .min(8)
  .max(128)
  .pattern(/[A-Za-z]/, 'letter')
  .pattern(/\d/, 'number')
  .messages({
    'string.pattern.name': 'Password must include a {#name}',
  });

export const registerSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  email: email.required(),
  password: password.required(),
  // /register intentionally rejects 'admin' — admins are seeded.
  role: Joi.string().valid('buyer', 'vendor').required(),
});

export const loginSchema = Joi.object({
  email: email.required(),
  password: Joi.string().required(),
});
