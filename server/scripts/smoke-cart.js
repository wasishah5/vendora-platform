// End-to-end smoke for cart, wishlist and the address book (Step 6). Walks:
//
//   register vendor → admin approves → admin creates 1 category
//   → vendor creates 3 products
//   → buyer registers
//     → adds 2 products to cart, increments one, removes one
//     → adds 1 product to wishlist (idempotent), moves it to cart
//     → adds 2 addresses (second flagged default), edits one, deletes one
//     → confirms the auto-promoted default
//   → cart subtotals reflect the live state
//
// Run: `npm run smoke:cart`. STORAGE_DRIVER=memory so no Cloudinary creds
// are needed. Mongo is in-memory; transactions degrade to non-transactional
// inside the address/wishlist services on standalone Mongo.
//
// NB: when a product becomes inactive (e.g. status=draft), the cart line is
// flagged `unavailable: true` and excluded from the subtotal — the smoke
// asserts that path too.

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
    const r = await supertest(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
    if (r.status !== 200) {
      console.error(r.body);
      throw new Error(`login ${email} failed`);
    }
    return { user: r.body.data.user, accessToken: r.body.data.accessToken };
  }

  // ---------- 1. Vendor registers + applies ----------
  console.log('\n[smoke] 1. vendor register + apply');
  const vendor = await register({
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
  expect(applyResp.status === 201, 'vendor apply 201');
  const vendorAppId = applyResp.body.data.vendor._id;

  // ---------- 2. Admin seed + approve ----------
  console.log('\n[smoke] 2. admin seed + approve vendor');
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
  expect(admin.user.role === 'admin', 'admin login');

  await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendorAppId}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);

  // ---------- 3. Admin creates a category, vendor creates 3 products ----------
  console.log('\n[smoke] 3. category + 3 products');
  const cat = (await supertest(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .field('name', 'Gadgets')).body.data.category;

  async function createProduct({ name, price, stock }) {
    const r = await supertest(app)
      .post('/api/v1/vendor/products')
      .set('Authorization', `Bearer ${vendor.accessToken}`)
      .field('name', name)
      .field('description', `${name} — long enough description to satisfy the validator.`)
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

  const p1 = await createProduct({ name: 'Wireless Mouse', price: 25, stock: 10 });
  const p2 = await createProduct({ name: 'USB-C Cable', price: 8, stock: 50 });
  const p3 = await createProduct({ name: 'Mechanical Keyboard', price: 120, stock: 4 });

  // ---------- 4. Buyer registers ----------
  console.log('\n[smoke] 4. buyer register');
  const buyer = await register({
    name: 'Buyer Bee',
    email: 'bee@example.com',
    role: 'buyer',
  });
  const buyerAuth = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);

  // Initial GET creates an empty cart lazily.
  const empty = await buyerAuth(supertest(app).get('/api/v1/cart'));
  expect(empty.status === 200, 'GET /cart on empty 200');
  expect(empty.body.data.cart.items.length === 0, 'empty cart');
  expect(empty.body.data.cart.subtotal === 0, 'empty cart subtotal 0');

  // ---------- 5. Cart: add, increment, update, remove ----------
  console.log('\n[smoke] 5. cart add/update/remove');
  const add1 = await buyerAuth(
    supertest(app).post('/api/v1/cart/items').send({ productId: p1._id, qty: 2 }),
  );
  expect(add1.status === 200, 'add p1 x2 → 200');
  expect(add1.body.data.cart.items.length === 1, 'cart has 1 line');
  expect(add1.body.data.cart.subtotal === 50, 'subtotal = 25 * 2');
  expect(add1.body.data.cart.items[0].product.vendor.shopName === 'Vee Mart', 'vendor populated on cart line');

  const add2 = await buyerAuth(
    supertest(app).post('/api/v1/cart/items').send({ productId: p2._id, qty: 3 }),
  );
  expect(add2.status === 200, 'add p2 x3 → 200');
  expect(add2.body.data.cart.itemCount === 5, 'itemCount 2+3=5');

  // Re-add p1 — should increment, not duplicate.
  const reAdd = await buyerAuth(
    supertest(app).post('/api/v1/cart/items').send({ productId: p1._id, qty: 1 }),
  );
  expect(reAdd.body.data.cart.items.length === 2, 'still 2 distinct lines');
  const p1Line = reAdd.body.data.cart.items.find((i) => String(i.productId) === String(p1._id));
  expect(p1Line.qty === 3, 'p1 qty incremented to 3');

  // PATCH qty
  const patched = await buyerAuth(
    supertest(app).patch(`/api/v1/cart/items/${p1._id}`).send({ qty: 1 }),
  );
  expect(patched.body.data.cart.items.find((i) => String(i.productId) === String(p1._id)).qty === 1, 'p1 qty=1');

  // PATCH qty=0 removes
  const removed = await buyerAuth(
    supertest(app).patch(`/api/v1/cart/items/${p2._id}`).send({ qty: 0 }),
  );
  expect(removed.body.data.cart.items.length === 1, 'p2 removed via qty=0');

  // Stock cap
  const overcap = await buyerAuth(
    supertest(app).post('/api/v1/cart/items').send({ productId: p3._id, qty: 99 }),
  );
  expect(overcap.status === 400, 'over-stock add rejected');

  // ---------- 6. Wishlist ----------
  console.log('\n[smoke] 6. wishlist add (idempotent) + move-to-cart');
  const wishAdd = await buyerAuth(supertest(app).post(`/api/v1/wishlist/${p3._id}`));
  expect(wishAdd.status === 200, 'wishlist add 200');
  expect(wishAdd.body.data.wishlist.count === 1, 'wishlist has 1');

  const wishAdd2 = await buyerAuth(supertest(app).post(`/api/v1/wishlist/${p3._id}`));
  expect(wishAdd2.status === 200, 'wishlist re-add idempotent (not 409)');
  expect(wishAdd2.body.data.wishlist.count === 1, 'still 1 in wishlist');

  const moved = await buyerAuth(
    supertest(app).post(`/api/v1/wishlist/${p3._id}/move-to-cart`),
  );
  expect(moved.status === 200, 'move-to-cart 200');
  expect(moved.body.data.wishlist.count === 0, 'wishlist empty after move');
  expect(moved.body.data.cart.items.some((i) => String(i.productId) === String(p3._id)), 'p3 now in cart');

  // ---------- 7. Unavailable product handling ----------
  console.log('\n[smoke] 7. unavailable product is flagged but kept in cart');
  // Flip p1 to draft via vendor PATCH
  await supertest(app)
    .patch(`/api/v1/vendor/products/${p1._id}`)
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('status', 'draft');

  const afterDraft = await buyerAuth(supertest(app).get('/api/v1/cart'));
  const p1AfterDraft = afterDraft.body.data.cart.items.find(
    (i) => String(i.productId) === String(p1._id),
  );
  expect(p1AfterDraft.unavailable === true, 'p1 line flagged unavailable');
  // Subtotal excludes unavailable lines
  const subtotalExpected = 120 * 1; // p3
  expect(
    afterDraft.body.data.cart.subtotal === subtotalExpected,
    `subtotal excludes unavailable (${afterDraft.body.data.cart.subtotal})`,
  );

  // ---------- 8. Addresses ----------
  console.log('\n[smoke] 8. addresses CRUD + default handling');
  // 1st address — auto-default since it's the user's first.
  const a1 = await buyerAuth(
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
  expect(a1.status === 201, 'address 1 created');
  expect(a1.body.data.address.isDefault === true, 'first address auto-default');
  expect(a1.body.data.address.country === 'Pakistan', 'country defaults to Pakistan');

  // 2nd address — flagged isDefault=true, should unset the first.
  const a2 = await buyerAuth(
    supertest(app).post('/api/v1/users/me/addresses').send({
      label: 'Office',
      fullName: 'Buyer Bee',
      phone: '03007654321',
      line1: '456 Office Blvd',
      city: 'Lahore',
      province: 'Punjab',
      postalCode: '54000',
      isDefault: true,
    }),
  );
  expect(a2.status === 201, 'address 2 created');
  const list1 = (await buyerAuth(supertest(app).get('/api/v1/users/me/addresses'))).body.data.addresses;
  expect(list1.length === 2, '2 addresses');
  expect(list1.filter((a) => a.isDefault).length === 1, 'exactly one default');
  expect(list1.find((a) => String(a._id) === String(a2.body.data.address._id)).isDefault, 'a2 is default');

  // PATCH a1
  const a1Patched = await buyerAuth(
    supertest(app).patch(`/api/v1/users/me/addresses/${a1.body.data.address._id}`).send({
      label: 'Home (renovated)',
    }),
  );
  expect(a1Patched.body.data.address.label === 'Home (renovated)', 'a1 label updated');

  // Set-default convenience endpoint
  const sd = await buyerAuth(
    supertest(app).patch(`/api/v1/users/me/addresses/${a1.body.data.address._id}/set-default`),
  );
  expect(sd.status === 200, 'set-default 200');
  const list2 = (await buyerAuth(supertest(app).get('/api/v1/users/me/addresses'))).body.data.addresses;
  expect(list2.find((a) => String(a._id) === String(a1.body.data.address._id)).isDefault, 'a1 is now default');
  expect(!list2.find((a) => String(a._id) === String(a2.body.data.address._id)).isDefault, 'a2 no longer default');

  // Delete a1 (the current default) — auto-promote a2
  const del = await buyerAuth(
    supertest(app).delete(`/api/v1/users/me/addresses/${a1.body.data.address._id}`),
  );
  expect(del.status === 200, 'delete a1 200');
  const list3 = (await buyerAuth(supertest(app).get('/api/v1/users/me/addresses'))).body.data.addresses;
  expect(list3.length === 1, '1 address remains');
  expect(list3[0].isDefault === true, 'remaining address auto-promoted to default');

  // ---------- 9. Auth: non-buyer rejected from cart ----------
  console.log('\n[smoke] 9. role guards');
  const vendorPeek = await supertest(app)
    .get('/api/v1/cart')
    .set('Authorization', `Bearer ${vendor.accessToken}`);
  expect(vendorPeek.status === 403, 'vendor → /cart returns 403');

  const noAuth = await supertest(app).get('/api/v1/cart');
  expect(noAuth.status === 401, 'no auth → /cart returns 401');

  // ---------- 10. Clear cart ----------
  console.log('\n[smoke] 10. clear cart');
  const cleared = await buyerAuth(supertest(app).delete('/api/v1/cart'));
  expect(cleared.status === 200, 'clear cart 200');
  expect(cleared.body.data.cart.items.length === 0, 'cart is empty after clear');

  console.log('\n[smoke] ✅ all cart/wishlist/address flows green');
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
