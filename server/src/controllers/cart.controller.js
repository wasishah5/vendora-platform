import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getCart,
  addItem,
  updateItemQty,
  removeItem,
  clearCart,
} from '../services/cart.service.js';

export const getMyCart = asyncHandler(async (req, res) => {
  const cart = await getCart(req.user.id);
  res.json({ success: true, data: { cart } });
});

export const addCartItem = asyncHandler(async (req, res) => {
  const cart = await addItem(req.user.id, req.body);
  res.json({ success: true, data: { cart } });
});

export const patchCartItem = asyncHandler(async (req, res) => {
  const cart = await updateItemQty(req.user.id, req.params.productId, req.body.qty);
  res.json({ success: true, data: { cart } });
});

export const deleteCartItem = asyncHandler(async (req, res) => {
  const cart = await removeItem(req.user.id, req.params.productId);
  res.json({ success: true, data: { cart } });
});

export const clearMyCart = asyncHandler(async (req, res) => {
  const cart = await clearCart(req.user.id);
  res.json({ success: true, data: { cart } });
});
