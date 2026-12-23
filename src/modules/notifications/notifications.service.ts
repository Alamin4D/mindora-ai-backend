import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { NotificationType } from '../../generated/prisma/enums';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

export const notificationsService = {
  async create(
    userId: string,
    data: {
      type?: NotificationType;
      title: string;
      message: string;
      link?: string;
      metadata?: object;
    }
  ) {
    return prisma.notification.create({
      data: {
        userId,
        type: data.type ?? 'INFO',
        title: data.title,
        message: data.message,
        link: data.link,
        metadata: data.metadata,
      },
    });
  },

  async list(userId: string, query: { page?: number; limit?: number; unreadOnly?: boolean }) {
    const pagination = getPaginationParams(query.page, query.limit);
    const where = {
      userId,
      ...(query.unreadOnly ? { isRead: false } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items,
      unreadCount,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async markAsRead(userId: string, notificationId: string) {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw AppError.notFound('Notification not found');
    }

    return prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true },
    });
  },

  async markAllAsRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updatedCount: result.count };
  },
};
