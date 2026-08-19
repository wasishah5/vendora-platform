import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Category } from '../models/Category.js';
import { Vendor } from '../models/Vendor.js';
import { ApiError } from '../utils/ApiError.js';
import { uniqueSlug } from '../utils/slug.js';
import { cloudinary } from '../config/cloudinary.js';
import { env } from '../config/env.js';

const fileToImage = (file) => ({ url: file.path, publicId: file.filename });

// Best-effort delete; swallowed so a Cloudinary blip doesn't fail the request.
async function destroyImage(publicId) {
  if (!publicId || env.storageDriver === 'memory') return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch {
    // ignore
  }
}

async function destroyImages(images = []) {
  await Promise.all(images.map((i) => destroyImage(i.publicId)));
}

async function assertCategoryUsable(categoryId) {
  if (!mongoose.isValidObjectId(categoryId)) {
    throw ApiError.badRequest('Invalid category id');
  }
  const cat = await Category.findById(categoryId).lean();
  if (!cat || !cat.isActive) {
    throw ApiError.badRequest('Category not found or inactive');
  }
}

// Normalize compareAtPrice from multipart (empty string → null).
function normalizeCompareAt(value) {
  if (value === '' || value === null || value === undefined) return null;
  return Number(value);
}

// Normalize imagesToRemove which may arrive as a string OR string[].
function normalizeRemoveList(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input;
  return [input];
}

export async function createProduct({ vendorId, body, files }) {
  if (!Array.isArray(files) || files.length === 0) {
    throw ApiError.badRequest('At least one product image is required');
  }
  if (files.length > 5) {
    throw ApiError.badRequest('At most 5 product images are allowed');
  }
  await assertCategoryUsable(body.categoryId);

  const slug = await uniqueSlug(body.name, async (candidate) =>
    Boolean(await Product.exists({ vendorId, slug: candidate })),
  );

  const stock = Number(body.stock);
  let status = body.status || 'draft';
  // If they create with stock=0 and status='active', flip to out_of_stock.
  if (status === 'active' && stock === 0) status = 'out_of_stock';

  const created = await Product.create({
    vendorId,
    name: body.name,
    slug,
    description: body.description,
    price: Number(body.price),
    compareAtPrice: normalizeCompareAt(body.compareAtPrice),
    stock,
    categoryId: body.categoryId,
    images: files.map(fileToImage),
    status,
  });

  return created.toJSON();
}

export async function listVendorProducts(vendorId, query) {
  const { q, status, category, page, limit, sort } = query;
  const filter = { vendorId };
  if (status && status !== 'all') filter.status = status;
  if (category) filter.categoryId = category;
  if (q) filter.$text = { $search: q };

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
  };

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Product.find(filter)
      .populate('categoryId', 'name slug')
      .sort(sortMap[sort])
      .skip(skip)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

// 404 (not 403) when the product doesn't belong to the vendor — avoids
// leaking existence to other vendors.
export async function getVendorProduct(vendorId, id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Product not found');
  const product = await Product.findOne({ _id: id, vendorId })
    .populate('categoryId', 'name slug')
    .lean();
  if (!product) throw ApiError.notFound('Product not found');
  return product;
}

export async function updateProduct({ vendorId, id, body, files }) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Product not found');
  const product = await Product.findOne({ _id: id, vendorId });
  if (!product) throw ApiError.notFound('Product not found');

  if (body.name && body.name !== product.name) {
    product.name = body.name;
    product.slug = await uniqueSlug(body.name, async (candidate) =>
      Boolean(
        await Product.exists({
          vendorId,
          slug: candidate,
          _id: { $ne: product._id },
        }),
      ),
    );
  }
  if (body.description !== undefined) product.description = body.description;
  if (body.price !== undefined) product.price = Number(body.price);
  if (body.compareAtPrice !== undefined)
    product.compareAtPrice = normalizeCompareAt(body.compareAtPrice);
  if (body.stock !== undefined) product.stock = Number(body.stock);
  if (body.categoryId !== undefined && body.categoryId !== String(product.categoryId)) {
    await assertCategoryUsable(body.categoryId);
    product.categoryId = body.categoryId;
  }
  if (body.status !== undefined) {
    // Don't let callers force 'out_of_stock' directly — it's an auto state.
    if (body.status === 'active' && product.stock === 0) {
      product.status = 'out_of_stock';
    } else {
      product.status = body.status;
    }
  }

  // ---- Image array maintenance ----
  const removeIds = new Set(normalizeRemoveList(body.imagesToRemove));
  const newFiles = Array.isArray(files) ? files : [];

  let nextImages = product.images.filter((img) => !removeIds.has(img.publicId));
  nextImages = nextImages.concat(newFiles.map(fileToImage));

  if (nextImages.length < 1 || nextImages.length > 5) {
    // Delete any newly-uploaded files we won't be using to avoid orphans.
    await destroyImages(newFiles.map(fileToImage));
    throw ApiError.badRequest(
      `Product must have between 1 and 5 images (would have ${nextImages.length})`,
    );
  }

  // Wipe Cloudinary copies for images that are actually being removed.
  const removed = product.images.filter((img) => removeIds.has(img.publicId));
  product.images = nextImages;

  await product.save();
  await destroyImages(removed);

  await product.populate('categoryId', 'name slug');
  return product.toJSON();
}

