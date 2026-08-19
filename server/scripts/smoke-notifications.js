// End-to-end smoke for Step 10 (notifications read API).
// Walks: register buyer + vendor → vendor approved → product created
//      → buyer checkout (Stripe stub) → handlePaymentSucceeded fires
//        the existing write paths → 'order_paid' for buyer + 'new_order'
//        for vendor land in DB
//      → buyer GET /notifications → 1 unread
//      → buyer GET /unread-count → >= 1
//      → buyer PATCH /:id/read → isRead flips
//      → unread-count decrements
//      → vendor PATCH /read-all → all theirs flip
//      → buyer DELETE /:id → row gone, count decrements
//      → role-scoping: stranger PATCH 404 (not 403)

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

  // ---------- 1. Setup ----------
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

  // ---------- 2. Trigger writes via the existing checkout pipeline ----------
  console.log('\n[smoke] 2. checkout fires write paths');
  const piResp = await a(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId: addr._id }),
  );
  const piId = piResp.body.data.paymentIntentId;
  const { handlePaymentSucceeded } = await import('../src/services/checkout.service.js');
  await handlePaymentSucceeded(piId);

  // ---------- 3. GET /notifications (buyer) ----------
  console.log('\n[smoke] 3. buyer reads notifications');
  const buyerList = await a(supertest(app).get('/api/v1/notifications'));
  expect(buyerList.status === 200, 'GET /notifications 200');
  expect(buyerList.body.data.total >= 1, `buyer total >= 1 (got ${buyerList.body.data.total})`);
  const orderPaid = buyerList.body.data.items.find((n) => n.type === 'order_paid');
  expect(Boolean(orderPaid), "buyer has 'order_paid' notification");
  expect(orderPaid.isRead === false, 'order_paid starts unread');
  expect(typeof orderPaid.link === 'string' && orderPaid.link.length > 0, 'notification has a link');

  // unread-count
  const unread1 = await a(supertest(app).get('/api/v1/notifications/unread-count'));
  expect(unread1.status === 200 && unread1.body.data.count >= 1, `unread-count >= 1 (got ${unread1.body.data.count})`);
  const unreadStart = unread1.body.data.count;

  // ---------- 4. PATCH /:id/read ----------
  console.log('\n[smoke] 4. mark single notification read');
  const markResp = await a(
    supertest(app).patch(`/api/v1/notifications/${orderPaid._id}/read`),
  );
  expect(markResp.status === 200, 'mark-read 200');
  expect(markResp.body.data.notification.isRead === true, 'notification.isRead=true');

  const unread2 = await a(supertest(app).get('/api/v1/notifications/unread-count'));
  expect(
    unread2.body.data.count === unreadStart - 1,
    `unread-count decremented (${unreadStart} → ${unread2.body.data.count})`,
  );

  // ---------- 5. Vendor side + read-all ----------
  console.log('\n[smoke] 5. vendor mark-all-read');
  const va = (h) => h.set('Authorization', `Bearer ${vUser.accessToken}`);
  const vList = await va(supertest(app).get('/api/v1/notifications'));
  expect(vList.body.data.total >= 1, 'vendor has at least one notification');
  const vNewOrder = vList.body.data.items.find((n) => n.type === 'new_order');
  expect(Boolean(vNewOrder), "vendor has 'new_order' notification");
  expect(vNewOrder.isRead === false, "vendor's new_order starts unread");

  const readAll = await va(supertest(app).patch('/api/v1/notifications/read-all'));
  expect(readAll.status === 200, 'read-all 200');
  expect(readAll.body.data.modified >= 1, 'read-all modified >=1');

  const vUnread = await va(supertest(app).get('/api/v1/notifications/unread-count'));
  expect(vUnread.body.data.count === 0, 'vendor unread = 0 after read-all');

  // ---------- 6. DELETE /:id ----------
  console.log('\n[smoke] 6. delete one notification');
  const delResp = await a(supertest(app).delete(`/api/v1/notifications/${orderPaid._id}`));
  expect(delResp.status === 200, 'delete 200');
  const buyerAfterDel = await a(supertest(app).get('/api/v1/notifications'));
  const stillThere = buyerAfterDel.body.data.items.find((n) => String(n._id) === String(orderPaid._id));
  expect(!stillThere, 'deleted notification no longer in list');

  // ---------- 7. Cross-user guards ----------
  console.log('\n[smoke] 7. cross-user guards');
  const stranger = await register({ name: 'Stranger', email: 's@example.com', role: 'buyer' });
  // Stranger has no notifications, so any of vendor's id should 404 for them.
  const peek = await supertest(app)
    .patch(`/api/v1/notifications/${vNewOrder._id}/read`)
    .set('Authorization', `Bearer ${stranger.accessToken}`);
  expect(peek.status === 404, "stranger can't flip another user's notification → 404");

  const noAuth = await supertest(app).get('/api/v1/notifications');
  expect(noAuth.status === 401, 'no auth → 401');

  // ---------- 8. Filter chips ----------
  console.log('\n[smoke] 8. filter chips');
  const onlyUnread = await va(supertest(app).get('/api/v1/notifications?filter=unread'));
  expect(onlyUnread.body.data.total === 0, 'vendor has no unread after read-all');
  const onlyRead = await va(supertest(app).get('/api/v1/notifications?filter=read'));
  expect(onlyRead.body.data.total >= 1, 'vendor has read items');

  console.log('\n[smoke] ✅ all notification flows green');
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
