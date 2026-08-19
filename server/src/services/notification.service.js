import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';

// `session` is forwarded so writes inside a checkout transaction stay
// consistent with the order writes around them. On standalone Mongo (where
// transactions are unsupported) the caller passes `null` and we fall back to
// non-transactional inserts.
export async function notify({ userId, type, title, body = '', link = '', meta = {}, session }) {
  const docs = await Notification.create(
    [{ userId, type, title, body, link, meta }],
    session ? { session } : undefined,
  );
  return docs[0];
}

export async function notifyMany(entries, session) {
  if (!entries.length) return [];
  const docs = await Notification.create(entries, session ? { session } : undefined);
  return docs;
}

// ---- Read API (Step 10) ----

// DB stores `read`; we expose `isRead` to the client. Renaming the column
// would force every write path to change too — a no-op churn we'd prefer
// to skip.
function serialize(doc) {
  return {
    _id: doc._id,
    type: doc.type,
    title: doc.title,
    body: doc.body || '',
    link: doc.link || '',
    meta: doc.meta || {},
    isRead: Boolean(doc.read),
    createdAt: doc.createdAt,
  };
}

const READ_FILTERS = {
  all: () => ({}),
  unread: () => ({ read: false }),
  read: () => ({ read: true }),
};

export async function listForUser(userId, { page = 1, limit = 20, filter = 'all' } = {}) {
  const skip = (page - 1) * limit;
  const base = { userId, ...(READ_FILTERS[filter]?.() || {}) };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(base).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(base),
    Notification.countDocuments({ userId, read: false }),
  ]);
  return {
    items: items.map(serialize),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    unreadCount,
  };
}

export async function unreadCount(userId) {
  const count = await Notification.countDocuments({ userId, read: false });
  return { count };
}

export async function markOneRead(userId, notificationId) {
  if (!mongoose.isValidObjectId(notificationId)) {
    throw ApiError.notFound('Notification not found');
  }
  // findOneAndUpdate scoped to userId so a stranger can't flip another
  // user's notification — no need for a separate forbid branch.
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { read: true } },
    { new: true },
  );
  if (!updated) throw ApiError.notFound('Notification not found');
  return serialize(updated);
}

export async function markAllRead(userId) {
  const result = await Notification.updateMany(
    { userId, read: false },
    { $set: { read: true } },
  );
  return { matched: result.matchedCount, modified: result.modifiedCount };
}

export async function removeOne(userId, notificationId) {
  if (!mongoose.isValidObjectId(notificationId)) {
    throw ApiError.notFound('Notification not found');
  }
  const result = await Notification.deleteOne({ _id: notificationId, userId });
  if (result.deletedCount === 0) {
    throw ApiError.notFound('Notification not found');
  }
  return { ok: true };
}
