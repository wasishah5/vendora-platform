import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { Vendor } from '../models/Vendor.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

// Optional Socket.io emitter. Wired up by the http server in
// server/src/server.js — when present, new messages get a realtime event
// to the recipient's `user:${userId}` room. When absent (smoke tests),
// every other read/write path still works; clients fall back to polling.
let _emit = null;
export function setChatEmitter(fn) {
  _emit = typeof fn === 'function' ? fn : null;
}

// Resolve the request user's "scope" — buyers match by buyerId, vendors by
// the Vendor doc whose userId points at them. Admins don't get chat (they
// have admin tooling instead).
async function resolveScope(user) {
  if (user.role === 'buyer') {
    return { role: 'buyer', buyerId: user.id };
  }
  if (user.role === 'vendor') {
    const vendor = await Vendor.findOne({ userId: user.id }).select('_id userId');
    if (!vendor) throw ApiError.forbidden('No vendor profile on file');
    return { role: 'vendor', vendorId: vendor._id, vendorUserId: vendor.userId };
  }
  throw ApiError.forbidden('Admins do not have a messaging inbox');
}

function unreadFor(scope, conv) {
  return scope.role === 'buyer' ? conv.unreadByBuyer : conv.unreadByVendor;
}

function serializeConversation(scope, conv, otherParty) {
  return {
    _id: conv._id,
    buyerId: conv.buyerId,
    vendorId: conv.vendorId,
    orderId: conv.orderId,
    lastMessageAt: conv.lastMessageAt,
    lastMessagePreview: conv.lastMessagePreview || '',
    unread: unreadFor(scope, conv),
    otherParty, // { _id, name, role } from the caller's perspective
    role: scope.role,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  };
}

function serializeMessage(m) {
  return {
    _id: m._id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    senderRole: m.senderRole,
    body: m.body,
    seenAt: m.seenAt,
    createdAt: m.createdAt,
  };
}

// Pull the "other party" display data for a list of conversations in one
// query each (one for buyer Users, one for Vendor docs). Returns a map
// keyed on conversation _id.
async function buildOtherPartyMap(scope, conversations) {
  if (conversations.length === 0) return new Map();

  if (scope.role === 'buyer') {
    // Buyer sees vendors. Resolve via Vendor doc → shopName + slug.
    const vendorIds = [...new Set(conversations.map((c) => String(c.vendorId)))];
    const vendors = await Vendor.find({ _id: { $in: vendorIds } })
      .select('shopName slug logo userId')
      .lean();
    const byVendorId = new Map(vendors.map((v) => [String(v._id), v]));
    const map = new Map();
    for (const c of conversations) {
      const v = byVendorId.get(String(c.vendorId));
      map.set(String(c._id), v
        ? { _id: v._id, name: v.shopName, slug: v.slug, logo: v.logo, role: 'vendor' }
        : null);
    }
    return map;
  }

  // Vendor sees buyers. Resolve via User → name.
  const buyerIds = [...new Set(conversations.map((c) => String(c.buyerId)))];
  const buyers = await User.find({ _id: { $in: buyerIds } }).select('name email').lean();
  const byBuyerId = new Map(buyers.map((b) => [String(b._id), b]));
  const map = new Map();
  for (const c of conversations) {
    const b = byBuyerId.get(String(c.buyerId));
    map.set(String(c._id), b
      ? { _id: b._id, name: b.name, email: b.email, role: 'buyer' }
      : null);
  }
  return map;
}

// ---- listConversations ----

export async function listConversations(reqUser) {
  const scope = await resolveScope(reqUser);
  const filter = scope.role === 'buyer'
    ? { buyerId: scope.buyerId }
    : { vendorId: scope.vendorId };

  const conversations = await Conversation.find(filter)
    .sort({ lastMessageAt: -1 })
    .lean();

  const otherPartyMap = await buildOtherPartyMap(scope, conversations);
  const items = conversations.map((c) => serializeConversation(scope, c, otherPartyMap.get(String(c._id))));
  const unreadTotal = items.reduce((s, c) => s + (c.unread || 0), 0);
  return { items, unreadTotal };
}

// ---- getConversation ----

