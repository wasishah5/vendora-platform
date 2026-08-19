import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createCheckoutSession,
  placeCodOrder,
  handlePaymentSucceeded,
  handlePaymentFailed,
} from '../services/checkout.service.js';
import { constructWebhookEvent } from '../services/payment.service.js';

export const createPaymentIntent = asyncHandler(async (req, res) => {
  const result = await createCheckoutSession(req.user.id, req.body.addressId);
  res.status(201).json({ success: true, data: result });
});

export const placeCod = asyncHandler(async (req, res) => {
  const result = await placeCodOrder(req.user.id, req.body.addressId);
  res.status(201).json({ success: true, data: result });
});

// Stripe webhook handler. Mounted on the app *before* express.json() with
// express.raw({ type: 'application/json' }) so we get the bytes Stripe
// signed. Always return 200 (or Stripe retries forever); we log + 400 only
// for signature failures, which is the documented Stripe behavior.
export const stripeWebhook = async (req, res) => {
  const signature = req.headers['stripe-signature'];

  let event;
  try {
    event = constructWebhookEvent(req.body, signature);
  } catch (err) {
    console.error('[stripe-webhook] signature verification failed:', err?.message);
    return res.status(400).send(`Webhook Error: ${err?.message || 'invalid signature'}`);
  }

  // eslint-disable-next-line no-console
  console.log('[stripe-webhook] received', event?.type, event?.id);

  try {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const pi = event.data.object;
        await handlePaymentSucceeded(pi.id);
        break;
      }
      case 'payment_intent.payment_failed': {
        const pi = event.data.object;
        const reason =
          pi.last_payment_error?.message ||
          pi.last_payment_error?.code ||
          'Payment failed';
        await handlePaymentFailed(pi.id, reason);
        break;
      }
      default:
        // Other event types we just ignore — but still 200 so Stripe stops
        // retrying.
        break;
    }
  } catch (err) {
    // Never throw out of a webhook — log and ack. The retry loop is the
    // last thing we want firing while we figure out what broke.
    console.error('[stripe-webhook] handler error', event?.type, err);
  }

  res.json({ received: true });
};
