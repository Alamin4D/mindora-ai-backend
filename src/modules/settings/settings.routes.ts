import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { authenticate } from '../../middleware/auth';
import { requireUser, validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { authService } from '../auth/auth.service';
import { usersService } from '../users/users.service';

const router = Router();
router.use(authenticate);

const updateSettingsProfileSchema = z.object({
  fullName: z.string().min(2).max(120).trim(),
  roleTitle: z.string().max(120).trim().default(''),
});

const notificationPrefsSchema = z.object({
  dailyBriefingEmail: z.boolean(),
  taskReminders: z.boolean(),
  careerAlerts: z.boolean(),
  weeklyDigest: z.boolean(),
  inAppSounds: z.boolean(),
});

// In-process user notification preferences store backed by user timezone/bio-safe metadata or defaults
// (Persisted per userId in memory without altering schema; defaults match frontend NotificationPreferences)
const notificationPrefsStore = new Map<string, z.infer<typeof notificationPrefsSchema>>();

const DEFAULT_PREFS: z.infer<typeof notificationPrefsSchema> = {
  dailyBriefingEmail: true,
  taskReminders: true,
  careerAlerts: true,
  weeklyDigest: true,
  inAppSounds: false,
};

router.patch(
  '/profile',
  validate({ body: updateSettingsProfileSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    await usersService.updateProfile(user.id, {
      fullName: req.body.fullName,
      targetRole: req.body.roleTitle || null,
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { roleTitle: req.body.roleTitle || null },
    });
    const updated = await authService.getMe(user.id);
    res.status(200).json(updated);
  })
);

router.get(
  '/notifications',
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    res.status(200).json(notificationPrefsStore.get(user.id) ?? DEFAULT_PREFS);
  })
);

router.put(
  '/notifications',
  validate({ body: notificationPrefsSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    notificationPrefsStore.set(user.id, req.body);
    res.status(200).json(req.body);
  })
);

router.get(
  '/usage',
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const endOfMonth = new Date(startOfMonth);
    endOfMonth.setUTCMonth(endOfMonth.getUTCMonth() + 1);

    const [userRecord, tokenAgg, documentsStored, automationsActive] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: { monthlyTokenLimit: true },
      }),
      prisma.aiUsageLog.aggregate({
        where: { userId: user.id, createdAt: { gte: startOfMonth }, success: true },
        _sum: { totalTokens: true },
      }),
      prisma.document.count({ where: { userId: user.id } }),
      prisma.workflow.count({ where: { userId: user.id, isActive: true } }),
    ]);

    res.status(200).json({
      planName: 'Mindora Free',
      aiTokensUsed: tokenAgg._sum.totalTokens ?? 0,
      aiTokensLimit: userRecord?.monthlyTokenLimit ?? 500000,
      documentsStored,
      documentsLimit: 100,
      automationsActive,
      automationsLimit: 20,
      billingCycleEnd: endOfMonth.toISOString(),
    });
  })
);

export const settingsRoutes = router;
