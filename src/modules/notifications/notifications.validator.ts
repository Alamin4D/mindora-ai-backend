import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const notificationIdParamsSchema = z.object({
  id: z.string().uuid('Invalid notification ID'),
});

export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
