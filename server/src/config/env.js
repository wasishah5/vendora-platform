// Single source of truth for environment vars. Read once, then re-exported
// as a frozen object so callers don't sprinkle process.env reads across the
// codebase. Production deploys must set every var explicitly; local dev
// gets sensible defaults so a fresh clone runs without a .env file.

const optional = (key, fallback) => process.env[key] ?? fallback;

const nodeEnv = optional('NODE_ENV', 'development');
const isProductionEnv = nodeEnv === 'production';
const stripeStub =
  optional('STRIPE_STUB', '') === '1' || nodeEnv === 'test';
const storageDriver = optional('STORAGE_DRIVER', 'cloudinary');

// Strict validation. Production must set the load-bearing secrets and
// connection strings explicitly — the dev defaults are footguns
// (`dev-access-secret` would let anyone forge a JWT). When STRIPE_STUB=1 or
// STORAGE_DRIVER=memory the corresponding integrations don't ship a real
// network call, so we waive their secrets accordingly.
//
// We also validate Cloudinary outside production whenever the cloudinary
// driver is selected — running with `STORAGE_DRIVER=cloudinary` and a
// missing key crashes much later, in the upload path. Failing fast at
// startup is the kindness here.
function validateEnv() {
  const missing = [];

  const require = (key, condition = true) => {
    if (!condition) return;
    if (!process.env[key]) missing.push(key);
  };

  if (isProductionEnv) {
    require('MONGODB_URI');
    require('JWT_ACCESS_SECRET');
    require('JWT_REFRESH_SECRET');
    require('STRIPE_SECRET_KEY', !stripeStub);
  }

  if (storageDriver === 'cloudinary') {
    require('CLOUDINARY_CLOUD_NAME');
    require('CLOUDINARY_API_KEY');
    require('CLOUDINARY_API_SECRET');
  }

  if (missing.length === 0) return;

  const lines = [
    `[env] missing required environment variable${missing.length === 1 ? '' : 's'}:`,
    ...missing.map((k) => `  - ${k}`),
    '',
    'Set them in server/.env (see .env.example) and restart.',
    `Context: NODE_ENV=${nodeEnv}, STORAGE_DRIVER=${storageDriver}, STRIPE_STUB=${stripeStub ? '1' : '0'}.`,
    'For offline dev / smokes, set STRIPE_STUB=1 and STORAGE_DRIVER=memory.',
  ];
  throw new Error(lines.join('\n'));
}

validateEnv();

export const env = Object.freeze({
  nodeEnv,
  port: Number(optional('PORT', 5000)),
  clientOrigin: optional('CLIENT_ORIGIN', 'http://localhost:5173'),

  mongoUri: optional('MONGODB_URI', 'mongodb://127.0.0.1:27017/vendora'),

  jwt: {
    accessSecret: optional('JWT_ACCESS_SECRET', 'dev-access-secret'),
    refreshSecret: optional('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
    accessExpiresIn: optional('JWT_ACCESS_EXPIRES_IN', '15m'),
    refreshExpiresIn: optional('JWT_REFRESH_EXPIRES_IN', '7d'),
  },

  admin: {
    email: optional('ADMIN_EMAIL', ''),
    password: optional('ADMIN_PASSWORD', ''),
  },

  cloudinary: {
    cloudName: optional('CLOUDINARY_CLOUD_NAME', ''),
    apiKey: optional('CLOUDINARY_API_KEY', ''),
    apiSecret: optional('CLOUDINARY_API_SECRET', ''),
    folder: optional('CLOUDINARY_FOLDER', 'vendora'),
  },

  // 'cloudinary' (real uploads) or 'memory' (smoke tests / offline dev). The
  // upload middleware switches storage adapters based on this.
  storageDriver,

  // Set by the Dockerfile so the API also serves the built SPA from
  // ../client/dist on the same port. Off by default — `npm run dev` keeps
  // Vite serving the client on 5173.
  serveClient: optional('SERVE_CLIENT', '') === '1',

  stripe: {
    secretKey: optional('STRIPE_SECRET_KEY', ''),
    webhookSecret: optional('STRIPE_WEBHOOK_SECRET', ''),
    // PKR is a 2-decimal currency in Stripe's API — payment.service.js does
    // the rupees→paisa conversion at the Stripe boundary; keep this in sync
    // with the frontend Elements config.
    currency: optional('STRIPE_CURRENCY', 'pkr'),
    // 'on' (default) hits Stripe's API. STRIPE_STUB=1 OR NODE_ENV=test
    // bypasses Stripe entirely — the payment service returns synthetic ids
    // and the webhook signature verifier just JSON.parses the body.
    stub: stripeStub,
  },
});

export const isProd = isProductionEnv;
