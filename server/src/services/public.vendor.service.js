import mongoose from 'mongoose';
import { Vendor } from '../models/Vendor.js';
import { Product } from '../models/Product.js';
import { Category } from '../models/Category.js';
import { ApiError } from '../utils/ApiError.js';

// Vendor ratings/productCount aren't stored on the Vendor doc — we compute
// them on demand from the Product collection. Reviews land in Step 8; until
// then "vendor rating" is the average of product `ratingsAvg` weighted by
// `ratingsCount` across the vendor's active rated products.
async function aggregateVendorStats(vendorIds) {
  if (!vendorIds.length) return new Map();
  const rows = await Product.aggregate([
    {
      $match: {
        vendorId: { $in: vendorIds },
        status: 'active',
      },
    },
    {
      $group: {
        _id: '$vendorId',
        productCount: { $sum: 1 },
        ratingSum: {
          $sum: { $multiply: ['$ratingsAvg', '$ratingsCount'] },
        },
        ratingCount: { $sum: '$ratingsCount' },
      },
    },
  ]);

  const map = new Map();
  for (const row of rows) {
    map.set(String(row._id), {
      productCount: row.productCount,
      ratingsAvg: row.ratingCount > 0 ? row.ratingSum / row.ratingCount : 0,
      ratingsCount: row.ratingCount,
    });
  }
  return map;
}

function truncate(text, max = 160) {
  if (!text) return '';
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}

export async function listPublicVendors(query) {
  const { q, category, sort = 'newest', page = 1, limit = 20 } = query;

  const filter = { status: 'approved' };
  if (q) filter.shopName = { $regex: q, $options: 'i' };

  // Category filter: scope to vendors who have at least one active product in
  // that category (or its children if it's top-level).
  if (category) {
    const cat = await Category.findOne({ slug: category }).lean();
    if (!cat) return emptyPage(page, limit);
    const childIds = await Category.find({ parent: cat._id }).distinct('_id');
    const categoryIds = [cat._id, ...childIds];
    const vendorIds = await Product.distinct('vendorId', {
      categoryId: { $in: categoryIds },
      status: 'active',
    });
    if (!vendorIds.length) return emptyPage(page, limit);
    filter._id = { $in: vendorIds };
  }

  // Pull all matching IDs first so we can compute stats and apply post-sort
  // (e.g. by rating/productCount) without a complex aggregation pipeline.
  const matchedDocs = await Vendor.find(filter).lean();
  const statsMap = await aggregateVendorStats(matchedDocs.map((v) => v._id));

  const enriched = matchedDocs.map((v) => {
    const stats = statsMap.get(String(v._id)) || {
      productCount: 0,
      ratingsAvg: 0,
      ratingsCount: 0,
    };
    return {
      _id: v._id,
      shopName: v.shopName,
      slug: v.slug,
      logo: v.logo,
      banner: v.banner,
      description: truncate(v.description, 160),
      ratingsAvg: stats.ratingsAvg,
      ratingsCount: stats.ratingsCount,
      productCount: stats.productCount,
      joinedAt: v.createdAt,
    };
  });

  const sorters = {
    newest: (a, b) => new Date(b.joinedAt) - new Date(a.joinedAt),
    name: (a, b) => a.shopName.localeCompare(b.shopName),
    rating: (a, b) =>
      b.ratingsAvg - a.ratingsAvg || b.ratingsCount - a.ratingsCount,
  };
  enriched.sort(sorters[sort] || sorters.newest);

  const total = enriched.length;
  const skip = (page - 1) * limit;
  const items = enriched.slice(skip, skip + limit);

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getPublicVendorBySlug(slug) {
  const v = await Vendor.findOne({ slug, status: 'approved' }).lean();
  if (!v) throw ApiError.notFound('Vendor not found');

  const statsMap = await aggregateVendorStats([v._id]);
  const stats = statsMap.get(String(v._id)) || {
    productCount: 0,
    ratingsAvg: 0,
    ratingsCount: 0,
  };

  return {
    _id: v._id,
    shopName: v.shopName,
    slug: v.slug,
    logo: v.logo,
    banner: v.banner,
    description: v.description,
    ratingsAvg: stats.ratingsAvg,
    ratingsCount: stats.ratingsCount,
    productCount: stats.productCount,
    joinedAt: v.createdAt,
  };
}

function emptyPage(page, limit) {
  return { items: [], page, limit, total: 0, totalPages: 1 };
}

// ---- Featured endpoints used by Home ----

const FEATURED_LIMIT = 8;

export async function listFeaturedProducts() {
  const items = await Product.find({
    status: 'active',
    'images.0': { $exists: true },
  })
    .populate([
      { path: 'vendorId', select: 'shopName slug logo' },
      { path: 'categoryId', select: 'name slug' },
    ])
    .sort({ createdAt: -1 })
    .limit(FEATURED_LIMIT)
    .lean();
  return items;
}

export async function listTopRatedProducts() {
  const items = await Product.find({
    status: 'active',
    ratingsCount: { $gte: 1 },
  })
    .populate([
      { path: 'vendorId', select: 'shopName slug logo' },
      { path: 'categoryId', select: 'name slug' },
    ])
    .sort({ ratingsAvg: -1, ratingsCount: -1 })
    .limit(FEATURED_LIMIT)
    .lean();
  return items;
}

// Top-level categories that have at least one active product (themselves OR
// any of their direct children). Returns each with `productCount` aggregated
// across the subtree.
export async function listFeaturedCategories() {
  const topLevel = await Category.find({
    parent: null,
    isActive: true,
  })
    .sort({ name: 1 })
    .lean();
  if (!topLevel.length) return [];

  const childRows = await Category.find({
    parent: { $in: topLevel.map((c) => c._id) },
    isActive: true,
  })
    .select('_id parent')
    .lean();
  const parentByChild = new Map(
    childRows.map((c) => [String(c._id), String(c.parent)]),
  );

  const allCategoryIds = [
    ...topLevel.map((c) => c._id),
    ...childRows.map((c) => c._id),
  ];

  const counts = await Product.aggregate([
    {
      $match: {
        status: 'active',
        categoryId: { $in: allCategoryIds },
      },
    },
    { $group: { _id: '$categoryId', count: { $sum: 1 } } },
  ]);

  const totalsByTopLevel = new Map(
    topLevel.map((c) => [String(c._id), 0]),
  );
  for (const row of counts) {
    const id = String(row._id);
    if (totalsByTopLevel.has(id)) {
      totalsByTopLevel.set(id, totalsByTopLevel.get(id) + row.count);
    } else {
      const parentId = parentByChild.get(id);
      if (parentId && totalsByTopLevel.has(parentId)) {
        totalsByTopLevel.set(parentId, totalsByTopLevel.get(parentId) + row.count);
      }
    }
  }

  return topLevel
    .map((c) => ({
      _id: c._id,
      name: c.name,
      slug: c.slug,
      image: c.image,
      productCount: totalsByTopLevel.get(String(c._id)) || 0,
    }))
    .filter((c) => c.productCount > 0);
}
