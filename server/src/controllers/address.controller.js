import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
} from '../services/address.service.js';

export const list = asyncHandler(async (req, res) => {
  const addresses = await listAddresses(req.user.id);
  res.json({ success: true, data: { addresses } });
});

export const create = asyncHandler(async (req, res) => {
  const address = await addAddress(req.user.id, req.body);
  res.status(201).json({ success: true, data: { address } });
});

export const patch = asyncHandler(async (req, res) => {
  const address = await updateAddress(req.user.id, req.params.id, req.body);
  res.json({ success: true, data: { address } });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await deleteAddress(req.user.id, req.params.id);
  res.json({ success: true, data: result });
});

export const setDefault = asyncHandler(async (req, res) => {
  const address = await setDefaultAddress(req.user.id, req.params.id);
  res.json({ success: true, data: { address } });
});
