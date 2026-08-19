// One-shot end-to-end smoke test for the auth flow. Spins up an in-memory
// MongoDB, runs the Express app via supertest (no HTTP listener), and walks
// through register → login → /me → refresh-with-rotation → reuse-detection
// → logout → admin-seed → admin-login. Exits non-zero on any failure.
//
// Run: `node server/scripts/smoke-auth.js` (no env file required).
// Useful when you don't have a local Mongo handy.

import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));

let mongo;

async function main() {
  console.log('[smoke] starting in-memory Mongo…');
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  process.env.JWT_ACCESS_SECRET = 'smoke-access';
  process.env.JWT_REFRESH_SECRET = 'smoke-refresh';
  process.env.JWT_ACCESS_EXPIRES_IN = '2s'; // for the expiry-then-refresh test
  process.env.JWT_REFRESH_EXPIRES_IN = '7d';
  process.env.ADMIN_EMAIL = 'admin@vendora.local';
  process.env.ADMIN_PASSWORD = 'AdminPass123';
  console.log('[smoke] Mongo at', process.env.MONGODB_URI);

  // Import after env is set so config/env.js picks up the right values.
  const { createApp } = await import('../src/app.js');
  const supertest = (await import('supertest')).default;

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('[smoke] mongoose connected');

  const app = createApp();
  const agent = supertest.agent(app);

  const expect = (cond, label) => {
    if (!cond) throw new Error(`assertion failed: ${label}`);
    console.log(`  ✔ ${label}`);
  };

  // 1) Register a buyer
  console.log('\n[smoke] 1. register buyer');
  const buyerReg = await agent.post('/api/v1/auth/register').send({
    name: 'Bea Buyer',
    email: 'buyer@example.com',
    password: 'BuyerPass1',
    role: 'buyer',
  });
  expect(buyerReg.status === 201, '201 created');
  expect(buyerReg.body.success === true, 'success=true');
  expect(buyerReg.body.data.user.role === 'buyer', 'user.role=buyer');
  expect(typeof buyerReg.body.data.accessToken === 'string', 'accessToken returned');
  expect(buyerReg.body.data.user.passwordHash === undefined, 'passwordHash stripped');
  const setCookie = buyerReg.headers['set-cookie']?.find((c) => c.startsWith('refreshToken='));
  expect(Boolean(setCookie), 'refreshToken cookie set');
  expect(/HttpOnly/i.test(setCookie), 'cookie httpOnly');
  expect(/Path=\/api\/v1\/auth/i.test(setCookie), 'cookie path=/api/v1/auth');
  const buyerAccess = buyerReg.body.data.accessToken;

  // 2) Register a vendor
  console.log('\n[smoke] 2. register vendor');
  const vendorReg = await supertest(app)
    .post('/api/v1/auth/register')
    .send({
      name: 'Vee Vendor',
      email: 'vendor@example.com',
      password: 'VendorPass1',
      role: 'vendor',
    });
  expect(vendorReg.status === 201, '201 created');
  expect(vendorReg.body.data.user.role === 'vendor', 'user.role=vendor');

  // 3) Reject role=admin from /register
  console.log('\n[smoke] 3. /register rejects role=admin');
  const adminReg = await supertest(app).post('/api/v1/auth/register').send({
    name: 'Bad',
    email: 'bad@example.com',
    password: 'BadPass123',
    role: 'admin',
  });
  expect(adminReg.status === 400, '400 bad request');
  expect(adminReg.body.error === 'Validation failed', 'validator caught it');

  // 4) Login as buyer (fresh agent → fresh cookie jar)
  console.log('\n[smoke] 4. login as buyer');
  const buyerAgent = supertest.agent(app);
  const login = await buyerAgent.post('/api/v1/auth/login').send({
    email: 'buyer@example.com',
    password: 'BuyerPass1',
  });
  expect(login.status === 200, '200 ok');
  const buyerLoginToken = login.body.data.accessToken;
  expect(typeof buyerLoginToken === 'string', 'accessToken returned');

  // 5) /me with bearer
  console.log('\n[smoke] 5. /me with bearer');
  const meRes = await buyerAgent
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${buyerLoginToken}`);
  expect(meRes.status === 200, '200 ok');
  expect(meRes.body.data.user.email === 'buyer@example.com', 'returns the right user');

  // 6) /me with no bearer → 401
  console.log('\n[smoke] 6. /me without bearer → 401');
  const meBad = await supertest(app).get('/api/v1/auth/me');
  expect(meBad.status === 401, '401 unauthorized');

  // 7) Login wrong password → 401, NOT 500
  console.log('\n[smoke] 7. login with wrong password → 401');
  const badLogin = await supertest(app)
    .post('/api/v1/auth/login')
    .send({ email: 'buyer@example.com', password: 'wrong' });
  expect(badLogin.status === 401, '401');

  // 8) Refresh rotates: cookie value should change
  console.log('\n[smoke] 8. refresh rotates cookie');
  const beforeCookie = login.headers['set-cookie'].find((c) => c.startsWith('refreshToken='));
  const beforeValue = beforeCookie.match(/refreshToken=([^;]+)/)[1];
  const refresh1 = await buyerAgent.post('/api/v1/auth/refresh');
  expect(refresh1.status === 200, '200 ok');
  expect(typeof refresh1.body.data.accessToken === 'string', 'new access token');
  const afterCookie = refresh1.headers['set-cookie'].find((c) => c.startsWith('refreshToken='));
  const afterValue = afterCookie.match(/refreshToken=([^;]+)/)[1];
  expect(afterValue !== beforeValue, 'refresh cookie value changed');

  // 9) Reuse detection: replay the OLD refresh token → 401, all sessions revoked
  console.log('\n[smoke] 9. reuse detection');
  const reuse = await supertest(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', `refreshToken=${beforeValue}`);
  expect(reuse.status === 401, '401 on reuse');
  // Now even the *new* refresh cookie should be invalidated because we revoked all
  const followup = await buyerAgent.post('/api/v1/auth/refresh');
  expect(followup.status === 401, 'all sessions revoked after reuse detection');

  // 10) Access token expiry → /me starts returning 401 once it expires
  console.log('\n[smoke] 10. access token expires → 401 on /me (waiting 2.5s)');
  const freshLogin = await supertest(app).post('/api/v1/auth/login').send({
    email: 'buyer@example.com',
    password: 'BuyerPass1',
  });
  const shortLivedToken = freshLogin.body.data.accessToken;
  const meStillFresh = await supertest(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${shortLivedToken}`);
  expect(meStillFresh.status === 200, 'fresh token works');
  await new Promise((r) => setTimeout(r, 2500));
  const meExpired = await supertest(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${shortLivedToken}`);
  expect(meExpired.status === 401, 'expired token rejected');

  // 11) Logout clears cookie + invalidates DB row
  console.log('\n[smoke] 11. logout');
  const logoutAgent = supertest.agent(app);
  await logoutAgent.post('/api/v1/auth/login').send({
    email: 'vendor@example.com',
    password: 'VendorPass1',
  });
  const logoutRes = await logoutAgent.post('/api/v1/auth/logout');
  expect(logoutRes.status === 200, '200 ok');
  const refreshAfterLogout = await logoutAgent.post('/api/v1/auth/refresh');
  expect(refreshAfterLogout.status === 401, 'refresh fails after logout');

  // 12) Seed admin (run the actual script as a child process)
  console.log('\n[smoke] 12. admin seed');
  // Disconnect the in-process mongoose so the child can connect cleanly.
  // (We'll reconnect afterwards.)
  await mongoose.disconnect();
  const seedScript = path.join(here, 'seed-admin.js');
  const child = spawnSync(process.execPath, [seedScript], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'development' },
  });
  if (child.status !== 0) {
    console.error(child.stdout, child.stderr);
    throw new Error('seed-admin.js exited non-zero');
  }
  console.log(child.stdout.trim().split('\n').slice(-3).join('\n'));
  expect(/admin created/.test(child.stdout), 'admin created');
  // Re-run: should be a no-op
  const child2 = spawnSync(process.execPath, [seedScript], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'development' },
  });
  expect(child2.status === 0, 're-run exits 0');
  expect(/already seeded/.test(child2.stdout), 're-run is a no-op');

  // 13) Admin login
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('\n[smoke] 13. admin login');
  const adminLogin = await supertest(app).post('/api/v1/auth/login').send({
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  expect(adminLogin.status === 200, '200 ok');
  expect(adminLogin.body.data.user.role === 'admin', 'role=admin');

  console.log('\n[smoke] ✅ all auth flows green');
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
