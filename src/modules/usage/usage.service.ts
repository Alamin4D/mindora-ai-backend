import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

export const usageService = {
  async getQuotaAndSummary(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { dailyAiLimit: true, monthlyTokenLimit: true },
    });
    if (!user) {
      throw AppError.notFound('User not found');
    }

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const [dailyRequests, monthlyAgg, byFeature] = await Promise.all([
      prisma.aiUsageLog.count({
        where: { userId, createdAt: { gte: startOfDay }, success: true },
      }),
      prisma.aiUsageLog.aggregate({
        where: { userId, createdAt: { gte: startOfMonth }, success: true },
        _sum: { totalTokens: true, estimatedCostUsd: true },
        _count: { _all: true },
      }),
      prisma.aiUsageLog.groupBy({
        by: ['feature'],
        where: { userId, createdAt: { gte: startOfMonth }, success: true },
        _count: { _all: true },
        _sum: { totalTokens: true },
      }),
    ]);

    const monthlyTokensUsed = monthlyAgg._sum.totalTokens ?? 0;

    return {
      quotas: {
        dailyAiRequestLimit: user.dailyAiLimit,
        dailyAiRequestsUsed: dailyRequests,
        dailyAiRequestsRemaining: Math.max(0, user.dailyAiLimit - dailyRequests),
        monthlyTokenLimit: user.monthlyTokenLimit,
        monthlyTokensUsed,
        monthlyTokensRemaining: Math.max(0, user.monthlyTokenLimit - monthlyTokensUsed),
      },
      monthlySummary: {
        totalRequests: monthlyAgg._count._all,
        totalTokens: monthlyTokensUsed,
        estimatedCostUsd: Number((monthlyAgg._sum.estimatedCostUsd ?? 0).toFixed(4)),
        byFeature: byFeature.map((f) => ({
          feature: f.feature,
          requests: f._count._all,
          tokens: f._sum.totalTokens ?? 0,
        })),
      },
    };
  },

  async listLogs(userId: string, page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.aiUsageLog.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.aiUsageLog.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },
};