// Loads a conversation + last 50 messages. Side effect: marks the caller's
// unread counter to zero and stamps `seenAt` on every message they didn't
// send so the other party's bubbles can render a "Seen" tick.
export async function getConversation(reqUser, conversationId) {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw ApiError.notFound('Conversation not found');
  }
  const scope = await resolveScope(reqUser);
  const conv = await Conversation.findById(conversationId);
  if (!conv) throw ApiError.notFound('Conversation not found');

  // Authorization — must be either the buyer or the vendor on this row.
  if (scope.role === 'buyer' && String(conv.buyerId) !== String(scope.buyerId)) {
    throw ApiError.notFound('Conversation not found');
  }
  if (scope.role === 'vendor' && String(conv.vendorId) !== String(scope.vendorId)) {
    throw ApiError.notFound('Conversation not found');
  }

  // Mark as read for the caller — and seen on the messages they didn't send.
  if (scope.role === 'buyer' && conv.unreadByBuyer > 0) {
    conv.unreadByBuyer = 0;
  }
  if (scope.role === 'vendor' && conv.unreadByVendor > 0) {
    conv.unreadByVendor = 0;
  }
  await conv.save();

  await Message.updateMany(
    {
      conversationId: conv._id,
      senderRole: scope.role === 'buyer' ? 'vendor' : 'buyer',
      seenAt: null,
    },
    { $set: { seenAt: new Date() } },
  );

  // Last 50 messages. Fetch newest-first then reverse so the client gets
  // them oldest-first for natural rendering.
  const recent = await Message.find({ conversationId: conv._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  const messages = recent.reverse().map(serializeMessage);

  const otherPartyMap = await buildOtherPartyMap(scope, [conv]);
  const conversation = serializeConversation(scope, conv, otherPartyMap.get(String(conv._id)));

  return { conversation, messages };
}

// ---- startConversation (buyer-only) ----

export async function startConversation(reqUser, { vendorId, orderId }) {
  if (reqUser.role !== 'buyer') {
    throw ApiError.forbidden('Only buyers can start a conversation');
  }
  if (!mongoose.isValidObjectId(vendorId)) {
    throw ApiError.badRequest('Invalid vendorId');
  }

  const vendor = await Vendor.findById(vendorId).select('_id userId status');
  if (!vendor) throw ApiError.notFound('Vendor not found');

  const existing = await Conversation.findOne({
    buyerId: reqUser.id,
    vendorId: vendor._id,
  });
  if (existing) {
    // If the new orderId is non-null and the existing conversation has no
    // orderId, attach it so the thread links back to the buyer's most
    // recent inquiry. Otherwise leave as-is.
    if (orderId && !existing.orderId) {
      existing.orderId = orderId;
      await existing.save();
    }
    const otherParty = await buildOtherPartyMap({ role: 'buyer' }, [existing]);
    return serializeConversation({ role: 'buyer' }, existing, otherParty.get(String(existing._id)));
  }

  const created = await Conversation.create({
    buyerId: reqUser.id,
    vendorId: vendor._id,
    orderId: orderId || null,
    lastMessageAt: new Date(),
    lastMessagePreview: '',
  });
  const otherParty = await buildOtherPartyMap({ role: 'buyer' }, [created]);
  return serializeConversation({ role: 'buyer' }, created, otherParty.get(String(created._id)));
}

// ---- sendMessage ----

export async function sendMessage(reqUser, conversationId, { body }) {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw ApiError.notFound('Conversation not found');
  }
  const scope = await resolveScope(reqUser);
  const conv = await Conversation.findById(conversationId);
  if (!conv) throw ApiError.notFound('Conversation not found');
  if (scope.role === 'buyer' && String(conv.buyerId) !== String(scope.buyerId)) {
    throw ApiError.notFound('Conversation not found');
  }
  if (scope.role === 'vendor' && String(conv.vendorId) !== String(scope.vendorId)) {
    throw ApiError.notFound('Conversation not found');
  }

  const trimmed = body.trim();
  const msg = await Message.create({
    conversationId: conv._id,
    senderId: reqUser.id,
    senderRole: scope.role,
    body: trimmed,
  });

  conv.lastMessageAt = msg.createdAt;
  conv.lastMessagePreview = trimmed.slice(0, 80);
  if (scope.role === 'buyer') {
    conv.unreadByVendor += 1;
  } else {
    conv.unreadByBuyer += 1;
  }
  await conv.save();

  // Realtime fan-out — emit to the recipient's user room. We resolve the
  // recipient's User id once (vendor's User for buyer→vendor, buyer for
  // vendor→buyer) so the socket layer can be dumb.
  if (_emit) {
    try {
      let recipientUserId = null;
      if (scope.role === 'buyer') {
        const vendor = await Vendor.findById(conv.vendorId).select('userId').lean();
        recipientUserId = vendor?.userId;
      } else {
        recipientUserId = conv.buyerId;
      }
      if (recipientUserId) {
        _emit(`user:${String(recipientUserId)}`, 'message:new', {
          conversationId: String(conv._id),
          message: serializeMessage(msg),
        });
      }
    } catch {
      /* socket emit errors must not bubble out of the HTTP write */
    }
  }

  return { message: serializeMessage(msg) };
}
