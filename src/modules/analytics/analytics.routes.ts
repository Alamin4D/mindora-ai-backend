import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { authenticate } from '../../middleware/auth';
import { requireUser, validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { analyticsController } from './analytics.controller';
import { analyticsQuerySchema } from './analytics.validator';

const router = Router();
router.use(authenticate);

const productivityQuerySchema = z.object({
  rangeDays: z.coerce.number().int().refine((v) => v === 7 || v === 30 || v === 90, {
    message: 'rangeDays must be 7, 30, or 90',
  }).default(7),
});

router.get('/overview', validate({ query: analyticsQuerySchema }), analyticsController.getOverview);

router.get(
  '/productivity',
  validate({ query: productivityQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const rangeDays = Number(req.query.rangeDays ?? 7) as 7 | 30 | 90;
    const since = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000);

    const [totalTasks, allDone, completedTasks, goals, aiLogs] = await Promise.all([
      prisma.task.count({ where: { userId: user.id } }),
      prisma.task.count({ where: { userId: user.id, status: 'DONE' } }),
      prisma.task.findMany({
        where: { userId: user.id, status: 'DONE', completedAt: { gte: since } },
        orderBy: { completedAt: 'desc' },
        take: 1000,
        select: { estimatedMinutes: true, completedAt: true },
      }),
      prisma.goal.findMany({
        where: { userId: user.id },
        take: 200,
        select: { category: true, progress: true },
      }),
      prisma.aiUsageLog.findMany({
        where: { userId: user.id, createdAt: { gte: since }, success: true },
        orderBy: { createdAt: 'desc' },
        take: 2000,
        select: { createdAt: true },
      }),
    ]);

    const completionRate = totalTasks > 0 ? Math.round((allDone / totalTasks) * 100) : 0;

    const totalFocusMinutes = completedTasks.reduce((sum, t) => sum + (t.estimatedMinutes ?? 30), 0);
    const totalFocusHours = Number((totalFocusMinutes / 60).toFixed(1));
    const avgDailyFocusHours = Number((totalFocusHours / rangeDays).toFixed(1));

    const goalVelocityScore =
      goals.length > 0
        ? Math.round(goals.reduce((sum, g) => sum + g.progress, 0) / goals.length)
        : 0;

    const dailyMap = new Map<string, { focusHours: number; tasksCompleted: number; aiAssists: number }>();
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      dailyMap.set(d, { focusHours: 0, tasksCompleted: 0, aiAssists: 0 });
    }

    for (const t of completedTasks) {
      if (!t.completedAt) continue;
      const key = t.completedAt.toISOString().slice(0, 10);
      const entry = dailyMap.get(key);
      if (entry) {
        entry.tasksCompleted += 1;
        entry.focusHours = Number((entry.focusHours + (t.estimatedMinutes ?? 30) / 60).toFixed(1));
      }
    }

    for (const log of aiLogs) {
      const key = log.createdAt.toISOString().slice(0, 10);
      const entry = dailyMap.get(key);
      if (entry) {
        entry.aiAssists += 1;
      }
    }

    const dailySeries = Array.from(dailyMap.entries()).map(([date, stats]) => ({
      date,
      ...stats,
    }));

    const categoryCounts = new Map<string, number>();
    for (const g of goals) {
      const cat = g.category.toLowerCase();
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
    }

    const totalCats = goals.length || 1;
    const categoryBreakdown =
      goals.length > 0
        ? Array.from(categoryCounts.entries()).map(([category, count]) => ({
            category,
            hours: Number(((totalFocusHours * count) / totalCats).toFixed(1)),
            percentage: Math.round((count / totalCats) * 100),
          }))
        : [{ category: 'productivity', hours: totalFocusHours, percentage: 100 }];

    res.status(200).json({
      rangeDays,
      totalFocusHours,
      avgDailyFocusHours,
      tasksCompleted: completedTasks.length,
      completionRate,
      goalVelocityScore,
      dailySeries,
      categoryBreakdown,
    });
  })
);

export const analyticsRoutes = router;
