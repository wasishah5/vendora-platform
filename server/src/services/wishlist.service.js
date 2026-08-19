import mongoose from 'mongoose';
import { Wishlist, WISHLIST_MAX_ITEMS } from '../models/Wishlist.js';
import { Product } from '../models/Product.js';
import { Cart } from '../models/Cart.js';
import { ApiError } from '../utils/ApiError.js';

const POPULATE = [
  {
    path: 'productIds',
    select: 'name slug images price stock status vendorId',
    populate: { path: 'vendorId', select: 'shopName slug' },
  },
];

async function getOrCreate(userId) {
  let w = await Wishlist.findOne({ userId });
  if (!w) w = await Wishlist.create({ userId, productIds: [] });
  return w;
}

function serialize(wishlistDoc) {
  const items = (wishlistDoc.productIds || [])
    .filter((p) => p && typeof p === 'object' && p._id) // drop deleted refs
    .map((p) => ({
      _id: p._id,
      name: p.name,
      slug: p.slug,
      image: p.images?.[0] || null,
      price: p.price,
      stock: p.stock,
      status: p.status,
      inStock: p.status === 'active' && p.stock > 0,
      vendor: p.vendorId
        ? { _id: p.vendorId._id, shopName: p.vendorId.shopName, slug: p.vendorId.slug }
        : null,
    }));

  return {
    _id: wishlistDoc._id,
    userId: wishlistDoc.userId,
    items,
    count: items.length,
    updatedAt: wishlistDoc.updatedAt,
  };
}

async function loadAndSerialize(userId) {
  const w = await Wishlist.findOne({ userId }).populate(POPULATE);
  if (!w) return serialize(await Wishlist.create({ userId, productIds: [] }));
  return serialize(w);
}

export async function getWishlist(userId) {
  return loadAndSerialize(userId);
}

export async function addToWishlist(userId, productId) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.badRequest('Invalid product id');
  }
  const product = await Product.findById(productId).select('_id');
  if (!product) throw ApiError.notFound('Product not found');

  const w = await getOrCreate(userId);
  // Idempotent — adding the same product twice returns the unchanged list.
  if (w.productIds.some((id) => String(id) === String(productId))) {
    return loadAndSerialize(userId);
  }
  if (w.productIds.length >= WISHLIST_MAX_ITEMS) {
    throw ApiError.badRequest(
      `Wishlist is full (max ${WISHLIST_MAX_ITEMS} items)`,
    );
  }
  w.productIds.push(productId);
  await w.save();
  return loadAndSerialize(userId);
}

export async function removeFromWishlist(userId, productId) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.badRequest('Invalid product id');
  }
  const w = await getOrCreate(userId);
  w.productIds = w.productIds.filter((id) => String(id) !== String(productId));
  await w.save();
  return loadAndSerialize(userId);
}

// Wishlist → cart move. We try inside a transaction so a successful
// cart-add paired with a failed wishlist-remove (or vice versa) doesn't
// leave the user in a half-state. Transactions need a replica set; the
// in-memory Mongo used by smoke tests is standalone, so on the
// "transactions not supported" error we retry without a session.
export async function moveToCart(userId, productId) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.badRequest('Invalid product id');
  }

  const product = await Product.findById(productId).select(
    'price stock status vendorId',
  );
  if (!product || product.status !== 'active') {
    throw ApiError.badRequest('Product not available');
  }
  if (product.stock < 1) throw ApiError.badRequest('Out of stock');

  const apply = async (session) => {
    const cart =
      (await Cart.findOne({ userId }).session(session)) ||
      (await Cart.create([{ userId, items: [] }], { session }))[0];

    const existing = cart.items.find(
      (i) => String(i.productId) === String(productId),
    );
    if (existing) {
      existing.qty = Math.min(existing.qty + 1, product.stock, 99);
    } else {
      cart.items.push({
        productId,
        vendorId: product.vendorId,
        qty: 1,
        priceSnapshot: product.price,
      });
    }
    await cart.save({ session });

    const w =
      (await Wishlist.findOne({ userId }).session(session)) ||
      (await Wishlist.create([{ userId, productIds: [] }], { session }))[0];
    w.productIds = w.productIds.filter(
      (id) => String(id) !== String(productId),
    );
    await w.save({ session });
  };

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => apply(session));
  } catch (err) {
    const standaloneErr = /Transaction numbers are only allowed|Transactions are not supported/i.test(
      err?.message || '',
    );
    if (!standaloneErr) throw err;
    // Standalone Mongo — retry without a session. Best-effort consistency.
    await apply(null);
  } finally {
    await session.endSession();
  }

  return { wishlist: await loadAndSerialize(userId) };
}
