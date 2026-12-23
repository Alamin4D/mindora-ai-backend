import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { authenticate } from '../../middleware/auth';
import { requireUser, validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { goalsService } from '../goals/goals.service';
import { projectsService } from '../projects/projects.service';
import { tasksService } from '../tasks/tasks.service';

const router = Router();
router.use(authenticate);

const createPlannerTaskSchema = z.object({
  title: z.string().min(1).max(200).trim(),
  description: z.string().max(3000).trim().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  dueDate: z.coerce.date().optional(),
  projectId: z.string().uuid().optional(),
  estimatedMinutes: z.number().int().min(1).max(14400).optional(),
  tags: z.array(z.string().min(1).max(40).trim()).max(20).optional(),
});

const updatePlannerTaskSchema = z.object({
  status: z.enum(['todo', 'in_progress', 'done']),
});

const taskIdParams = z.object({ taskId: z.string().uuid() });

const createPlannerProjectSchema = z.object({
  name: z.string().min(1).max(140).trim(),
  description: z.string().max(2000).trim().default(''),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  dueDate: z.coerce.date().optional(),
});

const createPlannerGoalSchema = z.object({
  title: z.string().min(1).max(180).trim(),
  category: z.enum(['career', 'learning', 'productivity', 'health']).default('career'),
  targetDate: z.coerce.date(),
  milestones: z.array(z.string().min(1).max(180).trim()).default([]),
});

const toggleMilestoneParams = z.object({
  goalId: z.string().uuid(),
  milestoneId: z.string().uuid(),
});

const toggleMilestoneBody = z.object({
  completed: z.boolean(),
});

function formatTask(t: {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueDate: Date | null;
  projectId: string | null;
  estimatedMinutes: number | null;
  tags: string[];
  createdAt: Date;
  project?: { name: string } | null;
}) {
  return {
    id: t.id,
    title: t.title,
    description: t.description ?? undefined,
    status: t.status === 'CANCELLED' ? 'done' : t.status.toLowerCase(),
    priority: t.priority.toLowerCase(),
    dueDate: t.dueDate?.toISOString() ?? null,
    projectId: t.projectId,
    projectName: t.project?.name ?? null,
    estimatedMinutes: t.estimatedMinutes ?? undefined,
    tags: t.tags,
    createdAt: t.createdAt.toISOString(),
  };
}

function formatGoal(g: {
  id: string;
  title: string;
  category: string;
  progress: number;
  targetDate: Date | null;
  createdAt: Date;
  milestones: Array<{ id: string; title: string; isCompleted: boolean }>;
}) {
  return {
    id: g.id,
    title: g.title,
    category: g.category === 'PERSONAL' ? 'health' : g.category.toLowerCase(),
    progress: g.progress,
    targetDate: (g.targetDate ?? g.createdAt).toISOString(),
    milestones: g.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      completed: m.isCompleted,
    })),
  };
}

router.get(
  '/tasks',
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await tasksService.list(user.id, { page: 1, limit: 100 });
    res.status(200).json(result.items.map(formatTask));
  })
);

router.post(
  '/tasks',
  validate({ body: createPlannerTaskSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const created = await tasksService.create(user.id, {
      title: req.body.title,
      description: req.body.description,
      priority: req.body.priority.toUpperCase(),
      dueDate: req.body.dueDate,
      projectId: req.body.projectId,
      estimatedMinutes: req.body.estimatedMinutes,
      tags: req.body.tags,
    });
    const full = await tasksService.getById(user.id, created.id);
    res.status(201).json(formatTask(full));
  })
);

router.patch(
  '/tasks/:taskId',
  validate({ params: taskIdParams, body: updatePlannerTaskSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    await tasksService.update(user.id, String(req.params.taskId), {
      status: req.body.status.toUpperCase(),
    });
    const full = await tasksService.getById(user.id, String(req.params.taskId));
    res.status(200).json(formatTask(full));
  })
);

router.delete(
  '/tasks/:taskId',
  validate({ params: taskIdParams }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    await tasksService.remove(user.id, String(req.params.taskId));
    res.status(204).send();
  })
);

router.get(
  '/projects',
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const projects = await prisma.project.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
      include: {
        tasks: { select: { status: true } },
      },
    });

    res.status(200).json(
      projects.map((p) => {
        const taskCount = p.tasks.length;
        const completedTaskCount = p.tasks.filter((t) => t.status === 'DONE').length;
        const progress = taskCount > 0 ? Math.round((completedTaskCount / taskCount) * 100) : 0;
        return {
          id: p.id,
          name: p.name,
          description: p.description ?? '',
          color: p.color ?? '#6366f1',
          progress,
          taskCount,
          completedTaskCount,
          dueDate: p.dueDate?.toISOString() ?? null,
        };
      })
    );
  })
);

router.post(
  '/projects',
  validate({ body: createPlannerProjectSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const created = await projectsService.create(user.id, req.body);
    res.status(201).json({
      id: created.id,
      name: created.name,
      description: created.description ?? '',
      color: created.color ?? '#6366f1',
      progress: 0,
      taskCount: 0,
      completedTaskCount: 0,
      dueDate: created.dueDate?.toISOString() ?? null,
    });
  })
);

router.get(
  '/goals',
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await goalsService.list(user.id, { page: 1, limit: 100 });
    res.status(200).json(result.items.map(formatGoal));
  })
);

router.post(
  '/goals',
  validate({ body: createPlannerGoalSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const mappedCategory =
      req.body.category === 'health' ? 'PERSONAL' : req.body.category.toUpperCase();

    const goal = await prisma.$transaction(async (tx) => {
      const created = await tx.goal.create({
        data: {
          userId: user.id,
          title: req.body.title,
          category: mappedCategory,
          status: 'IN_PROGRESS',
          targetDate: req.body.targetDate,
          progress: 0,
          milestones: {
            create: (req.body.milestones as string[]).map((title, idx) => ({
              userId: user.id,
              title,
              orderIndex: idx,
            })),
          },
        },
        include: { milestones: { orderBy: { orderIndex: 'asc' } } },
      });
      return created;
    });

    res.status(201).json(formatGoal(goal));
  })
);

router.patch(
  '/goals/:goalId/milestones/:milestoneId',
  validate({ params: toggleMilestoneParams, body: toggleMilestoneBody }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const goalId = String(req.params.goalId);
    const milestoneId = String(req.params.milestoneId);

    await goalsService.updateMilestone(user.id, goalId, milestoneId, {
      isCompleted: req.body.completed,
    });

    const updatedGoal = await goalsService.getById(user.id, goalId);
    if (!updatedGoal) {
      throw AppError.notFound('Goal not found');
    }
    res.status(200).json(formatGoal(updatedGoal));
  })
);

export const plannerRoutes = router;
