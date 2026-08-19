// End-to-end smoke for checkout (Step 7). Walks:
//
//   register vendor1 + vendor2 → admin approves both
//   → admin creates 1 category
//   → vendor1 creates 2 products, vendor2 creates 1 product
//   → buyer registers, adds all 3 to their cart, adds an address
//   → POST /checkout/create-payment-intent
//     → 2 Order docs created (one per vendor)
//     → linked via shared paymentIntentId
//     → totals match (subtotal + 200 PKR shipping per vendor)
//     → order.shippingAddress is a SNAPSHOT (not a ref)
//   → call handlePaymentSucceeded directly (bypassing Stripe)
//     → orders flip to status='paid', paymentStatus='succeeded'
//     → product stock decremented by qty
//     → buyer's cart is cleared
//     → notifications created (1 buyer + 2 vendors)
//   → call handlePaymentSucceeded a second time → idempotent (no extra notifs)
//   → call handlePaymentFailed on a *different* PI → orders flagged failed
//
// Stripe is bypassed via STRIPE_STUB=1 — no API calls leave the box.
//
// Run: `npm run smoke:checkout`. Uses the same in-memory Mongo pattern as the
// other smokes; no env file required.

import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

let mongo;

const fakePng = () => Buffer.from('PNG_FAKE', 'utf8');