export async function deleteProduct({ vendorId, id }) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Product not found');
  const product = await Product.findOneAndDelete({ _id: id, vendorId });
  if (!product) throw ApiError.notFound('Product not found');
  await destroyImages(product.images);
  return { id };
}

// ---- Public read APIs ----

const PUBLIC_POPULATE = [
  { path: 'vendorId', select: 'shopName slug logo ratingsAvg' },
  { path: 'categoryId', select: 'name slug' },
];

export async function listPublicProducts(query) {
  const { q, category, vendor, minPrice, maxPrice, minRating, page, limit, sort } = query;

  const filter = { status: 'active' };

  if (q) filter.$text = { $search: q };
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = Number(minPrice);
    if (maxPrice !== undefined) filter.price.$lte = Number(maxPrice);
  }
  if (minRating !== undefined) filter.ratingsAvg = { $gte: Number(minRating) };

  if (category) {
    // Accept either a single slug or a comma-separated list. We resolve to
    // category ids in one query and use $in.
    const slugs = String(category)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (slugs.length === 1) {
      const cat = await Category.findOne({ slug: slugs[0] }).lean();
      if (!cat) return emptyPage(page, limit);
      filter.categoryId = cat._id;
    } else if (slugs.length > 1) {
      const cats = await Category.find({ slug: { $in: slugs } })
        .select('_id')
        .lean();
      if (!cats.length) return emptyPage(page, limit);
      filter.categoryId = { $in: cats.map((c) => c._id) };
    }
  }
  if (vendor) {
    const v = await Vendor.findOne({ slug: vendor, status: 'approved' }).lean();
    if (!v) return emptyPage(page, limit);
    filter.vendorId = v._id;
  }

  const sortMap = {
    newest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    rating: { ratingsAvg: -1, ratingsCount: -1 },
    relevance: { score: { $meta: 'textScore' } },
  };

  let cursor = Product.find(
    filter,
    sort === 'relevance' ? { score: { $meta: 'textScore' } } : undefined,
  )
    .populate(PUBLIC_POPULATE)
    .sort(sortMap[sort]);

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    cursor.skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

function emptyPage(page, limit) {
  return { items: [], page, limit, total: 0, totalPages: 1 };
}

// Public single — only active products are visible. Slug is unique per
// vendor, so there can be collisions across vendors; we match on slug across
// active products (first match wins). For the public catalog this is fine
// since downstream we prefer browsing through vendor pages or category trees.
export async function getPublicProductBySlug(slug) {
  const product = await Product.findOne({ slug, status: 'active' })
    .populate(PUBLIC_POPULATE)
    .lean();
  if (!product) throw ApiError.notFound('Product not found');
  return product;
}

export async function listProductsByVendorSlug(vendorSlug, query) {
  const v = await Vendor.findOne({ slug: vendorSlug, status: 'approved' }).lean();
  if (!v) throw ApiError.notFound('Vendor not found');

  const { page = 1, limit = 20, sort = 'newest' } = query || {};
  const filter = { vendorId: v._id, status: 'active' };

  const sortMap = {
    newest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    rating: { ratingsAvg: -1, ratingsCount: -1 },
  };

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Product.find(filter)
      .populate('categoryId', 'name slug')
      .sort(sortMap[sort] || sortMap.newest)
      .skip(skip)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  return {
    vendor: {
      _id: v._id,
      shopName: v.shopName,
      slug: v.slug,
      logo: v.logo,
      ratingsAvg: v.ratingsAvg ?? 0,
    },
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
