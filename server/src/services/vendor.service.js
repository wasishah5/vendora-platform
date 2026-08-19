import { Vendor } from '../models/Vendor.js';
import { ApiError } from '../utils/ApiError.js';
import { uniqueSlug } from '../utils/slug.js';

const fileToImage = (file) => ({ url: file.path, publicId: file.filename });

// Submit (or re-submit, after rejection) a vendor application.
//   - No existing doc → create
//   - Existing doc with status 'rejected' → reset to pending, swap fields
//   - Existing doc with any other status → 409
export async function applyAsVendor({ userId, body, files }) {
  const { shopName, description, nicNumber } = body;
  const logo = files?.logo?.[0];
  const nicImage = files?.nicImage?.[0];
  if (!logo) throw ApiError.badRequest('Logo image is required');
  if (!nicImage) throw ApiError.badRequest('NIC image is required');

  const existing = await Vendor.findOne({ userId });

  if (existing && existing.status !== 'rejected') {
    throw ApiError.conflict(
      `You already have a ${existing.status} vendor application`,
    );
  }

  const slug = await uniqueSlug(shopName, async (candidate) =>
    Boolean(
      await Vendor.exists({
        slug: candidate,
        ...(existing ? { _id: { $ne: existing._id } } : {}),
      }),
    ),
  );

  if (existing) {
    existing.shopName = shopName;
    existing.slug = slug;
    existing.description = description;
    existing.nicNumber = nicNumber;
    existing.logo = fileToImage(logo);
    existing.nicImage = fileToImage(nicImage);
    existing.status = 'pending';
    existing.rejectionReason = null;
    existing.appliedAt = new Date();
    existing.decidedAt = null;
    existing.decidedBy = null;
    await existing.save();
    return existing.toJSON();
  }

  const created = await Vendor.create({
    userId,
    shopName,
    slug,
    description,
    nicNumber,
    logo: fileToImage(logo),
    nicImage: fileToImage(nicImage),
    status: 'pending',
  });
  return created.toJSON();
}

export async function getMyVendor(userId) {
  const vendor = await Vendor.findOne({ userId });
  return vendor ? vendor.toJSON() : null;
}

export async function getVendorByUserId(userId) {
  return Vendor.findOne({ userId });
}
