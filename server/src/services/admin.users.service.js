import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serialize(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    phone: user.phone || '',
    avatar: user.avatar || '',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function listUsers({ role, status, q, page = 1, limit = 20, sort = 'newest' } = {}) {
  const filter = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (q?.trim()) {
    const re = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ name: re }, { email: re }];
  }

  const sortSpec = sort === 'name' ? { name: 1 } : { createdAt: -1 };
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    User.find(filter).sort(sortSpec).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    items: items.map(serialize),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getUser(userId) {
  if (!mongoose.isValidObjectId(userId)) throw ApiError.notFound('User not found');
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');
  return serialize(user);
}

// Suspend a user. Two guards on top of the role check that gates this route:
//   - admins cannot suspend themselves (foot-gun protection)
//   - admins cannot suspend other admins (no peer-suspension; use the seed
//     script if you need to demote someone)
export async function suspendUser(actorId, targetId) {
  if (!mongoose.isValidObjectId(targetId)) throw ApiError.notFound('User not found');
  if (String(actorId) === String(targetId)) {
    throw ApiError.forbidden('You cannot suspend your own account');
  }
  const user = await User.findById(targetId);
  if (!user) throw ApiError.notFound('User not found');
  if (user.role === 'admin') {
    throw ApiError.forbidden('Admins cannot suspend other admins');
  }
  user.status = 'suspended';
  await user.save();
  return serialize(user);
}

export async function unsuspendUser(targetId) {
  if (!mongoose.isValidObjectId(targetId)) throw ApiError.notFound('User not found');
  const user = await User.findById(targetId);
  if (!user) throw ApiError.notFound('User not found');
  user.status = 'active';
  await user.save();
  return serialize(user);
}
