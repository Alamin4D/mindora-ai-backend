import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { GoalCategory, GoalStatus } from '../../generated/prisma/enums';
import { aiService } from '../../services/ai/ai.service';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

async function recalculateGoalProgress(goalId: string): Promise<void> {
  const milestones = await prisma.milestone.findMany({
    where: { goalId },
    select: { isCompleted: true },
  });

  if (milestones.length === 0) {
    return;
  }

  const completed = milestones.filter((m) => m.isCompleted).length;
  const progress = Math.round((completed / milestones.length) * 100);
  const status: GoalStatus = progress === 100 ? 'COMPLETED' : progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';

  await prisma.goal.update({
    where: { id: goalId },
    data: { progress, status },
  });
}

export const goalsService = {
  async list(
    userId: string,
    query: { page?: number; limit?: number; category?: GoalCategory; status?: GoalStatus }
  ) {
    const pagination = getPaginationParams(query.page, query.limit);
    const where = {
      userId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.goal.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { updatedAt: 'desc' },
        include: {
          milestones: { orderBy: { orderIndex: 'asc' } },
          _count: { select: { tasks: true, milestones: true } },
        },
      }),
      prisma.goal.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getById(userId: string, goalId: string) {
    const goal = await prisma.goal.findFirst({
      where: { id: goalId, userId },
      include: {
        milestones: { orderBy: { orderIndex: 'asc' } },
        tasks: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!goal) {
      throw AppError.notFound('Goal not found');
    }
    return goal;
  },

  async create(
    userId: string,
    data: {
      title: string;
      description?: string;
      category?: GoalCategory;
      status?: GoalStatus;
      targetDate?: Date | null;
      progress?: number;
    }
  ) {
    return prisma.goal.create({
      data: {
        userId,
        title: data.title,
        description: data.description,
        category: data.category ?? 'CAREER',
        status: data.status ?? 'NOT_STARTED',
        targetDate: data.targetDate ?? null,
        progress: data.progress ?? 0,
      },
    });
  },

  async update(
    userId: string,
    goalId: string,
    data: {
      title?: string;
      description?: string;
      category?: GoalCategory;
      status?: GoalStatus;
      targetDate?: Date | null;
      progress?: number;
    }
  ) {
    const existing = await prisma.goal.findFirst({ where: { id: goalId, userId } });
    if (!existing) {
      throw AppError.notFound('Goal not found');
    }

    return prisma.goal.update({
      where: { id: goalId },
      data,
    });
  },

  async remove(userId: string, goalId: string) {
    const existing = await prisma.goal.findFirst({ where: { id: goalId, userId } });
    if (!existing) {
      throw AppError.notFound('Goal not found');
    }

    await prisma.goal.delete({ where: { id: goalId } });
    return { deleted: true, id: goalId };
  },

  async addMilestone(
    userId: string,
    goalId: string,
    data: { title: string; description?: string; dueDate?: Date | null; orderIndex?: number }
  ) {
    const goal = await prisma.goal.findFirst({ where: { id: goalId, userId } });
    if (!goal) {
      throw AppError.notFound('Goal not found');
    }

    const milestone = await prisma.milestone.create({
      data: {
        goalId,
        userId,
        title: data.title,
        description: data.description,
        dueDate: data.dueDate ?? null,
        orderIndex: data.orderIndex ?? 0,
      },
    });

    await recalculateGoalProgress(goalId);
    return milestone;
  },

  async updateMilestone(
    userId: string,
    goalId: string,
    milestoneId: string,
    data: {
      title?: string;
      description?: string;
      dueDate?: Date | null;
      orderIndex?: number;
      isCompleted?: boolean;
    }
  ) {
    const milestone = await prisma.milestone.findFirst({
      where: { id: milestoneId, goalId, userId },
    });
    if (!milestone) {
      throw AppError.notFound('Milestone not found');
    }

    let completedAt = milestone.completedAt;
    if (typeof data.isCompleted === 'boolean' && data.isCompleted !== milestone.isCompleted) {
      completedAt = data.isCompleted ? new Date() : null;
    }

    const updated = await prisma.milestone.update({
      where: { id: milestoneId },
      data: {
        ...data,
        completedAt,
      },
    });

    await recalculateGoalProgress(goalId);
    return updated;
  },

  async removeMilestone(userId: string, goalId: string, milestoneId: string) {
    const milestone = await prisma.milestone.findFirst({
      where: { id: milestoneId, goalId, userId },
    });
    if (!milestone) {
      throw AppError.notFound('Milestone not found');
    }

    await prisma.milestone.delete({ where: { id: milestoneId } });
    await recalculateGoalProgress(goalId);
    return { deleted: true, id: milestoneId };
  },

  async generateAiPlan(
    userId: string,
    input: {
      title: string;
      description?: string;
      category: GoalCategory;
      targetDate?: Date;
      weeklyHoursAvailable: number;
      createGoalWithMilestones: boolean;
    }
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { fullName: true, careerStage: true, targetRole: true, skills: true },
    });

    const planOutputSchema = z.object({
      strategySummary: z.string(),
      milestones: z
        .array(
          z.object({
            title: z.string(),
            description: z.string(),
            estimatedWeeks: z.number().int().min(1).max(52),
          })
        )
        .min(2)
        .max(10),
      weeklyHabitRecommendation: z.string(),
    });

    const { data: plan } = await aiService.generateStructuredJson(
      userId,
      'goal_planning',
      {
        messages: [
          {
            role: 'system',
            content:
              'You are Mindora AI Goal Planner. Return valid JSON with strategySummary, milestones (array of {title, description, estimatedWeeks}), and weeklyHabitRecommendation.',
          },
          {
            role: 'user',
            content: `User Profile: ${JSON.stringify(user ?? {})}\nGoal: ${input.title}\nCategory: ${input.category}\nDescription: ${input.description ?? 'N/A'}\nWeekly Hours: ${input.weeklyHoursAvailable}\nTarget Date: ${input.targetDate?.toISOString() ?? 'Flexible'}`,
          },
        ],
      },
      planOutputSchema,
      () => ({
        strategySummary: `Structured ${input.weeklyHoursAvailable}h/week roadmap to achieve "${input.title}".`,
        milestones: [
          {
            title: 'Foundation & Scope Definition',
            description: `Clarify core requirements and baseline skills for ${input.title}.`,
            estimatedWeeks: 1,
          },
          {
            title: 'Core Execution & Practice',
            description: `Dedicate ${input.weeklyHoursAvailable}h/week to building hands-on deliverables.`,
            estimatedWeeks: 3,
          },
          {
            title: 'Review, Polish & Finalize',
            description: 'Evaluate outcomes against success criteria and close remaining gaps.',
            estimatedWeeks: 2,
          },
        ],
        weeklyHabitRecommendation: `Schedule two ${Math.max(1, Math.floor(input.weeklyHoursAvailable / 2))}-hour deep-work blocks each week.`,
      })
    );

    if (!input.createGoalWithMilestones) {
      return { plan, goal: null };
    }

    const goal = await prisma.goal.create({
      data: {
        userId,
        title: input.title,
        description: input.description ?? plan.strategySummary,
        category: input.category,
        status: 'IN_PROGRESS',
        targetDate: input.targetDate ?? null,
        aiGeneratedPlan: plan,
        milestones: {
          create: plan.milestones.map((m, idx) => ({
            userId,
            title: m.title,
            description: m.description,
            orderIndex: idx,
          })),
        },
      },
      include: { milestones: { orderBy: { orderIndex: 'asc' } } },
    });

    return { plan, goal };
  },
};
