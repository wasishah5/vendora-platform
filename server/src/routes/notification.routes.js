import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { listNotificationsQuerySchema } from '../validators/notification.validator.js';
import {
  list,
  unread,
  markRead,
  readAll,
  remove,
} from '../controllers/notification.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', validate(listNotificationsQuerySchema, 'query'), list);
router.get('/unread-count', unread);
router.patch('/read-all', readAll);
router.patch('/:id/read', markRead);
router.delete('/:id', remove);

export default router;
