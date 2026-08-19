// End-to-end smoke for the COD payment method. Walks:
//
//   register vendor + buyer → vendor approved → product created
//   buyer places COD order via POST /checkout/place-cod
//     → asserts paymentMethod=cod, status=confirmed, paymentStatus=unpaid
//     → stock decremented inline
//     → cart cleared
//     → vendor got 'new_order_cod' notification
//   vendor walks confirmed → processing → shipped (with tracking) → delivered
//     → on delivered: paymentStatus flips to 'collected'
//   buyer places a 2nd COD order, then cancels while still 'confirmed'
//     → status=cancelled, paymentStatus=unpaid (NOT refunded), refundId stays null
//     → cancellation history note mentions "(COD — no refund needed)"
//     → stock restored
//
// Stripe is bypassed via STRIPE_STUB=1 (also necessary because the COD
// path doesn't touch Stripe at all — but Stripe must still be loaded).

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
    if (r.status !== 201) throw new Error(`register ${email} failed`);
    return { user: r.body.data.user, accessToken: r.body.data.accessToken };
  }
  async function login(email, password) {
    return supertest(app).post('/api/v1/auth/login').send({ email, password });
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
    if (r.status !== 201) throw new Error(`apply ${shopName} failed`);
    return r.body.data.vendor;
  }

  console.log('\n[smoke] 1. setup');
  const vUser = await register({ name: 'Vendor One', email: 'v@example.com', role: 'vendor' });
  const v = await applyVendor(vUser.accessToken, { shopName: 'Shop One', nicNumber: '11111-1111111-1' });
  await mongoose.disconnect();
  const { spawnSync } = await import('node:child_process');
  const seed = spawnSync(process.execPath, [path.join(here, 'seed-admin.js')], {
    encoding: 'utf8', env: { ...process.env },
  });
  if (seed.status !== 0) throw new Error('seed failed');
  await mongoose.connect(process.env.MONGODB_URI);
  const adminLogin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  const admin = adminLogin.body.data;
  await supertest(app)
    .patch(`/api/v1/admin/vendors/${v._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  const cat = (await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Misc')).body.data.category;
  const product = (await supertest(app)
    .post('/api/v1/vendor/products')
    .set('Authorization', `Bearer ${vUser.accessToken}`)
    .field('name', 'Mouse')
    .field('description', 'Optical mouse — long enough description to satisfy validation.')
    .field('price', '1500')
    .field('stock', '20')
    .field('categoryId', cat._id)
    .field('status', 'active')
    .attach('images', fakePng(), { filename: 'a.png', contentType: 'image/png' })).body.data.product;

  const buyer = await register({ name: 'Alice Buyer', email: 'alice@example.com', role: 'buyer' });
  const a = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);
  await a(supertest(app).post('/api/v1/cart/items').send({ productId: product._id, qty: 2 }));
  const addr = (await a(
    supertest(app).post('/api/v1/users/me/addresses').send({
      label: 'Home', fullName: 'Alice', phone: '03001111111',
      line1: '1 Street', city: 'Karachi', province: 'Sindh', postalCode: '74000',
    }),
  )).body.data.address;

  // ---------- 2. POST /checkout/place-cod ----------
  console.log('\n[smoke] 2. place COD order');
  const codResp = await a(
    supertest(app).post('/api/v1/checkout/place-cod').send({ addressId: addr._id }),
  );
  expect(codResp.status === 201, 'place-cod 201');
  expect(codResp.body.data.paymentMethod === 'cod', 'response paymentMethod=cod');
  expect(Array.isArray(codResp.body.data.orderIds) && codResp.body.data.orderIds.length === 1, 'one order created');
  expect(codResp.body.data.total === 1500 * 2 + 200, `total=3200 (got ${codResp.body.data.total})`);

  const { Order } = await import('../src/models/Order.js');
  const order = await Order.findById(codResp.body.data.orderIds[0]).lean();
  expect(order.paymentMethod === 'cod', 'order.paymentMethod=cod');
  expect(order.status === 'confirmed', `order.status=confirmed (got ${order.status})`);
  expect(order.paymentStatus === 'unpaid', `order.paymentStatus=unpaid (got ${order.paymentStatus})`);
  expect(order.paymentIntentId === null, 'no paymentIntentId for COD');
  expect(order.statusHistory.length === 1 && order.statusHistory[0].status === 'confirmed', 'history seeded');

  const { Product } = await import('../src/models/Product.js');
  const pAfter = await Product.findById(product._id).lean();
  expect(pAfter.stock === 20 - 2, `stock decremented (20→${pAfter.stock})`);

  const { Cart } = await import('../src/models/Cart.js');
  const cartAfter = await Cart.findOne({ userId: buyer.user._id }).lean();
  expect(cartAfter && cartAfter.items.length === 0, 'cart cleared');

  const { Notification } = await import('../src/models/Notification.js');
  const vNotif = await Notification.findOne({ userId: vUser.user._id, type: 'new_order_cod' }).lean();
  expect(Boolean(vNotif), 'vendor got new_order_cod notification');

  // ---------- 3. Vendor walks → processing → shipped → delivered ----------
  console.log('\n[smoke] 3. vendor walks confirmed → processing → shipped → delivered');
  const v1Auth = (h) => h.set('Authorization', `Bearer ${vUser.accessToken}`);
  const toProc = await v1Auth(
    supertest(app).patch(`/api/v1/vendor/orders/${order._id}/status`).send({ status: 'processing' }),
  );
  expect(toProc.status === 200, 'confirmed → processing 200');
  expect(toProc.body.data.order.status === 'processing', 'status=processing');

  const toShip = await v1Auth(
    supertest(app).patch(`/api/v1/vendor/orders/${order._id}/status`).send({ status: 'shipped', trackingNumber: 'TRK-COD-1' }),
  );
  expect(toShip.status === 200, 'processing → shipped 200');

  const toDel = await v1Auth(
    supertest(app).patch(`/api/v1/vendor/orders/${order._id}/status`).send({ status: 'delivered' }),
  );
  expect(toDel.status === 200, 'shipped → delivered 200');
  expect(toDel.body.data.order.paymentStatus === 'collected', `paymentStatus=collected on delivery (got ${toDel.body.data.order.paymentStatus})`);

  // ---------- 4. 2nd COD order, cancel while confirmed ----------
  console.log('\n[smoke] 4. 2nd COD order → buyer cancels while confirmed');
  await a(supertest(app).post('/api/v1/cart/items').send({ productId: product._id, qty: 3 }));
  const cod2 = await a(
    supertest(app).post('/api/v1/checkout/place-cod').send({ addressId: addr._id }),
  );
  expect(cod2.status === 201, '2nd place-cod 201');
  const order2Id = cod2.body.data.orderIds[0];

  const stockBeforeCancel = (await Product.findById(product._id).lean()).stock;
  expect(stockBeforeCancel === 20 - 2 - 3, `stock before cancel = 15 (got ${stockBeforeCancel})`);

  const cancelResp = await a(
    supertest(app)
      .post(`/api/v1/orders/${order2Id}/cancel`)
      .send({ reason: 'changed my mind, sorry' }),
  );
  expect(cancelResp.status === 200, 'cancel COD order 200');
  const cancelled = cancelResp.body.data.order;
  expect(cancelled.status === 'cancelled', 'status=cancelled');
  expect(cancelled.paymentStatus === 'unpaid', `paymentStatus stays unpaid (got ${cancelled.paymentStatus})`);
  expect(cancelled.refundId == null, 'refundId stays null for COD');
  expect(
    cancelled.statusHistory.some((h) => h.status === 'cancelled' && /COD — no refund needed/.test(h.note)),
    'history note mentions COD — no refund needed',
  );

  const stockAfterCancel = (await Product.findById(product._id).lean()).stock;
  expect(stockAfterCancel === 20 - 2, `stock restored after cancel (got ${stockAfterCancel})`);

  // ---------- 5. Cancel guards: cancelling shipped/delivered COD → 400 ----------
  console.log('\n[smoke] 5. cancel guards on COD');
  const cancelDelivered = await a(
    supertest(app).post(`/api/v1/orders/${order._id}/cancel`).send({ reason: 'too late to ask anyway' }),
  );
  expect(cancelDelivered.status === 400, "can't cancel delivered COD order (400)");

  // ---------- 6. Existing Stripe path still works ----------
  console.log('\n[smoke] 6. Stripe path untouched');
  // Add another item, run the original PI flow.
  await a(supertest(app).post('/api/v1/cart/items').send({ productId: product._id, qty: 1 }));
  const piResp = await a(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId: addr._id }),
  );
  expect(piResp.status === 201, 'create-payment-intent still works');
  expect(typeof piResp.body.data.clientSecret === 'string' && piResp.body.data.clientSecret.length > 0, 'clientSecret returned');
  const stripeOrder = await Order.findOne({ paymentIntentId: piResp.body.data.paymentIntentId }).lean();
  expect(stripeOrder.paymentMethod === 'stripe', 'Stripe order paymentMethod=stripe');
  expect(stripeOrder.status === 'pending_payment', 'Stripe order starts pending_payment');

  console.log('\n[smoke] ✅ all COD flows green');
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
