import Stripe from 'stripe';
import { env } from './env.js';

let _client = null;

// Lazy-initialize. In stub mode (tests / local without keys) we never
// instantiate Stripe at all; the payment service routes around it. The
// pinned API version locks the response shape so a Stripe-side rev doesn't
// break us silently.
export function getStripe() {
  if (env.stripe.stub) return null;
  if (_client) return _client;
  if (!env.stripe.secretKey) {
    throw new Error(
      'STRIPE_SECRET_KEY is required (or set STRIPE_STUB=1 for tests/offline dev)',
    );
  }
  _client = new Stripe(env.stripe.secretKey, { apiVersion: '2024-09-30.acacia' });
  return _client;
}

export const isStripeStub = () => env.stripe.stub;
