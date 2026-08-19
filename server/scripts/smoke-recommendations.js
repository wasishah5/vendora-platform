// End-to-end smoke for Step 13 (rule-based recommendations).
//
//   register buyer + vendor → vendor approved → 5 products across 2 categories
//   buyer orders 2 products from category A → handlePaymentSucceeded
//   → GET /recommendations/for-you returns products from category A,
//     EXCLUDING the two already ordered, sorted by ratingsAvg desc
//   → GET /recommendations/similar/:id returns products in the same
//     category as the subject; same-vendor candidates rank higher than
//     other-vendor ones
//   → GET /recommendations/trending returns the most-ordered products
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
  const v1 = await register({ name: 'V1', email: 'v1@example.com', role: 'vendor' });
  const v2 = await register({ name: 'V2', email: 'v2@example.com', role: 'vendor' });
  const ven1 = await applyVendor(v1.accessToken, { shopName: 'Shop One', nicNumber: '11111-1111111-1' });
  const ven2 = await applyVendor(v2.accessToken, { shopName: 'Shop Two', nicNumber: '22222-2222222-2' });

  await mongoose.disconnect();
  const { spawnSync } = await import('node:child_process');
  const seed = spawnSync(process.execPath, [path.join(here, 'seed-admin.js')], {
    encoding: 'utf8', env: { ...process.env },
  });
  if (seed.status !== 0) throw new Error('seed failed');
  await mongoose.connect(process.env.MONGODB_URI);
  const admin = (await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)).body.data;

  await supertest(app)
    .patch(`/api/v1/admin/vendors/${ven1._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  await supertest(app)
    .patch(`/api/v1/admin/vendors/${ven2._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);

  const catA = (await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Electronics')).body.data.category;
  const catB = (await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Stationery')).body.data.category;

  async function createProduct(token, { name, price, stock, categoryId, ratingsAvg }) {
    const r = await supertest(app)
      .post('/api/v1/vendor/products')
      .set('Authorization', `Bearer ${token}`)
      .field('name', name)
      .field('description', `${name} — long enough description to satisfy validation.`)
      .field('price', String(price))
      .field('stock', String(stock))
      .field('categoryId', categoryId)
      .field('status', 'active')
      .attach('images', fakePng(), { filename: 'a.png', contentType: 'image/png' });
    if (r.status !== 201) throw new Error(`create product ${name} failed`);
    const product = r.body.data.product;

    // Direct write of ratingsAvg (no review write path needed for the
    // sort-order assertion). Mirrors what review.service does after a
    // mutation but skips the proof-of-purchase rigmarole.
    if (ratingsAvg != null) {
      const { Product } = await import('../src/models/Product.js');
      await Product.findByIdAndUpdate(product._id, {
        ratingsAvg,
        ratingsCount: 5,
      });
    }
    return product;
  }

  // catA: 3 products (Mouse vendor1, Pad vendor1, Keyboard vendor2)
  // catB: 2 products (Pen vendor1, Notebook vendor2)
  const aMouse = await createProduct(v1.accessToken, { name: 'Mouse', price: 1500, stock: 20, categoryId: catA._id, ratingsAvg: 4.0 });
  const aPad = await createProduct(v1.accessToken, { name: 'Pad', price: 500, stock: 30, categoryId: catA._id, ratingsAvg: 3.5 });
  const aKey = await createProduct(v2.accessToken, { name: 'Keyboard', price: 4000, stock: 15, categoryId: catA._id, ratingsAvg: 4.8 });
  const bPen = await createProduct(v1.accessToken, { name: 'Pen', price: 200, stock: 50, categoryId: catB._id, ratingsAvg: 3.0 });
  const bNote = await createProduct(v2.accessToken, { name: 'Notebook', price: 800, stock: 40, categoryId: catB._id, ratingsAvg: 4.2 });

  // ---------- 2. Buyer orders 2 catA items, completes payment ----------
  console.log('\n[smoke] 2. buyer orders catA items');
  const buyer = await register({ name: 'Alice Buyer', email: 'alice@example.com', role: 'buyer' });
  const a = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);
  await a(supertest(app).post('/api/v1/cart/items').send({ productId: aMouse._id, qty: 1 }));
  await a(supertest(app).post('/api/v1/cart/items').send({ productId: aPad._id, qty: 1 }));
  const addr = (await a(
    supertest(app).post('/api/v1/users/me/addresses').send({
      label: 'Home', fullName: 'Alice', phone: '03001111111',
      line1: '1 Street', city: 'Karachi', province: 'Sindh', postalCode: '74000',
    }),
  )).body.data.address;
  const piResp = await a(
    supertest(app).post('/api/v1/checkout/create-payment-intent').send({ addressId: addr._id }),
  );
  const { handlePaymentSucceeded } = await import('../src/services/checkout.service.js');
  await handlePaymentSucceeded(piResp.body.data.paymentIntentId);

  // ---------- 3. /for-you ----------
  console.log('\n[smoke] 3. GET /for-you');
  const forYou = await a(supertest(app).get('/api/v1/recommendations/for-you'));
  expect(forYou.status === 200, 'for-you 200');
  const fyItems = forYou.body.data.items;
  expect(fyItems.length >= 1, `for-you returns at least one product (got ${fyItems.length})`);

  // Should NOT include the products the buyer ordered (Mouse, Pad).
  const fyIds = new Set(fyItems.map((p) => String(p._id)));
  expect(!fyIds.has(String(aMouse._id)), 'for-you excludes already-ordered Mouse');
  expect(!fyIds.has(String(aPad._id)), 'for-you excludes already-ordered Pad');

  // Should include Keyboard (also catA, not yet ordered).
  expect(fyIds.has(String(aKey._id)), 'for-you includes Keyboard (catA, unowned)');

  // Sorted by ratingsAvg desc — Keyboard (4.8) before any catB row.
  expect(fyItems[0]._id === String(aKey._id), `top recommendation is Keyboard (got ${fyItems[0].name})`);

  // ---------- 4. /similar/:id ----------
  console.log('\n[smoke] 4. GET /similar/:id');
  const similar = await supertest(app).get(`/api/v1/recommendations/similar/${aMouse._id}`);
  expect(similar.status === 200, 'similar 200');
  const simItems = similar.body.data.items;
  expect(simItems.length >= 1, `similar returns rows (got ${simItems.length})`);

  // Subject excluded.
  expect(
    !simItems.some((p) => String(p._id) === String(aMouse._id)),
    'subject Mouse not in similar list',
  );

  // Only catA candidates (Pad, Keyboard) — bPen + bNote excluded.
  const simIds = new Set(simItems.map((p) => String(p._id)));
  expect(simIds.has(String(aPad._id)), 'Pad in similar (same category)');
  expect(simIds.has(String(aKey._id)), 'Keyboard in similar (same category)');
  expect(!simIds.has(String(bPen._id)), 'Pen NOT in similar (different category)');

  // Same-vendor (Pad, vendor1) ranks ahead of other-vendor (Keyboard,
  // vendor2) despite Keyboard's higher rating: same vendor +2 + base 1 = 3
  // beats other vendor base 1.
  const padRank = simItems.findIndex((p) => String(p._id) === String(aPad._id));
  const keyRank = simItems.findIndex((p) => String(p._id) === String(aKey._id));
  expect(padRank < keyRank, `Pad (same vendor) ranks above Keyboard (other vendor) — pad=${padRank}, key=${keyRank}`);

  // ---------- 5. /trending ----------
  console.log('\n[smoke] 5. GET /trending');
  const trending = await supertest(app).get('/api/v1/recommendations/trending');
  expect(trending.status === 200, 'trending 200');
  const trItems = trending.body.data.items;
  expect(trItems.length >= 1, `trending returns rows (got ${trItems.length})`);
  const trIds = new Set(trItems.map((p) => String(p._id)));
  expect(trIds.has(String(aMouse._id)) && trIds.has(String(aPad._id)), 'trending includes ordered Mouse + Pad');

  // ---------- 6. Cold-start fallback ----------
  console.log('\n[smoke] 6. cold-start buyer falls back to top-rated');
  const stranger = await register({ name: 'Stranger', email: 's@example.com', role: 'buyer' });
  const sa = (h) => h.set('Authorization', `Bearer ${stranger.accessToken}`);
  const coldFy = await sa(supertest(app).get('/api/v1/recommendations/for-you'));
  expect(coldFy.body.data.items.length >= 1, 'cold-start returns fallback rows');
  // Top rated platform-wide should be Keyboard (4.8). Mouse only got
  // its 4.0 from us; Notebook is 4.2.
  expect(coldFy.body.data.items[0].name === 'Keyboard', `cold-start top item Keyboard (got ${coldFy.body.data.items[0].name})`);

  // ---------- 7. Auth guards ----------
  console.log('\n[smoke] 7. /for-you requires auth');
  const noAuth = await supertest(app).get('/api/v1/recommendations/for-you');
  expect(noAuth.status === 401, 'for-you no-auth → 401');

  const v1Hits = await supertest(app)
    .get('/api/v1/recommendations/for-you')
    .set('Authorization', `Bearer ${v1.accessToken}`);
  expect(v1Hits.status === 403, 'vendor → for-you 403');

  console.log('\n[smoke] ✅ all recommendation flows green');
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
