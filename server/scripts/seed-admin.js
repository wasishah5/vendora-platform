// One-shot admin seeder. Idempotent:
//   - if no user exists with ADMIN_EMAIL → create one with role 'admin'
//   - if a user exists with that email and role 'admin' → no-op
//   - if a user exists but role != 'admin' → fail loudly (don't overwrite)
//
// Run with `npm run seed:admin` (loads server/.env automatically).

import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';

const log = (...args) => console.log('[seed-admin]', ...args);
const fail = (msg) => {
  console.error('[seed-admin] ERROR —', msg);
  return 1;
};

async function main() {
  const email = env.admin.email?.trim().toLowerCase();
  const password = env.admin.password;

  if (!email || !password) {
    return fail('ADMIN_EMAIL and ADMIN_PASSWORD must be set in server/.env');
  }
  if (password.length < 8) {
    return fail('ADMIN_PASSWORD must be at least 8 characters');
  }

  await connectDB();
  log('connected to', mongoose.connection.host || env.mongoUri);

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role === 'admin') {
      log(`admin already seeded (${email}) — no changes`);
      return 0;
    }
    return fail(
      `a user with email ${email} exists but role is "${existing.role}", not "admin". Refusing to overwrite.`,
    );
  }

  const admin = new User({
    name: 'Vendora Admin',
    email,
    role: 'admin',
  });
  admin.password = password;
  await admin.save();

  log(`✔ admin created: ${email}`);
  return 0;
}

main()
  .then(async (code = 0) => {
    await disconnectDB();
    process.exit(code);
  })
  .catch(async (err) => {
    console.error('[seed-admin] unhandled error', err);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
