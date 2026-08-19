// End-to-end smoke for catalog (Step 4). Walks:
//
//   register vendor → apply → admin approves
//   → admin creates 3 categories
//   → vendor creates 5 products with mock images across categories
//   → public GET /products with filters (q, category, vendor, price, rating, sort)
//   → vendor PATCH a product (rename + remove 1 image + add 2 new)
//   → vendor sets stock=0 → status auto-flips to out_of_stock
//   → vendor sets stock=5 → status auto-flips back to active
//   → vendor deletes a product → public GET no longer returns it
//
// Run: `npm run smoke:products`. Uses STORAGE_DRIVER=memory so no Cloudinary
// creds are needed. No env file required.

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

  async function makeUser({ name, email, role }) {
    const reg = await supertest(app).post('/api/v1/auth/register').send({
      name,
      email,
      password: 'Password123',
      role,
    });
    if (reg.status !== 201) {
      console.error(reg.body);
      throw new Error(`register ${email} failed`);
    }
    return { user: reg.body.data.user, accessToken: reg.body.data.accessToken };
  }

  async function loginUser(email, password) {
    const r = await supertest(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    if (r.status !== 200) throw new Error(`login ${email} failed`);
    return { user: r.body.data.user, accessToken: r.body.data.accessToken };
  }

  // ---------- 1. Vendor registers & applies ----------
  console.log('\n[smoke] 1. vendor registers + applies');
  const vendor = await makeUser({
    name: 'Vendor Vee',
    email: 'vee@example.com',
    role: 'vendor',
  });
  const applyResp = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('shopName', 'Vee Mart')
    .field('description', 'A fine little shop selling assorted goods to humans.')
    .field('nicNumber', '12345-6789012-3')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
    .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
  expect(applyResp.status === 201, 'apply 201');
  const vendorId = applyResp.body.data.vendor._id;
  const vendorSlug = applyResp.body.data.vendor.slug;

  // ---------- 2. Seed admin & log in ----------
  console.log('\n[smoke] 2. seed + login admin');
  await mongoose.disconnect();
  const { spawnSync } = await import('node:child_process');
  const seedScript = path.join(here, 'seed-admin.js');
  const seed = spawnSync(process.execPath, [seedScript], {
    encoding: 'utf8',
    env: { ...process.env },
  });
  if (seed.status !== 0) {
    console.error(seed.stdout, seed.stderr);
    throw new Error('seed failed');
  }
  await mongoose.connect(process.env.MONGODB_URI);
  const admin = await loginUser(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  expect(admin.user.role === 'admin', 'admin role');

  // ---------- 3. Admin approves vendor ----------
  console.log('\n[smoke] 3. admin approves vendor');
  const appr = await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendorId}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(appr.body.data.vendor.status === 'approved', 'vendor approved');

  // ---------- 4. Admin creates 3 categories ----------
  console.log('\n[smoke] 4. admin creates 3 categories');
  async function createCategory(name) {
    const r = await supertest(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .field('name', name);
    if (r.status !== 201) {
      console.error(r.body);
      throw new Error(`create category ${name} failed`);
    }
    return r.body.data.category;
  }
  const electronics = await createCategory('Electronics');
  const clothing = await createCategory('Clothing');
  const beauty = await createCategory('Beauty');
  expect(electronics.slug === 'electronics', 'electronics slug auto-gen');
  expect(clothing.slug === 'clothing', 'clothing slug auto-gen');
  expect(beauty.slug === 'beauty', 'beauty slug auto-gen');

  // Public category listing returns a tree
  const catList = await supertest(app).get('/api/v1/categories');
  expect(catList.status === 200, 'public GET /categories 200');
  expect(catList.body.data.categories.length === 3, '3 top-level categories');
  expect(
    catList.body.data.categories.every((c) => Array.isArray(c.children)),
    'each category has children[] array',
  );

  // Try to nest > 2 levels — must reject
  const sub = await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Phones')
    .field('parent', electronics._id);
  expect(sub.status === 201, 'create child Phones (level 2 ok)');
  const grand = await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Smartphones')
    .field('parent', sub.body.data.category._id);
  expect(grand.status === 400, 'create grandchild rejected (3rd level)');

  // ---------- 5. Vendor creates 5 products ----------
  console.log('\n[smoke] 5. vendor creates 5 products');
  async function createProduct({ name, price, stock, category, status = 'active', compareAtPrice, images = 2 }) {
    const r = supertest(app)
      .post('/api/v1/vendor/products')
      .set('Authorization', `Bearer ${vendor.accessToken}`)
      .field('name', name)
      .field('description', `${name} — a high-quality item that meets the description min length requirement.`)
      .field('price', String(price))
      .field('stock', String(stock))
      .field('categoryId', category)
      .field('status', status);
    if (compareAtPrice !== undefined) r.field('compareAtPrice', String(compareAtPrice));
    for (let i = 0; i < images; i++) {
      r.attach('images', fakePng(), { filename: `img${i}.png`, contentType: 'image/png' });
    }
    const resp = await r;
    if (resp.status !== 201) {
      console.error(resp.body);
      throw new Error(`create product ${name} failed`);
    }
    return resp.body.data.product;
  }

  const p1 = await createProduct({ name: 'Wireless Headphones', price: 99.99, stock: 10, category: electronics._id, compareAtPrice: 129.99 });
  const p2 = await createProduct({ name: 'USB-C Cable', price: 9.99, stock: 50, category: electronics._id });
  const p3 = await createProduct({ name: 'Cotton T-Shirt', price: 19.99, stock: 25, category: clothing._id });
  const p4 = await createProduct({ name: 'Leather Jacket', price: 199.99, stock: 5, category: clothing._id });
  const p5 = await createProduct({ name: 'Lipstick', price: 14.99, stock: 30, category: beauty._id });

  expect(p1.slug === 'wireless-headphones', 'p1 slug');
  expect(p1.images.length === 2, 'p1 has 2 images');
  expect(p1.status === 'active', 'p1 active');
  expect(p1.compareAtPrice === 129.99, 'compareAtPrice saved');

  // Reject compareAtPrice <= price
  const badCompare = await supertest(app)
    .post('/api/v1/vendor/products')
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('name', 'Bad Compare')
    .field('description', 'Product with a wrong compareAtPrice that should fail validation.')
    .field('price', '50')
    .field('compareAtPrice', '30')
    .field('stock', '1')
    .field('categoryId', electronics._id)
    .attach('images', fakePng(), { filename: 'i.png', contentType: 'image/png' });
  expect(badCompare.status === 400, 'compareAtPrice <= price → 400');

  // Reject 0 images
  const noImages = await supertest(app)
    .post('/api/v1/vendor/products')
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('name', 'No Images')
    .field('description', 'This is a perfectly long description for a product without any images attached.')
    .field('price', '5')
    .field('stock', '1')
    .field('categoryId', electronics._id);
  expect(noImages.status === 400, '0 images → 400');

  // ---------- 6. Public catalog: filters/search/sort ----------
  console.log('\n[smoke] 6. public catalog filters');
  const all = await supertest(app).get('/api/v1/products');
  expect(all.status === 200, 'GET /products 200');
  expect(all.body.data.total === 5, '5 active products visible');
  expect(all.body.data.items[0].vendorId.shopName === 'Vee Mart', 'vendor populated');
  expect(all.body.data.items[0].categoryId.name, 'category populated');

  const elecOnly = await supertest(app).get('/api/v1/products?category=electronics');
  expect(elecOnly.body.data.total === 2, '2 electronics');

  const byVendor = await supertest(app).get(`/api/v1/products?vendor=${vendorSlug}`);
  expect(byVendor.body.data.total === 5, 'vendor=vendorSlug returns all 5');

  const search = await supertest(app).get('/api/v1/products?q=cable');
  expect(search.body.data.total === 1, 'text search "cable" → 1');
  expect(/cable/i.test(search.body.data.items[0].name), 'cable result name');

  const cheap = await supertest(app).get('/api/v1/products?maxPrice=20');
  expect(cheap.body.data.total === 3, 'maxPrice=20 → 3 (cable, t-shirt, lipstick)');

  const expensive = await supertest(app).get('/api/v1/products?minPrice=100');
  expect(expensive.body.data.total === 1, 'minPrice=100 → 1 (jacket)');

  const cheapSort = await supertest(app).get('/api/v1/products?sort=price_asc');
  expect(cheapSort.body.data.items[0].price <= cheapSort.body.data.items[1].price, 'price_asc sort');

  const expSort = await supertest(app).get('/api/v1/products?sort=price_desc');
  expect(expSort.body.data.items[0].price >= expSort.body.data.items[1].price, 'price_desc sort');

  const relevance = await supertest(app).get('/api/v1/products?sort=relevance');
  expect(relevance.status === 400, 'relevance without q → 400');

  // Single product by slug
  const oneSlug = await supertest(app).get(`/api/v1/products/${p1.slug}`);
  expect(oneSlug.status === 200, 'GET /products/:slug 200');
  expect(oneSlug.body.data.product.vendorId.shopName === 'Vee Mart', 'single product vendor populated');

  // Vendor public storefront
  const storefront = await supertest(app).get(`/api/v1/products/vendor/${vendorSlug}/products`);
  expect(storefront.body.data.items.length === 5, 'storefront has 5 products');
  expect(storefront.body.data.vendor.shopName === 'Vee Mart', 'storefront vendor info');

  // ---------- 7. Vendor PATCH (rename + image swap) ----------
  console.log('\n[smoke] 7. vendor patch — rename + image swap');
  const patchResp = await supertest(app)
    .patch(`/api/v1/vendor/products/${p1._id}`)
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('name', 'Wireless Headphones Pro')
    .field('imagesToRemove', p1.images[0].publicId)
    .attach('images', fakePng(), { filename: 'new1.png', contentType: 'image/png' })
    .attach('images', fakePng(), { filename: 'new2.png', contentType: 'image/png' });
  expect(patchResp.status === 200, 'patch 200');
  expect(patchResp.body.data.product.name === 'Wireless Headphones Pro', 'name updated');
  expect(patchResp.body.data.product.slug === 'wireless-headphones-pro', 'slug regen');
  expect(patchResp.body.data.product.images.length === 3, '1 removed + 2 added → 3 images');

  // ---------- 8. Stock auto-flip to out_of_stock and back ----------
  console.log('\n[smoke] 8. stock auto-flip');
  const zero = await supertest(app)
    .patch(`/api/v1/vendor/products/${p2._id}`)
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('stock', '0');
  expect(zero.body.data.product.stock === 0, 'stock=0');
  expect(zero.body.data.product.status === 'out_of_stock', 'auto status=out_of_stock');

  // public listing should now exclude p2
  const afterZero = await supertest(app).get('/api/v1/products');
  expect(afterZero.body.data.total === 4, 'public total drops to 4');

  const restock = await supertest(app)
    .patch(`/api/v1/vendor/products/${p2._id}`)
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('stock', '7');
  expect(restock.body.data.product.stock === 7, 'stock=7');
  expect(restock.body.data.product.status === 'active', 'auto status=active back');

  // ---------- 9. 404 on cross-vendor access ----------
  console.log('\n[smoke] 9. cross-vendor isolation (404 not 403)');
  const otherVendor = await makeUser({
    name: 'Other Vendor',
    email: 'other@example.com',
    role: 'vendor',
  });
  await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${otherVendor.accessToken}`)
    .field('shopName', 'Other Mart')
    .field('description', 'Another fine shop selling assorted other goods to humans.')
    .field('nicNumber', '99999-1111111-1')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
    .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
  const ovId = (await supertest(app)
    .get('/api/v1/admin/vendors?status=pending')
    .set('Authorization', `Bearer ${admin.accessToken}`)).body.data.items[0]._id;
  await supertest(app)
    .patch(`/api/v1/admin/vendors/${ovId}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  const peek = await supertest(app)
    .get(`/api/v1/vendor/products/${p1._id}`)
    .set('Authorization', `Bearer ${otherVendor.accessToken}`);
  expect(peek.status === 404, 'other vendor → 404 (not 403)');

  // ---------- 10. Vendor deletes a product ----------
  console.log('\n[smoke] 10. vendor deletes a product');
  const del = await supertest(app)
    .delete(`/api/v1/vendor/products/${p5._id}`)
    .set('Authorization', `Bearer ${vendor.accessToken}`);
  expect(del.status === 200, 'delete 200');
  const afterDel = await supertest(app).get('/api/v1/products');
  expect(afterDel.body.data.total === 4, 'public total drops to 4 after delete');
  const goneSingle = await supertest(app).get(`/api/v1/products/${p5.slug}`);
  expect(goneSingle.status === 404, 'GET deleted slug → 404');

  // ---------- 11. Category delete guard ----------
  console.log('\n[smoke] 11. category delete with active products → 400');
  const tryDeleteElec = await supertest(app)
    .delete(`/api/v1/admin/categories/${electronics._id}`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(tryDeleteElec.status === 400, 'delete category with active products → 400');

  // soft-delete an empty one (Beauty had only p5 which we deleted)
  const softDel = await supertest(app)
    .delete(`/api/v1/admin/categories/${beauty._id}`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(softDel.status === 200, 'soft-delete empty category 200');
  expect(softDel.body.data.category.isActive === false, 'category isActive=false');

  console.log('\n[smoke] ✅ all catalog flows green');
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