async function main() {
  console.log('[smoke] starting in-memory Mongo…');
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  process.env.JWT_ACCESS_SECRET = 'smoke-access';
  process.env.JWT_REFRESH_SECRET = 'smoke-refresh';
  process.env.JWT_ACCESS_EXPIRES_IN = '15m';
  process.env.JWT_REFRESH_EXPIRES_IN = '7d';
  process.env.ADMIN_EMAIL = 'admin@vendora.local';
  process.env.ADMIN_PASSWORD = 'AdminPass123';
  process.env.STORAGE_DRIVER = 'memory';
  process.env.STRIPE_STUB = '1';
  console.log('[smoke] Mongo at', process.env.MONGODB_URI);

  const { createApp } = await import('../src/app.js');
  const supertest = (await import('supertest')).default;

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('[smoke] mongoose connected');

  const app = createApp();
  const expect = (cond, label) => {
    if (!cond) throw new Error(`assertion failed: ${label}`);
    console.log(`  ✔ ${label}`);
  };

  async function register({ name, email, role }) {
    const r = await supertest(app)
      .post('/api/v1/auth/register')
      .send({ name, email, password: 'Password123', role });
    if (r.status !== 201) {
      console.error(r.body);
      throw new Error(`register ${email} failed`);
    }
    return { user: r.body.data.user, accessToken: r.body.data.accessToken };
  }

  async function login(email, password) {
    const r = await supertest(app).post('/api/v1/auth/login').send({ email, password });
    if (r.status !== 200) throw new Error(`login ${email} failed`);
    return { user: r.body.data.user, accessToken: r.body.data.accessToken };
  }

  async function applyVendor(token, { shopName, nicNumber }) {
    const r = await supertest(app)
      .post('/api/v1/vendor/apply')
      .set('Authorization', `Bearer ${token}`)
      .field('shopName', shopName)
      .field('description', `${shopName} — small-batch goods sold to humans of taste.`)
      .field('nicNumber', nicNumber)
      .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
      .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
    if (r.status !== 201) {
      console.error(r.body);
      throw new Error(`apply ${shopName} failed`);
    }
    return r.body.data.vendor;
  }

  // ---------- 1. Setup vendors + admin ----------
  console.log('\n[smoke] 1. setup vendors + admin');
  const v1User = await register({ name: 'Vendor One', email: 'v1@example.com', role: 'vendor' });
  const v2User = await register({ name: 'Vendor Two', email: 'v2@example.com', role: 'vendor' });
  const v1Vendor = await applyVendor(v1User.accessToken, { shopName: 'Shop One', nicNumber: '11111-1111111-1' });
  const v2Vendor = await applyVendor(v2User.accessToken, { shopName: 'Shop Two', nicNumber: '22222-2222222-2' });

  // Seed admin via the script (same pattern as smoke-products).
  await mongoose.disconnect();
  const { spawnSync } = await import('node:child_process');
  const seed = spawnSync(process.execPath, [path.join(here, 'seed-admin.js')], {
    encoding: 'utf8',
    env: { ...process.env },
  });
  if (seed.status !== 0) {
    console.error(seed.stdout, seed.stderr);
    throw new Error('seed failed');
  }
  await mongoose.connect(process.env.MONGODB_URI);
  const admin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);

  await supertest(app)
    .patch(`/api/v1/admin/vendors/${v1Vendor._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  await supertest(app)
    .patch(`/api/v1/admin/vendors/${v2Vendor._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);

  // ---------- 2. Category + 3 products across 2 vendors ----------
  console.log('\n[smoke] 2. category + products');
  const cat = (await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Misc')).body.data.category;

  async function createProduct(token, { name, price, stock }) {
    const r = await supertest(app)
      .post('/api/v1/vendor/products')
      .set('Authorization', `Bearer ${token}`)
      .field('name', name)
      .field('description', `${name} — long enough description to satisfy validation.`)
      .field('price', String(price))
      .field('stock', String(stock))
      .field('categoryId', cat._id)
      .field('status', 'active')
      .attach('images', fakePng(), { filename: 'a.png', contentType: 'image/png' });
    if (r.status !== 201) {
      console.error(r.body);
      throw new Error(`create product ${name} failed`);
    }
    return r.body.data.product;
  }

  const v1p1 = await createProduct(v1User.accessToken, { name: 'Mouse', price: 1500, stock: 10 });
  const v1p2 = await createProduct(v1User.accessToken, { name: 'Pad', price: 500, stock: 20 });
  const v2p1 = await createProduct(v2User.accessToken, { name: 'Keyboard', price: 4000, stock: 5 });

  // ---------- 3. Buyer adds to cart + creates address ----------
  console.log('\n[smoke] 3. buyer setup');
  const buyer = await register({ name: 'Buyer Bee', email: 'bee@example.com', role: 'buyer' });
  const auth = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);

  for (const [pid, qty] of [
    [v1p1._id, 2],
    [v1p2._id, 1],
    [v2p1._id, 1],
  ]) {
    const r = await auth(supertest(app).post('/api/v1/cart/items').send({ productId: pid, qty }));
    expect(r.status === 200, `add ${pid} x${qty}`);
  }

  const addressResp = await auth(
    supertest(app).post('/api/v1/users/me/addresses').send({
      label: 'Home',
      fullName: 'Buyer Bee',
      phone: '03001234567',
      line1: '123 Main Street',
      city: 'Karachi',
      province: 'Sindh',
      postalCode: '74000',
    }),
  );
  expect(addressResp.status === 201, 'address created');
  const addressId = addressResp.body.data.address._id;

  // ---------- 4. Create payment intent → multi-vendor split ----------
  console.log('\n[smoke] 4. POST /checkout/create-payment-intent');
  const piResp = await auth(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId }),
  );
  expect(piResp.status === 201, 'create-payment-intent 201');
  const { paymentIntentId, clientSecret, orderIds, total } = piResp.body.data;

  expect(typeof clientSecret === 'string' && clientSecret.length > 0, 'clientSecret returned');
  expect(paymentIntentId.startsWith('pi_stub_'), 'stub PI id');
  expect(orderIds.length === 2, '2 orders created (one per vendor)');

  // Expected math:
  //   v1 subtotal = 1500*2 + 500*1 = 3500, +200 shipping = 3700
  //   v2 subtotal = 4000*1 = 4000, +200 shipping = 4200
  //   grand total = 7900
  expect(total === 7900, `grand total = 7900 (got ${total})`);

  // ---------- 5. Inspect orders ----------
  console.log('\n[smoke] 5. inspect orders');
  const { Order } = await import('../src/models/Order.js');
  const orders = await Order.find({ paymentIntentId }).sort({ createdAt: 1 }).lean();
  expect(orders.length === 2, '2 orders saved');

  const byVendor = new Map(orders.map((o) => [String(o.vendorId), o]));
  const o1 = byVendor.get(String(v1Vendor._id));
  const o2 = byVendor.get(String(v2Vendor._id));
  expect(Boolean(o1 && o2), 'one order per vendor');
  expect(o1.subtotal === 3500 && o1.shippingFee === 200 && o1.total === 3700, 'v1 order math');
  expect(o2.subtotal === 4000 && o2.shippingFee === 200 && o2.total === 4200, 'v2 order math');
  expect(o1.status === 'pending_payment' && o2.status === 'pending_payment', 'orders pending_payment');
  expect(o1.paymentStatus === 'pending' && o2.paymentStatus === 'pending', 'paymentStatus pending');
  expect(/^VND-\d{4}-\d{6}$/.test(o1.orderNumber), `o1 orderNumber format (${o1.orderNumber})`);
  expect(o1.orderNumber !== o2.orderNumber, 'orderNumbers unique across orders');

  // Address is a SNAPSHOT — not an ObjectId ref.
  expect(o1.shippingAddress.line1 === '123 Main Street', 'shipping address snapshot saved');
  expect(o1.shippingAddress.country === 'Pakistan', 'shipping address country');

  // statusHistory has the creation entry.
  expect(o1.statusHistory.length === 1 && o1.statusHistory[0].status === 'pending_payment', 'statusHistory seeded');

  // ---------- 6. Simulate payment_intent.succeeded ----------
  console.log('\n[smoke] 6. handlePaymentSucceeded');
  const { handlePaymentSucceeded, handlePaymentFailed } = await import('../src/services/checkout.service.js');
  const { Notification } = await import('../src/models/Notification.js');
  const { Product } = await import('../src/models/Product.js');
  const { Cart } = await import('../src/models/Cart.js');

  const result = await handlePaymentSucceeded(paymentIntentId);
  expect(result.processed === 2, 'processed 2 orders');
  expect(result.alreadyProcessed === false, 'first run not flagged as already-processed');

  const after = await Order.find({ paymentIntentId }).lean();
  expect(after.every((o) => o.status === 'paid'), 'all orders status=paid');
  expect(after.every((o) => o.paymentStatus === 'succeeded'), 'all paymentStatus=succeeded');
  expect(after.every((o) => o.statusHistory.some((h) => h.status === 'paid')), 'paid pushed onto history');

  // Stock decremented
  const v1p1After = await Product.findById(v1p1._id).lean();
  const v1p2After = await Product.findById(v1p2._id).lean();
  const v2p1After = await Product.findById(v2p1._id).lean();
  expect(v1p1After.stock === 8, `Mouse stock 10-2=8 (got ${v1p1After.stock})`);
  expect(v1p2After.stock === 19, `Pad stock 20-1=19 (got ${v1p2After.stock})`);
  expect(v2p1After.stock === 4, `Keyboard stock 5-1=4 (got ${v2p1After.stock})`);

  // Cart cleared
  const cartAfter = await Cart.findOne({ userId: buyer.user._id }).lean();
  expect(cartAfter && cartAfter.items.length === 0, 'cart cleared');

  // Notifications: 1 buyer + 1 per vendor
  const notifs = await Notification.find({ 'meta.paymentIntentId': paymentIntentId }).lean();
  expect(notifs.length === 3, `3 notifications (1 buyer + 2 vendors), got ${notifs.length}`);
  expect(notifs.find((n) => n.type === 'order_paid'), 'buyer order_paid notification');
  expect(notifs.filter((n) => n.type === 'new_order').length === 2, '2 new_order notifications');

  // ---------- 7. Idempotency ----------
  console.log('\n[smoke] 7. idempotent webhook');
  const second = await handlePaymentSucceeded(paymentIntentId);
  expect(second.processed === 0 && second.alreadyProcessed === true, 'second call is a no-op');
  const notifsAgain = await Notification.find({ 'meta.paymentIntentId': paymentIntentId }).lean();
  expect(notifsAgain.length === 3, 'no extra notifications on replay');
  const v1p1Again = await Product.findById(v1p1._id).lean();
  expect(v1p1Again.stock === 8, 'stock not double-decremented');

  // ---------- 8. payment_failed flow on a separate PI ----------
  console.log('\n[smoke] 8. handlePaymentFailed');
  // Need fresh cart to make a 2nd order group. Add one product, retry.
  await auth(supertest(app).post('/api/v1/cart/items').send({ productId: v1p1._id, qty: 1 }));
  const piResp2 = await auth(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId }),
  );
  expect(piResp2.status === 201, '2nd create-payment-intent 201');
  const pi2 = piResp2.body.data.paymentIntentId;
  expect(pi2 !== paymentIntentId, '2nd PI is distinct');

  const failResult = await handlePaymentFailed(pi2, 'card declined (test)');
  expect(failResult.processed === 1, 'handlePaymentFailed touched 1 order');
  const failedOrders = await Order.find({ paymentIntentId: pi2 }).lean();
  expect(failedOrders.every((o) => o.paymentStatus === 'failed'), 'orders flagged failed');
  const failNotifs = await Notification.find({
    'meta.paymentIntentId': pi2,
    type: 'payment_failed',
  }).lean();
  expect(failNotifs.length === 1, 'buyer got payment_failed notification');

  // ---------- 9. Auth/role guards ----------
  console.log('\n[smoke] 9. role guards');
  const noAuth = await supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId });
  expect(noAuth.status === 401, 'no auth → 401');
  const vendorTry = await supertest(app)
    .post('/api/v1/checkout/create-payment-intent')
    .set('Authorization', `Bearer ${v1User.accessToken}`)
    .send({ addressId });
  expect(vendorTry.status === 403, 'vendor → 403');

  // ---------- 10. /orders read APIs ----------
  console.log('\n[smoke] 10. /orders read APIs');
  const myOrders = await auth(supertest(app).get('/api/v1/orders'));
  expect(myOrders.status === 200, 'GET /orders 200');
  expect(myOrders.body.data.total === 3, '3 orders for buyer (2 paid + 1 pending after fail)');

  const byPi = await auth(
    supertest(app).get(`/api/v1/orders/by-payment-intent/${paymentIntentId}`),
  );
  expect(byPi.body.data.items.length === 2, 'by-payment-intent returns 2 orders');
  expect(byPi.body.data.items[0].vendor?.shopName, 'vendor populated on read');

  // 404-ish: hitting the same endpoint for a stranger's PI returns []
  const otherBuyer = await register({
    name: 'Other Buyer',
    email: 'other@example.com',
    role: 'buyer',
  });
  const otherPeek = await supertest(app)
    .get(`/api/v1/orders/by-payment-intent/${paymentIntentId}`)
    .set('Authorization', `Bearer ${otherBuyer.accessToken}`);
  expect(otherPeek.body.data.items.length === 0, 'other buyer sees no orders for our PI');

  console.log('\n[smoke] ✅ all checkout flows green');
  return 0;
}

main()
  .then(async (code) => {
    await mongoose.disconnect().catch(() => {});
    if (mongo) await mongo.stop();
    process.exit(code ?? 0);
  })
  .catch(async (err) => {
    console.error('\n[smoke] ❌', err);
    await mongoose.disconnect().catch(() => {});
    if (mongo) await mongo.stop();
    process.exit(1);
  });
