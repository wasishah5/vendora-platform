import { getStripe, isStripeStub } from '../config/stripe.js';
import { env } from '../config/env.js';

// IMPORTANT: amount semantics.
//
// Stripe's API expects amounts in the *smallest currency unit*. PKR is a
// 2-decimal currency in Stripe's API — Rs 1 = 100 paisa — so rupee amounts
// must be multiplied by 100 to convert to paisa before passing to Stripe.
// Stripe's zero-decimal list (JPY, KRW, VND, BIF, CLP, …) does NOT include
// PKR; treating it as zero-decimal will make Stripe interpret 2000 as Rs 20.
//
// Convention inside this service: callers pass an integer *rupee* amount; we
// convert to paisa at the Stripe boundary only. Order docs and the API
// response continue to use rupees.

function stubId(prefix = 'pi_stub') {
  const rand = Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

export async function createPaymentIntent({
  amount,
  currency = env.stripe.currency,
  metadata = {},
}) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error('createPaymentIntent: amount must be a positive integer (rupees)');
  }

  // Convert PKR rupees to paisa (Stripe smallest unit). PKR is a 2-decimal
  // currency in Stripe's API, so 1 rupee = 100 paisa.
  const amountInPaisa = Math.round(amount * 100);

  if (isStripeStub()) {
    const id = stubId('pi_stub');
    return {
      id,
      client_secret: `${id}_secret_${Math.random().toString(36).slice(2, 10)}`,
      amount: amountInPaisa,
      currency,
      status: 'requires_payment_method',
      metadata,
    };
  }

  const stripe = getStripe();
  return stripe.paymentIntents.create({
    amount: amountInPaisa,
    currency,
    automatic_payment_methods: { enabled: true },
    metadata,
  });
}

export async function retrievePaymentIntent(id) {
  if (!id) throw new Error('retrievePaymentIntent: id required');
  if (isStripeStub()) {
    return { id, status: 'succeeded', amount: 0, currency: env.stripe.currency };
  }
  const stripe = getStripe();
  return stripe.paymentIntents.retrieve(id);
}

export async function createRefund({ paymentIntentId, amount, reason }) {
  if (!paymentIntentId) throw new Error('createRefund: paymentIntentId required');

  // Convert PKR rupees to paisa (Stripe smallest unit). PKR is a 2-decimal
  // currency in Stripe's API, so 1 rupee = 100 paisa. When `amount` is null
  // we omit it from the Stripe call → Stripe defaults to a full refund of
  // the original PaymentIntent.
  const amountInPaisa = amount != null ? Math.round(amount * 100) : null;

  if (isStripeStub()) {
    return {
      id: stubId('re_stub'),
      payment_intent: paymentIntentId,
      amount: amountInPaisa ?? 0,
      reason,
      status: 'succeeded',
    };
  }
  const stripe = getStripe();
  return stripe.refunds.create({
    payment_intent: paymentIntentId,
    ...(amountInPaisa != null ? { amount: amountInPaisa } : {}),
    ...(reason ? { reason } : {}),
  });
}

// Verify the Stripe-Signature header on a webhook payload. In stub mode we
// just JSON.parse — used by the smoke test, never in prod. Returns the parsed
// event.
export function constructWebhookEvent(rawBody, signature) {
  if (isStripeStub()) {
    return JSON.parse(rawBody.toString('utf8'));
  }
  if (!env.stripe.webhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET is required in non-stub mode');
  }
  const stripe = getStripe();
  return stripe.webhooks.constructEvent(
    rawBody,
    signature,
    env.stripe.webhookSecret,
  );
}
