// Smoke for Step 5 storefront endpoints. Spins up in-memory Mongo, registers
// a vendor, gets approved, creates categories + products, then asserts that
// each new public storefront endpoint behaves correctly.
//
// Run: `node server/scripts/smoke-storefront.js`

import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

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

  const { createApp } = await import('../src/app.js');
  const supertest = (await import('supertest')).default;

  await mongoose.connect(process.env.MONGODB_URI);

  const app = createApp();
  const expect = (cond, label) => {
    if (!cond) throw new Error(`assertion failed: ${label}`);
    console.log(`  ✔ ${label}`);
  };

  // Register a buyer, then flip their role to admin in the DB to avoid
  // running the full seed flow.
  const { User } = await import('../src/models/User.js');
  await supertest(app).post('/api/v1/auth/register').send({
    name: 'Admin',
    email: 'admin@vendora.local',
    password: 'AdminPass123',
    role: 'buyer',
  });
  await User.updateOne(
    { email: 'admin@vendora.local' },
    { $set: { role: 'admin' } },
  );
  const adminLogin = await supertest(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@vendora.local', password: 'AdminPass123' });
  const adminToken = adminLogin.body.data.accessToken;

  // Create vendor user + apply + approve
  const vendorReg = await supertest(app).post('/api/v1/auth/register').send({
    name: 'Shop Owner',
    email: 'shop@example.com',
    password: 'Password123',
    role: 'vendor',
  });
  const vendorToken = vendorReg.body.data.accessToken;
  const apply = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${vendorToken}`)
    .field('shopName', 'Cool Shop')
    .field('description', 'We sell cool things, very cool.')
    .field('nicNumber', '900012345V')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
    .attach('nicImage', fakePng(), {
      filename: 'nic.png',
      contentType: 'image/png',
    });
  expect(apply.status === 201, 'vendor apply 201');
  const vendorId = apply.body.data.vendor._id;

  const approve = await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendorId}/approve`)
    .set('Authorization', `Bearer ${adminToken}`);
  expect(approve.status === 200, 'admin approve 200');

  // Create top-level category + child
  const catA = await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('name', 'Electronics');
  const catAId = catA.body.data.category._id;
  const catChild = await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('name', 'Phones')
    .field('parent', catAId);
  expect(catChild.status === 201, 'child category created');

  // Create active products
  for (let i = 0; i < 3; i++) {
    const r = await supertest(app)
      .post('/api/v1/vendor/products')
      .set('Authorization', `Bearer ${vendorToken}`)
      .field('name', `Phone ${i}`)
      .field('description', 'A really nice phone with many features.')
      .field('price', String(100 + i))
      .field('stock', '5')
      .field('categoryId', catChild.body.data.category._id)
      .field('status', 'active')
      .attach('images', fakePng(), {
        filename: 'a.png',
        contentType: 'image/png',
      });
    expect(r.status === 201, `product ${i} created`);
  }

  // Featured products
  const featured = await supertest(app).get('/api/v1/products/featured');
  expect(featured.status === 200, 'GET /products/featured 200');
  expect(featured.body.data.items.length === 3, 'featured contains 3');

  // Top rated (no rated products yet)
  const topRated = await supertest(app).get('/api/v1/products/top-rated');
  expect(topRated.status === 200, 'GET /products/top-rated 200');
  expect(topRated.body.data.items.length === 0, 'top-rated empty (no ratings)');

  // Featured categories
  const featCats = await supertest(app).get('/api/v1/categories/featured');
  expect(featCats.status === 200, 'GET /categories/featured 200');
  expect(
    featCats.body.data.items.some(
      (c) => c.slug === 'electronics' && c.productCount === 3,
    ),
    'electronics has productCount=3 (rolled up from child)',
  );

  // Vendors list
  const vendorsList = await supertest(app).get('/api/v1/vendors');
  expect(vendorsList.status === 200, 'GET /vendors 200');
  expect(vendorsList.body.data.items.length === 1, 'one approved vendor');
  expect(
    vendorsList.body.data.items[0].productCount === 3,
    'vendor productCount=3',
  );

  // Vendor by slug
  const vSlug = vendorsList.body.data.items[0].slug;
  const vendorOne = await supertest(app).get(`/api/v1/vendors/${vSlug}`);
  expect(vendorOne.status === 200, 'GET /vendors/:slug 200');
  expect(vendorOne.body.data.vendor.shopName === 'Cool Shop', 'vendor shopName');

  // Multi-category filter on /products
  const multiCat = await supertest(app).get(
    '/api/v1/products?category=electronics,phones',
  );
  expect(multiCat.status === 200, 'multi-category filter 200');
  expect(multiCat.body.data.items.length === 3, 'multi-cat returns 3');

  console.log('\n[smoke] ✅ storefront endpoints green');
}

main()
  .catch((err) => {
    console.error('[smoke] FAILED:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
    if (mongo) await mongo.stop();
  });
