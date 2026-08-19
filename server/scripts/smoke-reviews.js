// End-to-end smoke for Step 9 (reviews & ratings). Walks two buyers through
// the full purchase + delivery + review pipeline so we exercise:
//
//   buyer1 → checkout → handlePaymentSucceeded → vendor advances to delivered
//        → POST /reviews (5★)              → product avg=5.0, count=1
//        → POST same review again          → 409
//
//   buyer2 → independent checkout + delivery
//        → POST /reviews (3★)              → product avg=4.0, count=2
//
//   buyer1 → PATCH their review to 4★      → product avg=3.5, count=2
//   buyer2 → DELETE their review           → product avg=4.0, count=1
//
//   public GET /reviews/product/:id        → reviews + distribution
//   buyer1 → GET /reviews/mine?orderId=    → finds their review on the order
//
// Stripe is bypassed via STRIPE_STUB=1 — no API calls leave the box.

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
    if (r.status !== 201) throw new Error(`apply ${shopName} failed`);
    return r.body.data.vendor;
  }

  async function bringOrderToDelivered({ buyer, vendorUser, vendorId, productId, addressId }) {
    const auth = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);
    const vAuth = (h) => h.set('Authorization', `Bearer ${vendorUser.accessToken}`);

    await auth(supertest(app).post('/api/v1/cart/items').send({ productId, qty: 1 }));
    const piResp = await auth(
      supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId }),
    );
    const piId = piResp.body.data.paymentIntentId;
    const { handlePaymentSucceeded } = await import('../src/services/checkout.service.js');
    await handlePaymentSucceeded(piId);

    const { Order } = await import('../src/models/Order.js');
    const order = await Order.findOne({ paymentIntentId: piId, vendorId }).lean();
    if (!order) throw new Error('order not found after payment');

    await vAuth(
      supertest(app)
        .patch(`/api/v1/vendor/orders/${order._id}/status`)
        .send({ status: 'processing' }),
    );
    await vAuth(
      supertest(app)
        .patch(`/api/v1/vendor/orders/${order._id}/status`)
        .send({ status: 'shipped', trackingNumber: 'TRK-XYZ-001' }),
    );
    await vAuth(
      supertest(app)
        .patch(`/api/v1/vendor/orders/${order._id}/status`)
        .send({ status: 'delivered' }),
    );
    return order;
  }

  // ---------- 1. Vendor + product + admin ----------
  console.log('\n[smoke] 1. vendor + product');
  const vUser = await register({ name: 'Vendor One', email: 'v@example.com', role: 'vendor' });
  const vendor = await applyVendor(vUser.accessToken, { shopName: 'Shop One', nicNumber: '11111-1111111-1' });

  await mongoose.disconnect();
  const { spawnSync } = await import('node:child_process');
  const seed = spawnSync(process.execPath, [path.join(here, 'seed-admin.js')], {
    encoding: 'utf8',
    env: { ...process.env },
  });
  if (seed.status !== 0) throw new Error('seed failed');
  await mongoose.connect(process.env.MONGODB_URI);
  const admin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);

  await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendor._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);

  const cat = (await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Misc')).body.data.category;

  const product = (await supertest(app)
    .post('/api/v1/vendor/products')
    .set('Authorization', `Bearer ${vUser.accessToken}`)
    .field('name', 'Coffee Beans')
    .field('description', 'Fairtrade single-origin beans, roasted last week.')
    .field('price', '1500')
    .field('stock', '100')
    .field('categoryId', cat._id)
    .field('status', 'active')
    .attach('images', fakePng(), { filename: 'a.png', contentType: 'image/png' })).body.data.product;
  expect(Boolean(product._id), 'product created');
  expect(product.ratingsCount === 0, 'product starts at ratingsCount=0');

  // ---------- 2. Buyer1 full flow → 5★ review ----------
  console.log('\n[smoke] 2. buyer1 → delivered → 5★ review');
  const buyer1 = await register({ name: 'Alice Buyer', email: 'alice@example.com', role: 'buyer' });
  const a1 = (h) => h.set('Authorization', `Bearer ${buyer1.accessToken}`);
  const addr1 = (await a1(
    supertest(app).post('/api/v1/users/me/addresses').send({
      label: 'Home', fullName: 'Alice', phone: '03001111111',
      line1: '1 Street', city: 'Karachi', province: 'Sindh', postalCode: '74000',
    }),
  )).body.data.address;
  const order1 = await bringOrderToDelivered({
    buyer: buyer1,
    vendorUser: vUser,
    vendorId: vendor._id,
    productId: product._id,
    addressId: addr1._id,
  });

  const review1Resp = await a1(
    supertest(app).post('/api/v1/reviews').send({
      productId: product._id,
      orderId: order1._id,
      rating: 5,
      title: 'Outstanding beans',
      comment: 'Smooth, chocolatey, and the bag arrived faster than I expected. Will reorder.',
    }),
  );
  expect(review1Resp.status === 201, 'POST /reviews 201');
  expect(review1Resp.body.data.review.buyer.name === 'Alice Buyer', 'buyer name populated');

  const { Product } = await import('../src/models/Product.js');
  let p = await Product.findById(product._id).lean();
  expect(p.ratingsCount === 1, `ratingsCount=1 (got ${p.ratingsCount})`);
  expect(p.ratingsAvg === 5, `ratingsAvg=5 (got ${p.ratingsAvg})`);

  // Duplicate attempt → 409.
  const dup = await a1(
    supertest(app).post('/api/v1/reviews').send({
      productId: product._id,
      orderId: order1._id,
      rating: 4,
      title: 'Trying again',
      comment: 'Should be rejected because I already reviewed this order.',
    }),
  );
  expect(dup.status === 409, 'duplicate review → 409');

  // ---------- 3. Buyer2 full flow → 3★ review ----------
  console.log('\n[smoke] 3. buyer2 → delivered → 3★ review');
  const buyer2 = await register({ name: 'Bob Buyer', email: 'bob@example.com', role: 'buyer' });
  const a2 = (h) => h.set('Authorization', `Bearer ${buyer2.accessToken}`);
  const addr2 = (await a2(
    supertest(app).post('/api/v1/users/me/addresses').send({
      label: 'Home', fullName: 'Bob', phone: '03002222222',
      line1: '2 Street', city: 'Lahore', province: 'Punjab', postalCode: '54000',
    }),
  )).body.data.address;
  const order2 = await bringOrderToDelivered({
    buyer: buyer2,
    vendorUser: vUser,
    vendorId: vendor._id,
    productId: product._id,
    addressId: addr2._id,
  });

  const review2Resp = await a2(
    supertest(app).post('/api/v1/reviews').send({
      productId: product._id,
      orderId: order2._id,
      rating: 3,
      title: 'Decent but pricey',
      comment: 'Tastes fine but I expected more for the price. Not bad, not great.',
    }),
  );
  expect(review2Resp.status === 201, 'buyer2 POST /reviews 201');

  p = await Product.findById(product._id).lean();
  expect(p.ratingsCount === 2, `ratingsCount=2 (got ${p.ratingsCount})`);
  expect(p.ratingsAvg === 4, `ratingsAvg=4.0 (got ${p.ratingsAvg})`);

  // ---------- 4. PATCH buyer1 review to 4★ ----------
  console.log('\n[smoke] 4. buyer1 PATCH 5★ → 4★');
  const review1Id = review1Resp.body.data.review._id;
  const patchResp = await a1(
    supertest(app).patch(`/api/v1/reviews/${review1Id}`).send({ rating: 4 }),
  );
  expect(patchResp.status === 200, 'PATCH 200');
  expect(patchResp.body.data.review.rating === 4, 'rating now 4');

  p = await Product.findById(product._id).lean();
  expect(p.ratingsAvg === 3.5, `ratingsAvg=3.5 (got ${p.ratingsAvg})`);
  expect(p.ratingsCount === 2, `ratingsCount=2 (got ${p.ratingsCount})`);

  // PATCH guard — buyer2 cannot edit buyer1's review.
  const wrongPatch = await a2(
    supertest(app).patch(`/api/v1/reviews/${review1Id}`).send({ rating: 1 }),
  );
  expect(wrongPatch.status === 403, "another buyer can't edit my review (403)");

  // ---------- 5. DELETE buyer2 review ----------
  console.log('\n[smoke] 5. buyer2 deletes their review');
  const review2Id = review2Resp.body.data.review._id;
  const wrongDel = await a1(
    supertest(app).delete(`/api/v1/reviews/${review2Id}`),
  );
  expect(wrongDel.status === 403, "another buyer can't delete my review (403)");

  const delResp = await a2(supertest(app).delete(`/api/v1/reviews/${review2Id}`));
  expect(delResp.status === 200, 'DELETE 200');

  p = await Product.findById(product._id).lean();
  expect(p.ratingsCount === 1, `ratingsCount=1 (got ${p.ratingsCount})`);
  expect(p.ratingsAvg === 4, `ratingsAvg=4.0 (got ${p.ratingsAvg})`);

  // ---------- 6. Public GET /reviews/product/:id ----------
  console.log('\n[smoke] 6. public list + distribution');
  const publicResp = await supertest(app).get(`/api/v1/reviews/product/${product._id}`);
  expect(publicResp.status === 200, 'public GET 200');
  expect(publicResp.body.data.total === 1, 'total=1 after delete');
  expect(publicResp.body.data.ratingsAvg === 4, 'ratingsAvg=4');
  expect(publicResp.body.data.distribution[4] === 1, 'distribution[4]=1');
  expect(publicResp.body.data.distribution[5] === 0, 'distribution[5]=0');

  // ---------- 7. Buyer's own reviews for an order ----------
  console.log('\n[smoke] 7. buyer1 GET /reviews/mine?orderId=…');
  const mineResp = await a1(
    supertest(app).get(`/api/v1/reviews/mine?orderId=${order1._id}`),
  );
  expect(mineResp.status === 200, 'GET /reviews/mine 200');
  expect(mineResp.body.data.items.length === 1, 'finds their review');

  // ---------- 8. Bad-path guards ----------
  console.log('\n[smoke] 8. proof-of-purchase guards');
  // No-auth review → 401.
  const noAuth = await supertest(app).post('/api/v1/reviews').send({
    productId: product._id,
    orderId: order1._id,
    rating: 5,
    title: 'No auth',
    comment: 'Should not be allowed because no auth header.',
  });
  expect(noAuth.status === 401, 'no auth → 401');

  // Buyer2 reviewing buyer1's order → 404 (order scoped to buyer).
  const wrongOrder = await a2(
    supertest(app).post('/api/v1/reviews').send({
      productId: product._id,
      orderId: order1._id,
      rating: 4,
      title: 'Stealing your order',
      comment: 'This should fail because the order belongs to someone else.',
    }),
  );
  expect(wrongOrder.status === 404, "buyer2 can't review buyer1's order (404)");

  console.log('\n[smoke] ✅ all review flows green');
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
