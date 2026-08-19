import { Vendor } from '../models/Vendor.js';
import { ApiError } from '../utils/ApiError.js';

export async function listVendors({ status, page, pageSize, q }) {
  const filter = {};
  if (status && status !== 'all') filter.status = status;
  if (q) filter.shopName = { $regex: q, $options: 'i' };

  const skip = (page - 1) * pageSize;
  const [items, total] = await Promise.all([
    Vendor.find(filter)
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(pageSize)
      .lean(),
    Vendor.countDocuments(filter),
  ]);

  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getVendorById(id) {
  const vendor = await Vendor.findById(id).populate(
    'userId',
    'name email role status',
  );
  if (!vendor) throw ApiError.notFound('Vendor not found');
  return vendor;
}

async function transitionStatus(id, adminId, next, extra = {}) {
  const vendor = await Vendor.findById(id);
  if (!vendor) throw ApiError.notFound('Vendor not found');

  const transitions = {
    approve: { from: ['pending', 'suspended'], to: 'approved', clearReason: true },
    reject: { from: ['pending'], to: 'rejected', clearReason: false },
    suspend: { from: ['approved'], to: 'suspended', clearReason: true },
  }[next];

  if (!transitions) throw ApiError.badRequest(`Unknown transition: ${next}`);
  if (!transitions.from.includes(vendor.status)) {
    throw ApiError.badRequest(
      `Cannot ${next} a vendor with status "${vendor.status}"`,
    );
  }

  vendor.status = transitions.to;
  vendor.decidedAt = new Date();
  vendor.decidedBy = adminId;
  if (transitions.clearReason) vendor.rejectionReason = null;
  if (extra.rejectionReason !== undefined) vendor.rejectionReason = extra.rejectionReason;

  await vendor.save();
  await vendor.populate('userId', 'name email role');
  return vendor;
}

export const approveVendor = (id, adminId) => transitionStatus(id, adminId, 'approve');
export const suspendVendor = (id, adminId) => transitionStatus(id, adminId, 'suspend');
export const rejectVendor = (id, adminId, reason) =>
  transitionStatus(id, adminId, 'reject', { rejectionReason: reason });
