// End-to-end smoke for Step 12 (admin dashboard + reports). Walks:
//
//   admin (seeded) + 2 vendors + 2 buyers
//   → admin approves both vendors
//   → vendor1 creates 2 products, vendor2 creates 1
//   → buyer1 places 2 orders (one per vendor) and pays both
//   → buyer2 places 1 order on vendor1 and pays
//   → vendor1 walks one order paid → processing → shipped → delivered
//   → buyer2 cancels their paid vendor1 order
//
// Then asserts:
//   - GET /admin/stats              → user/vendor/product/order counts + revenue
//   - GET /admin/users?role=vendor  → 2 vendors
//   - PATCH /admin/users/:buyerId/suspend → status=suspended
//   - login as suspended buyer      → 403
//   - PATCH unsuspend               → status=active, login works again
//   - admins cannot suspend self    → 403
//   - admins cannot suspend admins  → 403
//   - GET /admin/orders             → all orders visible
//   - GET /admin/orders?status=cancelled → only the cancelled one
//   - GET /admin/orders/:id         → populated detail
//   - GET /admin/reports/sales      → daily breakdown with revenue+orderCount
//   - GET /admin/reports/top-products?metric=revenue → ordered by revenue
//   - GET /admin/reports/top-vendors → vendor1 ranks above vendor2
//
// Stripe is bypassed via STRIPE_STUB=1.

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
    if (r.status !== 201) throw new Error(`register ${email} failed: ${JSON.stringify(r.body)}`);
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

  // ---------- Setup ----------
  console.log('\n[smoke] 1. setup vendors + buyers + admin');
  const v1User = await register({ name: 'Vendor One', email: 'v1@example.com', role: 'vendor' });
  const v2User = await register({ name: 'Vendor Two', email: 'v2@example.com', role: 'vendor' });
  const v1 = await applyVendor(v1User.accessToken, { shopName: 'Shop One', nicNumber: '11111-1111111-1' });
  const v2 = await applyVendor(v2User.accessToken, { shopName: 'Shop Two', nicNumber: '22222-2222222-2' });

  await mongoose.disconnect();
  const { spawnSync } = await import('node:child_process');
  const seed = spawnSync(process.execPath, [path.join(here, 'seed-admin.js')], {
    encoding: 'utf8',
    env: { ...process.env },
  });
  if (seed.status !== 0) throw new Error('seed failed');
  await mongoose.connect(process.env.MONGODB_URI);
  const adminLogin = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  const admin = adminLogin.body.data;

  await supertest(app)
    .patch(`/api/v1/admin/vendors/${v1._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  await supertest(app)
    .patch(`/api/v1/admin/vendors/${v2._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);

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
    if (r.status !== 201) throw new Error(`create product ${name} failed`);
    return r.body.data.product;
  }

  const v1p1 = await createProduct(v1User.accessToken, { name: 'Mouse', price: 1500, stock: 20 });
  const v1p2 = await createProduct(v1User.accessToken, { name: 'Pad', price: 500, stock: 30 });
  const v2p1 = await createProduct(v2User.accessToken, { name: 'Keyboard', price: 4000, stock: 10 });

  // Buyer1 + Buyer2
  const buyer1 = await register({ name: 'Alice Buyer', email: 'alice@example.com', role: 'buyer' });
  const buyer2 = await register({ name: 'Bob Buyer', email: 'bob@example.com', role: 'buyer' });

  async function setupCart(buyer, lines) {
    const auth = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);
    for (const [pid, qty] of lines) {
      await auth(supertest(app).post('/api/v1/cart/items').send({ productId: pid, qty }));
    }
    const addr = (await auth(
      supertest(app).post('/api/v1/users/me/addresses').send({
        label: 'Home', fullName: buyer.user.name, phone: '03001234567',
        line1: '1 Main', city: 'Karachi', province: 'Sindh', postalCode: '74000',
      }),
    )).body.data.address;
    return addr._id;
  }

  // Buyer1: items from both vendors → 2 orders.
  console.log('\n[smoke] 2. buyer1 checkout (2 vendors, 2 orders)');
  const addr1 = await setupCart(buyer1, [[v1p1._id, 2], [v2p1._id, 1]]);
  const a1 = (h) => h.set('Authorization', `Bearer ${buyer1.accessToken}`);
  const pi1 = (await a1(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId: addr1 }),
  )).body.data.paymentIntentId;
  const { handlePaymentSucceeded } = await import('../src/services/checkout.service.js');
  await handlePaymentSucceeded(pi1);

  // Buyer2: vendor1 only → 1 order.
  console.log('[smoke] 3. buyer2 checkout (vendor1 only)');
  const addr2 = await setupCart(buyer2, [[v1p2._id, 3]]);
  const a2 = (h) => h.set('Authorization', `Bearer ${buyer2.accessToken}`);
  const pi2 = (await a2(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId: addr2 }),
  )).body.data.paymentIntentId;
  await handlePaymentSucceeded(pi2);

  // Walk vendor1+buyer1 order → delivered.
  const { Order } = await import('../src/models/Order.js');
  const buyer1V1Order = await Order.findOne({ paymentIntentId: pi1, vendorId: v1._id });
  const v1Auth = (h) => h.set('Authorization', `Bearer ${v1User.accessToken}`);
  await v1Auth(supertest(app).patch(`/api/v1/vendor/orders/${buyer1V1Order._id}/status`).send({ status: 'processing' }));
  await v1Auth(supertest(app).patch(`/api/v1/vendor/orders/${buyer1V1Order._id}/status`).send({ status: 'shipped', trackingNumber: 'TRK1' }));
  await v1Auth(supertest(app).patch(`/api/v1/vendor/orders/${buyer1V1Order._id}/status`).send({ status: 'delivered' }));

  // Buyer2 cancels their (still paid) vendor1 order.
  const buyer2V1Order = await Order.findOne({ paymentIntentId: pi2, vendorId: v1._id });
  await a2(
    supertest(app)
      .post(`/api/v1/orders/${buyer2V1Order._id}/cancel`)
      .send({ reason: 'changed my mind, sorry' }),
  );

  const aAuth = (h) => h.set('Authorization', `Bearer ${admin.accessToken}`);

  // ---------- 4. /admin/stats ----------
  console.log('\n[smoke] 4. GET /admin/stats');
  const statsResp = await aAuth(supertest(app).get('/api/v1/admin/stats'));
  expect(statsResp.status === 200, 'stats 200');
  const s = statsResp.body.data;
  expect(s.counts.users.total >= 5, `users.total >= 5 (got ${s.counts.users.total})`);
  expect(s.counts.users.buyers === 2, `buyers=2 (got ${s.counts.users.buyers})`);
  expect(s.counts.vendors.approved === 2, `vendors.approved=2 (got ${s.counts.vendors.approved})`);
  expect(s.products.total === 3, `products.total=3 (got ${s.products.total})`);
  expect(s.products.active === 3, `products.active=3 (got ${s.products.active})`);
  expect(s.orders.total === 3, `orders.total=3 (got ${s.orders.total})`);
  expect(s.orders.delivered === 1, `orders.delivered=1 (got ${s.orders.delivered})`);
  expect(s.orders.cancelled === 1, `orders.cancelled=1 (got ${s.orders.cancelled})`);
  expect(s.orders.paid === 1, `orders.paid=1 (got ${s.orders.paid})`);
  expect(Array.isArray(s.revenue.revenueByDay), 'revenueByDay array');
  expect(s.revenue.revenueByDay.length >= 30, `revenueByDay covers >= 30 days (got ${s.revenue.revenueByDay.length})`);
  // delivered v1+buyer1: 1500*2=3000 + 200 shipping = 3200
  // paid v2+buyer1: 4000+200 = 4200
  // (cancelled doesn't count toward revenue)
  expect(s.revenue.allTime === 7400, `allTime revenue=7400 (got ${s.revenue.allTime})`);

  // ---------- 5. /admin/users ----------
  console.log('\n[smoke] 5. /admin/users');
  const allUsers = await aAuth(supertest(app).get('/api/v1/admin/users'));
  expect(allUsers.status === 200, 'users 200');
  expect(allUsers.body.data.total >= 5, `total users >= 5`);

  const onlyVendors = await aAuth(supertest(app).get('/api/v1/admin/users?role=vendor'));
  expect(onlyVendors.body.data.total === 2, `vendors=2 (got ${onlyVendors.body.data.total})`);

  const search = await aAuth(supertest(app).get('/api/v1/admin/users?q=alice'));
  expect(search.body.data.total === 1, `search alice → 1 (got ${search.body.data.total})`);

  // suspend buyer2
  console.log('[smoke] 6. suspend / unsuspend');
  const suspend = await aAuth(supertest(app).patch(`/api/v1/admin/users/${buyer2.user._id}/suspend`));
  expect(suspend.status === 200, 'suspend 200');
  expect(suspend.body.data.user.status === 'suspended', 'status=suspended');

  // suspended buyer can't log in
  const loginAttempt = await login('bob@example.com', 'Password123');
  expect(loginAttempt.status === 403, `suspended login → 403 (got ${loginAttempt.status})`);

  // unsuspend
  const unsuspend = await aAuth(supertest(app).patch(`/api/v1/admin/users/${buyer2.user._id}/unsuspend`));
  expect(unsuspend.body.data.user.status === 'active', 'status=active after unsuspend');
  const loginAfter = await login('bob@example.com', 'Password123');
  expect(loginAfter.status === 200, 'login works after unsuspend');

  // self-suspend → 403
  const selfSuspend = await aAuth(supertest(app).patch(`/api/v1/admin/users/${admin.user._id}/suspend`));
  expect(selfSuspend.status === 403, 'self-suspend → 403');

  // can't suspend another admin: register a 2nd admin via direct DB write
  // since /register rejects role=admin. Easiest: use User model directly.
  const { User } = await import('../src/models/User.js');
  const otherAdmin = new User({ name: 'Other Admin', email: 'admin2@vendora.local', role: 'admin' });
  otherAdmin.password = 'Password123';
  await otherAdmin.save();
  const adminSuspend = await aAuth(supertest(app).patch(`/api/v1/admin/users/${otherAdmin._id}/suspend`));
  expect(adminSuspend.status === 403, 'admin cannot suspend admin → 403');

  // ---------- 7. /admin/orders ----------
  console.log('\n[smoke] 7. /admin/orders');
  const ordersAll = await aAuth(supertest(app).get('/api/v1/admin/orders'));
  expect(ordersAll.status === 200, 'orders 200');
  expect(ordersAll.body.data.total === 3, `all orders=3 (got ${ordersAll.body.data.total})`);
  expect(
    ordersAll.body.data.items[0].buyer && ordersAll.body.data.items[0].vendor,
    'orders include populated buyer + vendor',
  );

  const ordersCancelled = await aAuth(supertest(app).get('/api/v1/admin/orders?status=cancelled'));
  expect(ordersCancelled.body.data.total === 1, 'cancelled-only filter → 1');

  const ordersByVendor = await aAuth(supertest(app).get(`/api/v1/admin/orders?vendor=${v1.slug}`));
  expect(ordersByVendor.body.data.total === 2, `vendor=v1 → 2 orders (got ${ordersByVendor.body.data.total})`);

  const ordersByBuyer = await aAuth(supertest(app).get('/api/v1/admin/orders?buyer=alice'));
  expect(ordersByBuyer.body.data.total === 2, `buyer=alice → 2 orders`);

  const orderDetailResp = await aAuth(supertest(app).get(`/api/v1/admin/orders/${buyer1V1Order._id}`));
  expect(orderDetailResp.status === 200 && orderDetailResp.body.data.order.statusHistory.length >= 4, 'order detail with history');

  // ---------- 8. Reports ----------
  console.log('\n[smoke] 8. /admin/reports');
  const sales = await aAuth(supertest(app).get('/api/v1/admin/reports/sales?groupBy=day'));
  expect(sales.status === 200, 'sales 200');
  expect(Array.isArray(sales.body.data.items) && sales.body.data.items.length >= 30, 'sales has >=30 day rows');
  const totalRev = sales.body.data.items.reduce((s, r) => s + r.revenue, 0);
  expect(totalRev === 7400, `sales total revenue across 30d = 7400 (got ${totalRev})`);

  const topProds = await aAuth(supertest(app).get('/api/v1/admin/reports/top-products?metric=revenue&limit=5'));
  expect(topProds.body.data.items.length >= 1, 'top products returns rows');
  // Highest revenue = Keyboard (4000*1=4000) since Mouse delivered = 1500*2=3000, Pad cancelled = excluded.
  expect(
    topProds.body.data.items[0].productName === 'Keyboard',
    `top product is Keyboard (got ${topProds.body.data.items[0].productName})`,
  );

  const topVendors = await aAuth(supertest(app).get('/api/v1/admin/reports/top-vendors?metric=revenue'));
  expect(topVendors.body.data.items.length === 2, '2 vendors with revenue');
  // vendor1 delivered → 3200; vendor2 paid → 4200. So vendor2 ranks #1 by revenue.
  expect(
    topVendors.body.data.items[0].vendorName === 'Shop Two',
    `top vendor by revenue = Shop Two (got ${topVendors.body.data.items[0].vendorName})`,
  );

  console.log('\n[smoke] ✅ all admin flows green');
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
