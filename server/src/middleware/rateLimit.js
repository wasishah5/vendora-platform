import rateLimit from 'express-rate-limit';

// Per-user (auth) limiter. Keys on req.user.id when present, else falls
// through to the IP. Handler emits a JSON 429 that matches the rest of our
// error envelope so the client error parser keeps working.
export function userRateLimit({ windowMs, max, name = 'rate' }) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.id || req.ip,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: `Too many requests (${name}). Please slow down and retry.`,
      });
    },
  });
}

// /checkout/create-payment-intent — 10/min per buyer. Tight enough to stop
// runaway client retries from racking up Stripe API calls (and Order docs)
// without getting in the way of normal users who fat-finger the button.
export const createPaymentIntentLimiter = userRateLimit({
  windowMs: 60_000,
  max: 10,
  name: 'create-payment-intent',
});
