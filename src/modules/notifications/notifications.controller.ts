import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { notificationsService } from './notifications.service';

function toFrontendNotification(n: {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  type: string;
  createdAt: Date;
}) {
  const category =
    n.type === 'REMINDER'
      ? 'task'
      : n.type === 'SUCCESS'
        ? 'ai'
        : n.type === 'ALERT'
          ? 'career'
          : 'system';

  return {
    id: n.id,
    title: n.title,
    message: n.message,
    read: n.isRead,
    category,
    createdAt: n.createdAt.toISOString(),
  };
}

export const notificationsController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await notificationsService.list(user.id, req.query as Record<string, unknown>);
    res.status(200).json(result.items.map(toFrontendNotification));
  }),

  markAsRead: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const notification = await notificationsService.markAsRead(user.id, String(req.params.id));
    res.status(200).json(toFrontendNotification(notification));
  }),

  markAllAsRead: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await notificationsService.markAllAsRead(user.id);
    res.status(200).json(result);
  }),
};
