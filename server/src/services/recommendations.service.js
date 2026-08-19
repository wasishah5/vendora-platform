import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { Wishlist } from '../models/Wishlist.js';
import { ApiError } from '../utils/ApiError.js';

// Public storefront product list shape — same fields the existing
// `/api/v1/products` endpoint returns. Recommendation rails reuse the
// regular ProductCard, so the JSON has to look the same.
const PRODUCT_PROJECTION = {
  name: 1,
  slug: 1,
  description: 1,
  price: 1,
  compareAtPrice: 1,
  stock: 1,
  status: 1,
  categoryId: 1,
  vendorId: 1,
  images: 1,
  ratingsAvg: 1,
  ratingsCount: 1,
  createdAt: 1,
};

const POPULATE = [
  { path: 'vendorId', select: 'shopName slug logo' },
  { path: 'categoryId', select: 'name slug' },
];

// Statuses that mean a buyer has actually committed to the product.
// We pull category preferences from these orders.
const COMMITTED_STATUSES = ['paid', 'confirmed', 'processing', 'shipped', 'delivered'];

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// ---- similar(productId) ----

// Score formula per spec: +3 if shares a tag, +2 if same vendor, +1 base
// for same category. The Product model doesn't carry a `tags` field today
// so the tag bonus never fires — kept in the calc as a 0-multiplied
// addend so it's a one-line change when tags ship.
export async function getSimilar(productId, limit = 8) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.notFound('Product not found');
  }
  const subject = await Product.findById(productId).select('vendorId categoryId tags status');
  if (!subject) throw ApiError.notFound('Product not found');

  const candidates = await Product.find({
    _id: { $ne: subject._id },
    status: 'active',
    categoryId: subject.categoryId,
  })
    .select({ ...PRODUCT_PROJECTION, tags: 1 })
    .populate(POPULATE)
    .lean();

  const subjectTags = new Set(subject.tags || []);
  const scored = candidates.map((c) => {
    let score = 1; // base for same category
    if (String(c.vendorId?._id || c.vendorId) === String(subject.vendorId)) {
      score += 2;
    }
    if (subjectTags.size && Array.isArray(c.tags)) {
      if (c.tags.some((t) => subjectTags.has(t))) score += 3;
    }
    return { ...c, _score: score };
  });

  scored.sort((a, b) => {
    if (b._score !== a._score) return b._score - a._score;
    if ((b.ratingsAvg || 0) !== (a.ratingsAvg || 0)) {
      return (b.ratingsAvg || 0) - (a.ratingsAvg || 0);
    }
    // salesCount isn't tracked yet — fall back to createdAt newest-first.
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  return scored.slice(0, limit).map(stripScore);
}

function stripScore({ _score, tags, ...rest }) {
  return rest;
}

// ---- forYou(buyerId) ----

// Personalisation lite: collect the categories the buyer has bought from
// (last 90 days) plus their wishlist categories, surface the highest-rated
// active products in those categories, and exclude anything they've
// already ordered. If the buyer is brand new, fall back to platform-wide
// top-rated.
export async function getForYou(buyerId, limit = 12) {
  const since = new Date(Date.now() - NINETY_DAYS_MS);

  const orders = await Order.find({
    buyerId,
    status: { $in: COMMITTED_STATUSES },
    createdAt: { $gte: since },
  }).select('items.productId').lean();

  const orderedProductIds = new Set();
  for (const o of orders) {
    for (const it of o.items || []) {
      if (it.productId) orderedProductIds.add(String(it.productId));
    }
  }

  const wishlist = await Wishlist.findOne({ userId: buyerId }).select('productIds').lean();
  const wishlistIds = (wishlist?.productIds || []).map(String);

  // Collect categoryIds from both order history + wishlist.
  const categoryIdSet = new Set();
  if (orderedProductIds.size || wishlistIds.length) {
    const ids = [...new Set([...orderedProductIds, ...wishlistIds])];
    const products = await Product.find({ _id: { $in: ids } })
      .select('categoryId')
      .lean();
    for (const p of products) {
      if (p.categoryId) categoryIdSet.add(String(p.categoryId));
    }
  }

  // Cold-start fallback — no orders, no wishlist. Return platform-wide
  // top-rated active products and call it a day.
  if (categoryIdSet.size === 0) {
    return Product.find({ status: 'active' })
      .select(PRODUCT_PROJECTION)
      .populate(POPULATE)
      .sort({ ratingsAvg: -1, ratingsCount: -1, createdAt: -1 })
      .limit(limit)
      .lean();
  }

  const excludeIds = [...orderedProductIds].map((s) => new mongoose.Types.ObjectId(s));

  return Product.find({
    status: 'active',
    categoryId: { $in: [...categoryIdSet].map((s) => new mongoose.Types.ObjectId(s)) },
    _id: { $nin: excludeIds },
  })
    .select(PRODUCT_PROJECTION)
    .populate(POPULATE)
    .sort({ ratingsAvg: -1, ratingsCount: -1, createdAt: -1 })
    .limit(limit)
    .lean();
}

// ---- trending() ----

// "Trending" = most-ordered products in the last 30 days. We aggregate
// over Order.items so a single order with qty=5 counts as 5 — what the
// product is fundamentally selling.
export async function getTrending(limit = 12) {
  const since = new Date(Date.now() - THIRTY_DAYS_MS);

  const rows = await Order.aggregate([
    {
      $match: {
        status: { $in: COMMITTED_STATUSES },
        createdAt: { $gte: since },
      },
    },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.productId',
        orderCount: { $sum: '$items.qty' },
      },
    },
    { $sort: { orderCount: -1 } },
    { $limit: limit },
  ]);

  if (rows.length === 0) return [];

  const idOrder = rows.map((r) => String(r._id));
  const products = await Product.find({
    _id: { $in: rows.map((r) => r._id) },
    status: 'active',
  })
    .select(PRODUCT_PROJECTION)
    .populate(POPULATE)
    .lean();

  // Preserve aggregate ordering (the find() result order isn't guaranteed
  // to match the $sort above).
  const byId = new Map(products.map((p) => [String(p._id), p]));
  return idOrder.map((id) => byId.get(id)).filter(Boolean);
}
