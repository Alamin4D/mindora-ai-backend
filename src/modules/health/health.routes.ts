import { Router } from 'express';
import { getPoolStats, prisma } from '../../db/prisma';
import { getAiConcurrencyStats } from '../../services/ai/ai.service';
import { asyncHandler } from '../../utils/asyncHandler';

const router = Router();

router.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'mindora-ai-backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    },
  });
});

router.get(
  '/ready',
  asyncHandler(async (_req, res) => {
    const dbStart = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Date.now() - dbStart;

    const [pendingJobs, runningJobs, failedJobs] = await Promise.all([
      prisma.backgroundJob.count({ where: { status: 'PENDING' } }),
      prisma.backgroundJob.count({ where: { status: 'RUNNING' } }),
      prisma.backgroundJob.count({ where: { status: 'FAILED' } }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        status: 'ready',
        database: {
          status: 'connected',
          latencyMs: dbLatencyMs,
          pool: getPoolStats(),
        },
        ai: getAiConcurrencyStats(),
        jobs: {
          mode: process.env.VERCEL ? 'serverless-inline' : 'worker-polling',
          pending: pendingJobs,
          running: runningJobs,
          failed: failedJobs,
        },
        timestamp: new Date().toISOString(),
      },
    });
  })
);

export const healthRoutes = router;
