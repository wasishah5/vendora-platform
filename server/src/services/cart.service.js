import mongoose from 'mongoose';
import { Cart } from '../models/Cart.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';

const ITEM_MIN_QTY = 1;
const ITEM_MAX_QTY = 99;

const POPULATE_ITEMS = [
  {
    path: 'items.productId',
    select: 'name slug images price stock status vendorId',
    populate: { path: 'vendorId', select: 'shopName slug' },
  },
];

// We store a Cart row per user. Most reads/writes assume one exists; create
// it lazily on first interaction so register doesn't have to.
async function getOrCreate(userId) {
  let cart = await Cart.findOne({ userId });
  if (!cart) cart = await Cart.create({ userId, items: [] });
  return cart;
}

// Shape the cart for the wire: hydrate product + vendor, drop the populated
// productId in favor of an embedded `product` object, and flag missing /
// inactive products as `unavailable` instead of removing them — the UI shows
// the user what disappeared and lets them decide.
function serialize(cartDoc) {
  const items = cartDoc.items.map((item) => {
    const product = item.productId;
    const productExists = product && typeof product === 'object' && product._id;
    const isUnavailable = !productExists || product.status !== 'active';
    return {
      _id: item._id,
      productId: productExists ? product._id : item.productId,
      vendorId: item.vendorId,
      qty: item.qty,
      priceSnapshot: item.priceSnapshot,
      unavailable: isUnavailable,
      product: productExists
        ? {
            _id: product._id,
            name: product.name,
            slug: product.slug,
            image: product.images?.[0] || null,
            price: product.price,
            stock: product.stock,
            status: product.status,
            vendor: product.vendorId
              ? {
                  _id: product.vendorId._id,
                  shopName: product.vendorId.shopName,
                  slug: product.vendorId.slug,
                }
              : null,
          }
        : null,
    };
  });

  // Subtotal uses the *current* price for available items (so it reflects
  // what the user will actually pay) and falls back to the snapshot only if
  // the product is gone. Unavailable items are excluded from the total.
  const subtotal = items.reduce((sum, it) => {
    if (it.unavailable || !it.product) return sum;
    return sum + it.product.price * it.qty;
  }, 0);

  const itemCount = items.reduce((sum, it) => sum + it.qty, 0);

  return {
    _id: cartDoc._id,
    userId: cartDoc.userId,
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    itemCount,
    updatedAt: cartDoc.updatedAt,
  };
}

async function loadAndSerialize(userId) {
  const cart = await Cart.findOne({ userId }).populate(POPULATE_ITEMS);
  if (!cart) return serialize(await Cart.create({ userId, items: [] }));
  return serialize(cart);
}

export async function getCart(userId) {
  return loadAndSerialize(userId);
}

export async function addItem(userId, { productId, qty }) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.badRequest('Invalid product id');
  }
  const requested = Number(qty);
  if (!Number.isInteger(requested) || requested < ITEM_MIN_QTY || requested > ITEM_MAX_QTY) {
    throw ApiError.badRequest(`qty must be an integer between ${ITEM_MIN_QTY} and ${ITEM_MAX_QTY}`);
  }

  const product = await Product.findById(productId).select('price stock status vendorId');
  if (!product || product.status !== 'active') {
    throw ApiError.badRequest('Product not available');
  }
  if (product.stock < requested) {
    throw ApiError.badRequest(`Only ${product.stock} in stock`);
  }

  const cart = await getOrCreate(userId);
  const existing = cart.items.find((i) => String(i.productId) === String(productId));
  if (existing) {
    // Cap incremented qty at both stock AND the 99 absolute cap.
    const next = Math.min(existing.qty + requested, product.stock, ITEM_MAX_QTY);
    if (next === existing.qty) {
      throw ApiError.badRequest('Cart already has the maximum available quantity');
    }
    existing.qty = next;
    // Refresh the snapshot only if the price has shifted? No — the snapshot
    // is intentionally sticky. Keep the existing one.
  } else {
    cart.items.push({
      productId,
      vendorId: product.vendorId,
      qty: requested,
      priceSnapshot: product.price,
    });
  }

  await cart.save();
  return loadAndSerialize(userId);
}

export async function updateItemQty(userId, productId, qty) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.badRequest('Invalid product id');
  }
  const next = Number(qty);
  if (!Number.isInteger(next) || next < 0 || next > ITEM_MAX_QTY) {
    throw ApiError.badRequest(`qty must be an integer between 0 and ${ITEM_MAX_QTY}`);
  }

  const cart = await getOrCreate(userId);
  const idx = cart.items.findIndex((i) => String(i.productId) === String(productId));
  if (idx === -1) throw ApiError.notFound('Item not in cart');

  if (next === 0) {
    cart.items.splice(idx, 1);
  } else {
    const product = await Product.findById(productId).select('stock status');
    if (!product || product.status !== 'active') {
      throw ApiError.badRequest('Product no longer available');
    }
    if (next > product.stock) {
      throw ApiError.badRequest(`Only ${product.stock} in stock`);
    }
    cart.items[idx].qty = next;
  }

  await cart.save();
  return loadAndSerialize(userId);
}

export async function removeItem(userId, productId) {
  if (!mongoose.isValidObjectId(productId)) {
    throw ApiError.badRequest('Invalid product id');
  }
  const cart = await getOrCreate(userId);
  const before = cart.items.length;
  cart.items = cart.items.filter((i) => String(i.productId) !== String(productId));
  if (cart.items.length === before) throw ApiError.notFound('Item not in cart');
  await cart.save();
  return loadAndSerialize(userId);
}

export async function clearCart(userId) {
  const cart = await getOrCreate(userId);
  cart.items = [];
  await cart.save();
  return loadAndSerialize(userId);
}
