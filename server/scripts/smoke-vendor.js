// End-to-end smoke for the vendor onboarding flow against an in-memory Mongo,
// with uploads stubbed via STORAGE_DRIVER=memory. Walks:
//
//   buyer can't access /vendor → register vendor → apply (logo + nic)
//   → admin lists pending → admin approves → vendor sees approved
//   → second vendor → admin rejects with reason → vendor sees rejected + reason
//   → vendor reapplies → status flips back to pending
//
// Run: `npm run smoke:vendor`. No env file required.

import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

let mongo;

// Tiny 8-byte PNG-ish payload — enough to satisfy multer's pipe; the mock
// storage doesn't care about contents.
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

  // Helper — register + login + return a {agent, accessToken, user} bundle.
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

  // ----------------- 1. Buyer can't reach /vendor/* -----------------
  console.log('\n[smoke] 1. buyer cannot access /vendor');
  const buyer = await makeUser({
    name: 'Buyer Bea',
    email: 'bea@example.com',
    role: 'buyer',
  });
  const buyerHits = await supertest(app)
    .get('/api/v1/vendor/me')
    .set('Authorization', `Bearer ${buyer.accessToken}`);
  expect(buyerHits.status === 403, 'buyer → /vendor/me → 403');

  // ----------------- 2. Vendor registers + applies -----------------
  console.log('\n[smoke] 2. vendor registers + submits application');
  const vendor = await makeUser({
    name: 'Vendor Vee',
    email: 'vee@example.com',
    role: 'vendor',
  });
  const before = await supertest(app)
    .get('/api/v1/vendor/me')
    .set('Authorization', `Bearer ${vendor.accessToken}`);
  expect(before.status === 200, '/vendor/me → 200 before applying');
  expect(before.body.data.vendor === null, 'vendor is null before applying');

  const applyResp = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('shopName', 'Vee’s Coffee Roasters')
    .field('description', 'Small-batch single-origin coffee roasted weekly.')
    .field('nicNumber', '12345-6789012-3')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
    .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
  if (applyResp.status !== 201) {
    console.error(applyResp.body);
    throw new Error('apply failed');
  }
  expect(applyResp.body.data.vendor.status === 'pending', 'status=pending');
  expect(/^https:\/\/mock\.cdn\//.test(applyResp.body.data.vendor.logo.url), 'logo URL recorded');
  expect(/^https:\/\/mock\.cdn\//.test(applyResp.body.data.vendor.nicImage.url), 'nic URL recorded');
  expect(typeof applyResp.body.data.vendor.slug === 'string', 'slug generated');
  const vendorId1 = applyResp.body.data.vendor._id || applyResp.body.data.vendor.id;

  // duplicate apply while pending → 409
  const dup = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${vendor.accessToken}`)
    .field('shopName', 'Other')
    .field('description', 'Different description that meets the minimum length.')
    .field('nicNumber', '99999-9999999-9')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
    .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
  expect(dup.status === 409, 'duplicate while pending → 409');

  // ----------------- 3. Reject bad uploads -----------------
  console.log('\n[smoke] 3. validators reject bad inputs');
  const badType = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${(await makeUser({ name: 'Tem', email: 'tem@x.io', role: 'vendor' })).accessToken}`)
    .field('shopName', 'Tem Shop')
    .field('description', 'A long enough description to satisfy the validator.')
    .field('nicNumber', '11111-2222222-3')
    .attach('logo', Buffer.from('exe'), { filename: 'evil.exe', contentType: 'application/octet-stream' })
    .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
  expect(badType.status === 400, 'non-image logo → 400');

  const missingFile = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${(await makeUser({ name: 'Mim', email: 'mim@x.io', role: 'vendor' })).accessToken}`)
    .field('shopName', 'Mim Shop')
    .field('description', 'A long enough description to satisfy the validator.')
    .field('nicNumber', '11111-2222222-3')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' });
  expect(missingFile.status === 400, 'missing nicImage → 400');

  // ----------------- 4. Seed admin + login -----------------
  console.log('\n[smoke] 4. seed admin + admin login');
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

  // ----------------- 5. Admin lists pending vendors -----------------
  console.log('\n[smoke] 5. admin lists pending vendors');
  const list = await supertest(app)
    .get('/api/v1/admin/vendors?status=pending')
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(list.status === 200, '200 ok');
  expect(list.body.data.items.length >= 1, '≥1 pending vendor');
  expect(list.body.data.items[0].userId.email, 'userId populated with email');

  const vendorRow = list.body.data.items.find((v) => v._id === vendorId1);
  expect(Boolean(vendorRow), 'vendor #1 in pending list');

  // ----------------- 6. Admin approves vendor #1 -----------------
  console.log('\n[smoke] 6. admin approves vendor #1');
  const approve = await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendorId1}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(approve.status === 200, '200 ok');
  expect(approve.body.data.vendor.status === 'approved', 'status=approved');
  expect(approve.body.data.vendor.decidedBy, 'decidedBy set');

  // Vendor #1 sees approved status
  const meAfter = await supertest(app)
    .get('/api/v1/vendor/me')
    .set('Authorization', `Bearer ${vendor.accessToken}`);
  expect(meAfter.body.data.vendor.status === 'approved', 'vendor sees approved');

  // ----------------- 7. Reject + reapply flow -----------------
  console.log('\n[smoke] 7. reject + reapply');
  const vendor2 = await makeUser({
    name: 'Vendor Two',
    email: 'two@example.com',
    role: 'vendor',
  });
  const v2Apply = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${vendor2.accessToken}`)
    .field('shopName', 'Twos Tools')
    .field('description', 'High-quality hand tools for serious DIY enthusiasts.')
    .field('nicNumber', '99999-1111111-1')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
    .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
  const v2Id = v2Apply.body.data.vendor._id || v2Apply.body.data.vendor.id;

  // reject without reason → 400
  const rejectNoReason = await supertest(app)
    .patch(`/api/v1/admin/vendors/${v2Id}/reject`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({});
  expect(rejectNoReason.status === 400, 'reject without reason → 400');

  const reject = await supertest(app)
    .patch(`/api/v1/admin/vendors/${v2Id}/reject`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ reason: 'NIC photo is unreadable. Please re-submit a clearer image.' });
  expect(reject.status === 200, 'reject → 200');
  expect(reject.body.data.vendor.status === 'rejected', 'status=rejected');
  expect(/unreadable/.test(reject.body.data.vendor.rejectionReason), 'reason saved');

  // approving a rejected vendor → 400 (out of valid transitions)
  const approveRejected = await supertest(app)
    .patch(`/api/v1/admin/vendors/${v2Id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(approveRejected.status === 400, 'approve(rejected) → 400');

  // vendor reapplies → status flips back to pending, reason cleared
  const reapply = await supertest(app)
    .post('/api/v1/vendor/apply')
    .set('Authorization', `Bearer ${vendor2.accessToken}`)
    .field('shopName', 'Twos Tools — Take Two')
    .field('description', 'High-quality hand tools, now with clearer documentation.')
    .field('nicNumber', '99999-1111111-1')
    .attach('logo', fakePng(), { filename: 'logo.png', contentType: 'image/png' })
    .attach('nicImage', fakePng(), { filename: 'nic.png', contentType: 'image/png' });
  expect(reapply.status === 201, 'reapply → 201');
  expect(reapply.body.data.vendor.status === 'pending', 'status=pending after reapply');
  expect(reapply.body.data.vendor.rejectionReason === null, 'reason cleared');

  // ----------------- 8. Suspend approved vendor -----------------
  console.log('\n[smoke] 8. suspend approved vendor');
  const suspend = await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendorId1}/suspend`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(suspend.status === 200, '200 ok');
  expect(suspend.body.data.vendor.status === 'suspended', 'status=suspended');

  // unsuspend by approving again
  const unsuspend = await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendorId1}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(unsuspend.body.data.vendor.status === 'approved', 'unsuspend → approved');

  console.log('\n[smoke] ✅ all vendor flows green');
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
