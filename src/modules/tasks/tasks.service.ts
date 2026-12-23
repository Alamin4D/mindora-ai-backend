import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { TaskPriority, TaskStatus } from '../../generated/prisma/enums';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

async function assertRelationsOwnership(userId: string, projectId?: string | null, goalId?: string | null) {
  if (projectId) {
    const project = await prisma.project.findFirst({ where: { id: projectId, userId } });
    if (!project) {
      throw AppError.badRequest('Referenced project not found or does not belong to you');
    }
  }
  if (goalId) {
    const goal = await prisma.goal.findFirst({ where: { id: goalId, userId } });
    if (!goal) {
      throw AppError.badRequest('Referenced goal not found or does not belong to you');
    }
  }
}

export const tasksService = {
  async list(
    userId: string,
    query: {
      page?: number;
      limit?: number;
      status?: TaskStatus;
      priority?: TaskPriority;
      projectId?: string;
      goalId?: string;
      search?: string;
    }
  ) {
    const pagination = getPaginationParams(query.page, query.limit);
    const where = {
      userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.goalId ? { goalId: query.goalId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { description: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.task.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
        include: {
          project: { select: { id: true, name: true, color: true } },
          goal: { select: { id: true, title: true } },
        },
      }),
      prisma.task.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getById(userId: string, taskId: string) {
    const task = await prisma.task.findFirst({
      where: { id: taskId, userId },
      include: {
        project: { select: { id: true, name: true, color: true } },
        goal: { select: { id: true, title: true } },
      },
    });
    if (!task) {
      throw AppError.notFound('Task not found');
    }
    return task;
  },

  async create(
    userId: string,
    data: {
      title: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      projectId?: string | null;
      goalId?: string | null;
      dueDate?: Date | null;
      estimatedMinutes?: number | null;
      tags?: string[];
    }
  ) {
    await assertRelationsOwnership(userId, data.projectId, data.goalId);

    const status = data.status ?? 'TODO';
    return prisma.task.create({
      data: {
        userId,
        title: data.title,
        description: data.description,
        status,
        priority: data.priority ?? 'MEDIUM',
        projectId: data.projectId ?? null,
        goalId: data.goalId ?? null,
        dueDate: data.dueDate ?? null,
        estimatedMinutes: data.estimatedMinutes ?? null,
        tags: data.tags ?? [],
        completedAt: status === 'DONE' ? new Date() : null,
      },
    });
  },

  async update(
    userId: string,
    taskId: string,
    data: {
      title?: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      projectId?: string | null;
      goalId?: string | null;
      dueDate?: Date | null;
      estimatedMinutes?: number | null;
      tags?: string[];
    }
  ) {
    const existing = await prisma.task.findFirst({ where: { id: taskId, userId } });
    if (!existing) {
      throw AppError.notFound('Task not found');
    }

    await assertRelationsOwnership(userId, data.projectId, data.goalId);

    let completedAt = existing.completedAt;
    if (data.status && data.status !== existing.status) {
      completedAt = data.status === 'DONE' ? new Date() : null;
    }

    return prisma.task.update({
      where: { id: taskId },
      data: {
        ...data,
        completedAt,
      },
    });
  },

  async remove(userId: string, taskId: string) {
    const existing = await prisma.task.findFirst({ where: { id: taskId, userId } });
    if (!existing) {
      throw AppError.notFound('Task not found');
    }

    await prisma.task.delete({ where: { id: taskId } });
    return { deleted: true, id: taskId };
  },
};
