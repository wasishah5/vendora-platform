import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listConversations,
  getConversation,
  startConversation,
  sendMessage,
} from '../services/chat.service.js';

export const conversationsIndex = asyncHandler(async (req, res) => {
  const data = await listConversations(req.user);
  res.json({ success: true, data });
});

export const conversationDetail = asyncHandler(async (req, res) => {
  const data = await getConversation(req.user, req.params.id);
  res.json({ success: true, data });
});

export const conversationStart = asyncHandler(async (req, res) => {
  const conversation = await startConversation(req.user, req.body);
  res.status(201).json({ success: true, data: { conversation } });
});

export const messageSend = asyncHandler(async (req, res) => {
  const data = await sendMessage(req.user, req.params.id, req.body);
  res.status(201).json({ success: true, data });
});
