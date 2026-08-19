// End-to-end smoke for Step 11 (chat — HTTP only). Walks:
//
//   register buyer + vendor → vendor approved
//   buyer POST /chat/conversations { vendorId } → conversation row exists
//   buyer POST /:id/messages "Hi"
//     → vendor GET /conversations returns 1 with unread=1, preview "Hi"
//   vendor POST /:id/messages "Hello"
//     → buyer GET /conversations returns 1 with unread=1
//   buyer GET /conversations/:id zeros their unread + stamps seenAt
//     on the vendor's bubble
//   second buyer POST /chat/conversations with same vendorId returns the
//     same conversation (no duplicate row created — compound unique index)
//   admin → 403, no-auth → 401, stranger buyer → 404 on the conversation
//
// Socket.io emits are not exercised here per the Step 11 spec — the
// realtime layer is verified manually.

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
  const vUser = await register({ name: 'Vera Vendor', email: 'v@example.com', role: 'vendor' });
  const vendor = await applyVendor(vUser.accessToken, { shopName: 'Shop One', nicNumber: '11111-1111111-1' });
  await mongoose.disconnect();
  const { spawnSync } = await import('node:child_process');
  const seed = spawnSync(process.execPath, [path.join(here, 'seed-admin.js')], {
    encoding: 'utf8', env: { ...process.env },
  });
  if (seed.status !== 0) throw new Error('seed failed');
  await mongoose.connect(process.env.MONGODB_URI);
  const admin = (await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)).body.data;
  await supertest(app)
    .patch(`/api/v1/admin/vendors/${vendor._id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`);

  const buyer = await register({ name: 'Alice Buyer', email: 'alice@example.com', role: 'buyer' });
  const a = (h) => h.set('Authorization', `Bearer ${buyer.accessToken}`);
  const va = (h) => h.set('Authorization', `Bearer ${vUser.accessToken}`);

  // ---------- 2. Buyer starts conversation ----------
  console.log('\n[smoke] 2. start conversation');
  const startResp = await a(
    supertest(app).post('/api/v1/chat/conversations').send({ vendorId: vendor._id }),
  );
  expect(startResp.status === 201, 'POST /conversations 201');
  const conv = startResp.body.data.conversation;
  expect(Boolean(conv._id), 'conversation has id');
  expect(String(conv.vendorId) === String(vendor._id), 'vendorId matches');
  expect(conv.otherParty?.name === 'Shop One', 'buyer sees vendor shopName as otherParty');

  // Idempotent — second start with same vendor returns the same row.
  const dup = await a(
    supertest(app).post('/api/v1/chat/conversations').send({ vendorId: vendor._id }),
  );
  expect(String(dup.body.data.conversation._id) === String(conv._id), 'duplicate start returns same conversation');

  // ---------- 3. Buyer sends a message ----------
  console.log('\n[smoke] 3. buyer sends message');
  const msg1 = await a(
    supertest(app)
      .post(`/api/v1/chat/conversations/${conv._id}/messages`)
      .send({ body: 'Hi! Is the keyboard still in stock?' }),
  );
  expect(msg1.status === 201, 'POST messages 201');
  expect(msg1.body.data.message.senderRole === 'buyer', 'message senderRole=buyer');
  const conv1At = new Date(msg1.body.data.message.createdAt).getTime();

  // Vendor sees unread=1.
  const vendorList = await va(supertest(app).get('/api/v1/chat/conversations'));
  expect(vendorList.status === 200, 'vendor list 200');
  expect(vendorList.body.data.items.length === 1, 'vendor has 1 conversation');
  const vendorView = vendorList.body.data.items[0];
  expect(vendorView.unread === 1, `vendor unread=1 (got ${vendorView.unread})`);
  expect(vendorView.lastMessagePreview.startsWith('Hi! Is the keyboard'), 'preview matches');
  expect(vendorView.otherParty?.name === 'Alice Buyer', 'vendor sees buyer name as otherParty');
  expect(vendorList.body.data.unreadTotal === 1, 'vendor unread total = 1');

  // Buyer sees unread=0 (their own message doesn't bump their unread).
  const buyerList1 = await a(supertest(app).get('/api/v1/chat/conversations'));
  expect(buyerList1.body.data.items[0].unread === 0, 'buyer unread=0 after sending');

  // ---------- 4. Vendor replies ----------
  console.log('\n[smoke] 4. vendor replies');
  const msg2 = await va(
    supertest(app)
      .post(`/api/v1/chat/conversations/${conv._id}/messages`)
      .send({ body: 'Yes — 3 left. Want me to hold one for you?' }),
  );
  expect(msg2.status === 201, 'vendor reply 201');
  expect(msg2.body.data.message.senderRole === 'vendor', 'reply senderRole=vendor');

  // Buyer's unread is 1 now.
  const buyerList2 = await a(supertest(app).get('/api/v1/chat/conversations'));
  expect(buyerList2.body.data.items[0].unread === 1, 'buyer unread=1 after vendor reply');

  // lastMessageAt advanced.
  const lastAt = new Date(buyerList2.body.data.items[0].lastMessageAt).getTime();
  expect(lastAt > conv1At, `lastMessageAt advanced (${conv1At} → ${lastAt})`);

  // ---------- 5. Buyer opens conversation ----------
  console.log('\n[smoke] 5. buyer opens conversation');
  const detail = await a(supertest(app).get(`/api/v1/chat/conversations/${conv._id}`));
  expect(detail.status === 200, 'GET /:id 200');
  expect(detail.body.data.messages.length === 2, '2 messages returned');
  expect(detail.body.data.messages[0].senderRole === 'buyer', 'oldest first');
  expect(detail.body.data.messages[1].senderRole === 'vendor', 'newest last');
  expect(detail.body.data.conversation.unread === 0, 'unread cleared on open');

  // After open, the vendor's message should have a seenAt stamp.
  const { Message } = await import('../src/models/Message.js');
  const stamped = await Message.findById(detail.body.data.messages[1]._id).lean();
  expect(stamped.seenAt instanceof Date, 'vendor message seenAt set');

  // The buyer's own message should NOT be marked seen (they sent it).
  const ownMessage = await Message.findById(detail.body.data.messages[0]._id).lean();
  expect(ownMessage.seenAt == null, "buyer's own message has no seenAt");

  // Re-list — buyer unread now 0.
  const buyerList3 = await a(supertest(app).get('/api/v1/chat/conversations'));
  expect(buyerList3.body.data.items[0].unread === 0, 'buyer unread=0 after open');
  expect(buyerList3.body.data.unreadTotal === 0, 'buyer unread total = 0');

  // ---------- 6. Auth guards ----------
  console.log('\n[smoke] 6. guards');
  const noAuth = await supertest(app).get('/api/v1/chat/conversations');
  expect(noAuth.status === 401, 'no auth → 401');

  const adminTry = await supertest(app)
    .get('/api/v1/chat/conversations')
    .set('Authorization', `Bearer ${admin.accessToken}`);
  expect(adminTry.status === 403, 'admin → 403');

  const stranger = await register({ name: 'Stranger', email: 's@example.com', role: 'buyer' });
  const peek = await supertest(app)
    .get(`/api/v1/chat/conversations/${conv._id}`)
    .set('Authorization', `Bearer ${stranger.accessToken}`);
  expect(peek.status === 404, "stranger 404 (not 403) on someone else's conversation");

  const vendorStart = await supertest(app)
    .post('/api/v1/chat/conversations')
    .send({ vendorId: vendor._id })
    .set('Authorization', `Bearer ${vUser.accessToken}`);
  expect(vendorStart.status === 403, 'only buyers can start conversations');

  console.log('\n[smoke] ✅ all chat flows green');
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
