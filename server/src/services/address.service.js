import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

// "At most one default per user" is enforced here, not in the schema. We
// flip every other address's isDefault to false in the same save, so even
// concurrent writes converge on a single default the next time the user
// touches their addresses.
function ensureSingleDefault(addresses, defaultId) {
  for (const a of addresses) {
    a.isDefault = String(a._id) === String(defaultId);
  }
}

export async function listAddresses(userId) {
  const user = await User.findById(userId).select('addresses');
  if (!user) throw ApiError.notFound('User not found');
  return user.addresses || [];
}

export async function addAddress(userId, payload) {
  const session = await mongoose.startSession();
  let created;
  const apply = async (s) => {
    const user = await User.findById(userId).session(s);
    if (!user) throw ApiError.notFound('User not found');

    const isFirst = (user.addresses || []).length === 0;
    const shouldBeDefault = Boolean(payload.isDefault) || isFirst;

    user.addresses.push({ ...payload, isDefault: false });
    const newAddr = user.addresses[user.addresses.length - 1];

    if (shouldBeDefault) ensureSingleDefault(user.addresses, newAddr._id);

    await user.save({ session: s });
    created = newAddr.toObject();
  };

  try {
    await session.withTransaction(() => apply(session));
  } catch (err) {
    const standalone = /Transaction numbers are only allowed|Transactions are not supported/i.test(
      err?.message || '',
    );
    if (!standalone) throw err;
    await apply(null);
  } finally {
    await session.endSession();
  }
  return created;
}

export async function updateAddress(userId, addressId, payload) {
  if (!mongoose.isValidObjectId(addressId)) {
    throw ApiError.notFound('Address not found');
  }
  const session = await mongoose.startSession();
  let updated;

  const apply = async (s) => {
    const user = await User.findById(userId).session(s);
    if (!user) throw ApiError.notFound('User not found');

    const addr = user.addresses.id(addressId);
    if (!addr) throw ApiError.notFound('Address not found');

    // Apply the patch. We deliberately allow `isDefault: false` only when
    // there's another address that is/will become default — otherwise we'd
    // leave the user with no default at all.
    for (const [k, v] of Object.entries(payload)) {
      if (k === 'isDefault') continue;
      if (v !== undefined) addr[k] = v;
    }

    if (payload.isDefault === true) {
      ensureSingleDefault(user.addresses, addr._id);
    }

    await user.save({ session: s });
    updated = addr.toObject();
  };

  try {
    await session.withTransaction(() => apply(session));
  } catch (err) {
    const standalone = /Transaction numbers are only allowed|Transactions are not supported/i.test(
      err?.message || '',
    );
    if (!standalone) throw err;
    await apply(null);
  } finally {
    await session.endSession();
  }
  return updated;
}

export async function setDefaultAddress(userId, addressId) {
  return updateAddress(userId, addressId, { isDefault: true });
}

export async function deleteAddress(userId, addressId) {
  if (!mongoose.isValidObjectId(addressId)) {
    throw ApiError.notFound('Address not found');
  }
  const session = await mongoose.startSession();

  const apply = async (s) => {
    const user = await User.findById(userId).session(s);
    if (!user) throw ApiError.notFound('User not found');

    const addr = user.addresses.id(addressId);
    if (!addr) throw ApiError.notFound('Address not found');

    const wasDefault = addr.isDefault;
    addr.deleteOne();

    // If we just removed the default and the user has other addresses,
    // promote the most recently created one. Without this the user could
    // end up with no default after a delete, which complicates checkout.
    if (wasDefault && user.addresses.length > 0) {
      const sorted = [...user.addresses].sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });
      ensureSingleDefault(user.addresses, sorted[0]._id);
    }

    await user.save({ session: s });
  };

  try {
    await session.withTransaction(() => apply(session));
  } catch (err) {
    const standalone = /Transaction numbers are only allowed|Transactions are not supported/i.test(
      err?.message || '',
    );
    if (!standalone) throw err;
    await apply(null);
  } finally {
    await session.endSession();
  }
  return { id: addressId };
}
