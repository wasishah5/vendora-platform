import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  startConversationSchema,
  sendMessageSchema,
} from '../validators/chat.validator.js';
import {
  conversationsIndex,
  conversationDetail,
  conversationStart,
  messageSend,
} from '../controllers/chat.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/conversations', conversationsIndex);
router.post('/conversations', validate(startConversationSchema), conversationStart);
router.get('/conversations/:id', conversationDetail);
router.post('/conversations/:id/messages', validate(sendMessageSchema), messageSend);

export default router;
