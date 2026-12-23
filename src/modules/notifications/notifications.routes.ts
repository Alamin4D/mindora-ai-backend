import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { notificationsController } from './notifications.controller';
import { listNotificationsQuerySchema, notificationIdParamsSchema } from './notifications.validator';

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listNotificationsQuerySchema }), notificationsController.list);
router.patch('/read-all', notificationsController.markAllAsRead);
router.patch('/:id/read', validate({ params: notificationIdParamsSchema }), notificationsController.markAsRead);

export const notificationsRoutes = router;
