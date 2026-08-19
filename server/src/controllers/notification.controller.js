import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listForUser,
  unreadCount,
  markOneRead,
  markAllRead,
  removeOne,
} from '../services/notification.service.js';

export const list = asyncHandler(async (req, res) => {
  const data = await listForUser(req.user.id, req.query);
  res.json({ success: true, data });
});

export const unread = asyncHandler(async (req, res) => {
  const data = await unreadCount(req.user.id);
  res.json({ success: true, data });
});

export const markRead = asyncHandler(async (req, res) => {
  const notification = await markOneRead(req.user.id, req.params.id);
  res.json({ success: true, data: { notification } });
});

export const readAll = asyncHandler(async (req, res) => {
  const data = await markAllRead(req.user.id);
  res.json({ success: true, data });
});

export const remove = asyncHandler(async (req, res) => {
  const data = await removeOne(req.user.id, req.params.id);
  res.json({ success: true, data });
});
