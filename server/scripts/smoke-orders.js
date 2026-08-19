// End-to-end smoke for Step 8 (order management). Walks:
//
//   register buyer + 2 vendors → admin approves both
//   → admin creates 1 category
//   → vendor1 creates 2 products, vendor2 creates 1 product
//   → buyer registers, adds 1 item from each vendor, adds an address
//   → POST /checkout/create-payment-intent  → 2 orders, both pending_payment
//   → handlePaymentSucceeded(piId)         → both orders flip to 'paid'
//
//   Then exercises Step 8 endpoints:
//     buyer GET /orders                → sees 2
//     buyer GET /orders?status=paid    → sees 2
//     vendor1 GET /vendor/orders       → sees 1 (vendor2's order excluded)
//     vendor1 PATCH /:id/status (paid → processing)             → ok
//     vendor1 PATCH /:id/status (processing → shipped, no track) → 400
//     vendor1 PATCH /:id/status (processing → shipped + track)   → ok
//     vendor1 PATCH /:id/status (shipped → delivered)           → ok
//     buyer GET /orders/:id            → statusHistory has all 4 entries
//     vendor1 GET /vendor/orders/stats → numbers match
//
//   Bad-transition guards:
//     vendor1 PATCH delivered → shipped → 400
//     buyer POST /:id/cancel  on delivered → 400
//
//   Cancel happy path:
//     buyer POST /orders/{vendor2_orderId}/cancel { reason } → ok
//       → status='cancelled', paymentStatus='refunded', refundId starts re_stub_
//       → vendor2's product stock incremented back
//       → notifications: refund_issued + order_cancelled_by_buyer
//
//   Auth/role guards:
//     no-auth GET /vendor/orders → 401
//     buyer  GET /vendor/orders  → 403 (role) — vendor1User has been a vendor since setup
//     stranger buyer GET /orders/:id → 404 (NOT 403) for someone else's order
//
// Stripe is bypassed via STRIPE_STUB=1 — no API calls leave the box.
//
// Run: `npm run smoke:orders`. Uses the in-memory Mongo pattern of the other
// smokes; no env file required.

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

  // ---------- 1. Vendors + admin ----------
  console.log('\n[smoke] 1. vendors + admin');
  const v1User = await register({ name: 'Vendor One', email: 'v1@example.com', role: 'vendor' });
  const v2User = await register({ name: 'Vendor Two', email: 'v2@example.com', role: 'vendor' });
  const v1Vendor = await applyVendor(v1User.accessToken, { shopName: 'Shop One', nicNumber: '11111-1111111-1' });
  const v2Vendor = await applyVendor(v2User.accessToken, { shopName: 'Shop Two', nicNumber: '22222-2222222-2' });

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

  // ---------- 2. Category + products ----------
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
  await createProduct(v1User.accessToken, { name: 'Pad', price: 500, stock: 20 });
  const v2p1 = await createProduct(v2User.accessToken, { name: 'Keyboard', price: 4000, stock: 5 });

  // ---------- 3. Buyer cart + address ----------
  console.log('\n[smoke] 3. buyer setup');
  const buyer = await register({ name: 'Buyer Bee', email: 'bee@example.com', role: 'buyer' });
  const auth = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);

  for (const [pid, qty] of [[v1p1._id, 1], [v2p1._id, 1]]) {
    const r = await auth(supertest(app).post('/api/v1/cart/items').send({ productId: pid, qty }));
    expect(r.status === 200, `add to cart ${pid} x${qty}`);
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

  // ---------- 4. Checkout + simulate payment ----------
  console.log('\n[smoke] 4. checkout → paid');
  const piResp = await auth(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId }),
  );
  expect(piResp.status === 201, 'create-payment-intent 201');
  const { paymentIntentId } = piResp.body.data;

  const { handlePaymentSucceeded } = await import('../src/services/checkout.service.js');
  const result = await handlePaymentSucceeded(paymentIntentId);
  expect(result.processed === 2, 'processed both orders');

  const { Order } = await import('../src/models/Order.js');
  const allOrders = await Order.find({ paymentIntentId }).sort({ createdAt: 1 }).lean();
  expect(allOrders.length === 2, '2 orders in db');
  const v1Order = allOrders.find((o) => String(o.vendorId) === String(v1Vendor._id));
  const v2Order = allOrders.find((o) => String(o.vendorId) === String(v2Vendor._id));
  expect(Boolean(v1Order && v2Order), 'one order per vendor');
  expect(v1Order.status === 'paid' && v2Order.status === 'paid', 'both paid');

  // ---------- 5. Buyer reads ----------
  console.log('\n[smoke] 5. buyer reads');
  const myList = await auth(supertest(app).get('/api/v1/orders'));
  expect(myList.status === 200 && myList.body.data.total === 2, 'GET /orders → 2');

  const myFiltered = await auth(supertest(app).get('/api/v1/orders?status=paid'));
  expect(
    myFiltered.body.data.total === 2,
    `GET /orders?status=paid → 2 (got ${myFiltered.body.data.total})`,
  );

  const myFilteredEmpty = await auth(supertest(app).get('/api/v1/orders?status=cancelled'));
  expect(myFilteredEmpty.body.data.total === 0, '?status=cancelled → 0 before any cancellation');

  // ---------- 6. Vendor1 happy-path transitions ----------
  console.log('\n[smoke] 6. vendor1 transitions paid → processing → shipped → delivered');
  const v1Auth = (h) => h.set('Authorization', `Bearer ${v1User.accessToken}`);

  const vList = await v1Auth(supertest(app).get('/api/v1/vendor/orders'));
  expect(vList.status === 200, 'vendor1 GET /vendor/orders 200');
  expect(vList.body.data.total === 1, `vendor1 sees 1 order (got ${vList.body.data.total})`);
  expect(
    String(vList.body.data.items[0]._id) === String(v1Order._id),
    'vendor1 only sees their own order',
  );

  // paid → processing
  const toProcessing = await v1Auth(
    supertest(app)
      .patch(`/api/v1/vendor/orders/${v1Order._id}/status`)
      .send({ status: 'processing' }),
  );
  expect(toProcessing.status === 200, 'paid → processing 200');
  expect(toProcessing.body.data.order.status === 'processing', 'status now processing');

  // processing → shipped without tracking → 400
  const shipNoTrack = await v1Auth(
    supertest(app)
      .patch(`/api/v1/vendor/orders/${v1Order._id}/status`)
      .send({ status: 'shipped' }),
  );
  expect(shipNoTrack.status === 400, 'shipped without trackingNumber → 400');

  // processing → shipped with tracking → 200
  const toShipped = await v1Auth(
    supertest(app)
      .patch(`/api/v1/vendor/orders/${v1Order._id}/status`)
      .send({ status: 'shipped', trackingNumber: 'TRK-123-XYZ' }),
  );
  expect(toShipped.status === 200, 'processing → shipped (with tracking) 200');
  expect(toShipped.body.data.order.trackingNumber === 'TRK-123-XYZ', 'tracking saved');

  // shipped → delivered
  const toDelivered = await v1Auth(
    supertest(app)
      .patch(`/api/v1/vendor/orders/${v1Order._id}/status`)
      .send({ status: 'delivered' }),
  );
  expect(toDelivered.status === 200, 'shipped → delivered 200');

  // ---------- 7. Bad transitions ----------
  console.log('\n[smoke] 7. bad transitions');
  // vendor1 attempts to advance vendor2's order — body is valid (no tracking
  // needed for 'processing'), so we reach the service, which can't find the
  // order under vendor1's _id and 404s.
  const skipStep = await v1Auth(
    supertest(app)
      .patch(`/api/v1/vendor/orders/${v2Order._id}/status`)
      .send({ status: 'processing' }),
  );
  expect(skipStep.status === 404, 'vendor1 cannot touch vendor2 order (404)');

  const v2Auth = (h) => h.set('Authorization', `Bearer ${v2User.accessToken}`);
  const skipPaidToShipped = await v2Auth(
    supertest(app)
      .patch(`/api/v1/vendor/orders/${v2Order._id}/status`)
      .send({ status: 'shipped', trackingNumber: 'X-Y' }),
  );
  expect(skipPaidToShipped.status === 400, 'paid → shipped rejected (400)');

  const goBack = await v1Auth(
    supertest(app)
      .patch(`/api/v1/vendor/orders/${v1Order._id}/status`)
      .send({ status: 'processing' }),
  );
  expect(goBack.status === 400, 'delivered → processing rejected (400)');

  const cancelDelivered = await auth(
    supertest(app)
      .post(`/api/v1/orders/${v1Order._id}/cancel`)
      .send({ reason: 'changed my mind about the mouse' }),
  );
  expect(cancelDelivered.status === 400, 'cancel of delivered order rejected (400)');

  // ---------- 8. Detail + statusHistory ----------
  console.log('\n[smoke] 8. buyer detail timeline');
  const detail = await auth(supertest(app).get(`/api/v1/orders/${v1Order._id}`));
  expect(detail.status === 200, 'GET /orders/:id 200');
  const hist = detail.body.data.order.statusHistory;
  const hasAll = ['pending_payment', 'paid', 'processing', 'shipped', 'delivered'].every((s) =>
    hist.some((h) => h.status === s),
  );
  expect(
    hasAll,
    `statusHistory has all 5 transitions (got [${hist.map((h) => h.status).join(', ')}])`,
  );

  // ---------- 9. Cancel happy path ----------
  console.log('\n[smoke] 9. buyer cancels v2 order → refund + stock restore');
  const { Product } = await import('../src/models/Product.js');
  const v2pBefore = await Product.findById(v2p1._id).lean();

  const cancelResp = await auth(
    supertest(app)
      .post(`/api/v1/orders/${v2Order._id}/cancel`)
      .send({ reason: 'no longer needed for the project' }),
  );
  expect(cancelResp.status === 200, 'cancel 200');
  const cancelled = cancelResp.body.data.order;
  expect(cancelled.status === 'cancelled', 'order status=cancelled');
  expect(cancelled.paymentStatus === 'refunded', 'paymentStatus=refunded');
  expect(/^re_stub_/.test(cancelled.refundId || ''), `refundId starts re_stub_ (${cancelled.refundId})`);
  expect(cancelled.cancellationReason.length > 0, 'cancellationReason saved');

  const v2pAfter = await Product.findById(v2p1._id).lean();
  expect(
    v2pAfter.stock === v2pBefore.stock + 1,
    `stock restored ${v2pBefore.stock} → ${v2pAfter.stock}`,
  );

  const { Notification } = await import('../src/models/Notification.js');
  const notifs = await Notification.find({
    'meta.orderId': String(v2Order._id),
  }).lean();
  const hasRefundNotif = notifs.some((n) => n.type === 'refund_issued');
  const hasVendorNotif = notifs.some((n) => n.type === 'order_cancelled_by_buyer');
  expect(hasRefundNotif, 'buyer got refund_issued notification');
  expect(hasVendorNotif, 'vendor got order_cancelled_by_buyer notification');

  // ---------- 10. Vendor stats ----------
  console.log('\n[smoke] 10. vendor stats');
  const statsResp = await v1Auth(supertest(app).get('/api/v1/vendor/orders/stats'));
  expect(statsResp.status === 200, 'GET /vendor/orders/stats 200');
  const s = statsResp.body.data;
  // vendor1 has 1 order, status=delivered → counts toward revenue, not pending
  expect(s.ordersTotal === 1, `ordersTotal=1 (got ${s.ordersTotal})`);
  expect(s.ordersPending === 0, `ordersPending=0 (got ${s.ordersPending})`);
  expect(s.revenueAll === v1Order.total, `revenueAll=${v1Order.total} (got ${s.revenueAll})`);
  expect(s.revenue30d === v1Order.total, 'revenue30d matches (recent order)');
  expect(s.productsTotal === 2, `productsTotal=2 (got ${s.productsTotal})`);
  expect(s.productsActive === 2, `productsActive=2 (got ${s.productsActive})`);

  // ---------- 11. Auth/role guards ----------
  console.log('\n[smoke] 11. auth/role guards');
  const noAuth = await supertest(app).get('/api/v1/vendor/orders');
  expect(noAuth.status === 401, 'no auth → 401');

  const buyerHitsVendor = await auth(supertest(app).get('/api/v1/vendor/orders'));
  expect(buyerHitsVendor.status === 403, 'buyer → vendor 403');

  const vendorHitsBuyer = await v1Auth(supertest(app).get('/api/v1/orders'));
  expect(vendorHitsBuyer.status === 403, 'vendor → buyer 403');

  // Stranger buyer fetching another buyer's order → 404 (not 403).
  const stranger = await register({
    name: 'Stranger',
    email: 'stranger@example.com',
    role: 'buyer',
  });
  const peek = await supertest(app)
    .get(`/api/v1/orders/${v1Order._id}`)
    .set('Authorization', `Bearer ${stranger.accessToken}`);
  expect(peek.status === 404, "stranger fetching another's order → 404");

  console.log('\n[smoke] ✅ all order-management flows green');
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
