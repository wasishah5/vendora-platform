import { loadStripe } from '@stripe/stripe-js';

// Module-level singleton — the Stripe.js script is heavy, so we load it
// exactly once per session. `loadStripe` returns null if the publishable
// key is missing/invalid, which we surface to the UI via the helper below.
let stripePromise = null;

export function getStripePromise() {
  if (stripePromise) return stripePromise;
  const key = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
  // eslint-disable-next-line no-console
  console.log('[checkout] VITE_STRIPE_PUBLISHABLE_KEY present?', Boolean(key));
  if (!key) {
    // Don't throw — render-time checks decide what to show. Returning a
    // resolved-null promise keeps the type stable.
    return Promise.resolve(null);
  }
  stripePromise = loadStripe(key);
  return stripePromise;
}

export function hasStripeKey() {
  return Boolean(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY);
}
