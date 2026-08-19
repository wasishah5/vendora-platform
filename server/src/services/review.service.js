import mongoose from 'mongoose';
import { Review } from '../models/Review.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { ApiError } from '../utils/ApiError.js';

function serialize(review) {
  const buyer =
    review.buyerId && typeof review.buyerId === 'object' && review.buyerId.name
      ? { _id: review.buyerId._id, name: review.buyerId.name }
      : null;
  return {
    _id: review._id,
    productId: review.productId,
    buyerId: buyer ? buyer._id : review.buyerId,
    buyer,
    orderId: review.orderId,
    rating: review.rating,
    title: review.title,
    comment: review.comment,
    images: review.images || [],
    helpfulCount: review.helpfulCount || 0,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

// Recompute aggregate ratings on the parent product. Called after every
// Review mutation. Keeps Product.ratingsAvg + ratingsCount in sync without
// trying to do incremental math (which goes wrong at the edges — first
// review, last review deleted, edits, etc.).
export async function recomputeProductRatings(productId) {
  const [agg] = await Review.aggregate([
    { $match: { productId: new mongoose.Types.ObjectId(productId) } },
    {
      $group: {
        _id: null,
        avg: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ]);
  const ratingsCount = agg?.count || 0;
  const ratingsAvg = agg?.avg ? Math.round(agg.avg * 10) / 10 : 0;
  await Product.findByIdAndUpdate(productId, { ratingsAvg, ratingsCount });
  return { ratingsAvg, ratingsCount };
}

export async function createReview(buyerId, body) {
  const { productId, orderId, rating, title, comment } = body;

  // Proof of purchase. Order must exist, belong to this buyer, be delivered,
  // and contain the product being reviewed.
  if (!mongoose.isValidObjectId(orderId)) {
    throw ApiError.badRequest('Invalid orderId');
  }
  const order = await Order.findOne({ _id: orderId, buyerId });
  if (!order) {
    throw ApiError.notFound('Order not found for this buyer');
  }
  if (order.status !== 'delivered') {
    throw ApiError.badRequest('You can only review delivered orders');
  }
  const inOrder = order.items.some(
    (it) => String(it.productId) === String(productId),
  );
  if (!inOrder) {
    throw ApiError.badRequest('That product is not part of this order');
  }

  // Already-reviewed guard. The unique compound index would also catch this
  // via duplicate-key, but a 409 with a friendly message reads better than
  // a generic 500.
  const existing = await Review.findOne({ productId, buyerId, orderId });
  if (existing) {
    throw ApiError.conflict('You have already reviewed this product for this order');
  }

  const created = await Review.create({
    productId,
    buyerId,
    orderId,
    rating,
    title,
    comment,
  });

  await recomputeProductRatings(productId);

  const populated = await created.populate({ path: 'buyerId', select: 'name' });
  return serialize(populated);
}

export async function listForProduct(productId, { page = 1, limit = 10, sort = 'newest' } = {}) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.notFound('Product not found');
  }

  const sortSpec =
    sort === 'highest'
      ? { rating: -1, createdAt: -1 }
      : sort === 'lowest'
        ? { rating: 1, createdAt: -1 }
        : { createdAt: -1 };

  const skip = (page - 1) * limit;

  const [items, total, distAgg, product] = await Promise.all([
    Review.find({ productId })
      .populate({ path: 'buyerId', select: 'name' })
      .sort(sortSpec)
      .skip(skip)
      .limit(limit),
    Review.countDocuments({ productId }),
    Review.aggregate([
      { $match: { productId: new mongoose.Types.ObjectId(productId) } },
      { $group: { _id: '$rating', count: { $sum: 1 } } },
    ]),
    Product.findById(productId).select('ratingsAvg ratingsCount'),
  ]);

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of distAgg) distribution[row._id] = row.count;

  return {
    items: items.map(serialize),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    ratingsAvg: product?.ratingsAvg || 0,
    ratingsCount: product?.ratingsCount || 0,
    distribution,
  };
}

export async function listMine(buyerId, { orderId } = {}) {
  const filter = { buyerId };
  if (orderId) {
    if (!mongoose.isValidObjectId(orderId)) {
      throw ApiError.badRequest('Invalid orderId');
    }
    filter.orderId = orderId;
  }
  const reviews = await Review.find(filter)
    .populate({ path: 'buyerId', select: 'name' })
    .sort({ createdAt: -1 });
  return { items: reviews.map(serialize) };
}

export async function updateReview(buyerId, reviewId, body) {
  if (!mongoose.isValidObjectId(reviewId)) {
    throw ApiError.notFound('Review not found');
  }
  const review = await Review.findById(reviewId);
  if (!review) throw ApiError.notFound('Review not found');
  if (String(review.buyerId) !== String(buyerId)) {
    throw ApiError.forbidden('You can only edit your own review');
  }

  if (body.rating != null) review.rating = body.rating;
  if (body.title != null) review.title = body.title;
  if (body.comment != null) review.comment = body.comment;
  await review.save();

  await recomputeProductRatings(review.productId);

  const populated = await review.populate({ path: 'buyerId', select: 'name' });
  return serialize(populated);
}

export async function deleteReview(buyerId, reviewId) {
  if (!mongoose.isValidObjectId(reviewId)) {
    throw ApiError.notFound('Review not found');
  }
  const review = await Review.findById(reviewId);
  if (!review) throw ApiError.notFound('Review not found');
  if (String(review.buyerId) !== String(buyerId)) {
    throw ApiError.forbidden('You can only delete your own review');
  }
  const productId = review.productId;
  await review.deleteOne();
  await recomputeProductRatings(productId);
  return { ok: true };
}
