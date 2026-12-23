import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { ProjectStatus } from '../../generated/prisma/enums';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

export const projectsService = {
  async list(
    userId: string,
    query: { page?: number; limit?: number; status?: ProjectStatus; search?: string }
  ) {
    const pagination = getPaginationParams(query.page, query.limit);
    const where = {
      userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { description: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.project.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { updatedAt: 'desc' },
        include: {
          _count: { select: { tasks: true } },
        },
      }),
      prisma.project.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getById(userId: string, projectId: string) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, userId },
      include: {
        tasks: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!project) {
      throw AppError.notFound('Project not found');
    }
    return project;
  },

  async create(
    userId: string,
    data: {
      name: string;
      description?: string;
      color?: string;
      status?: ProjectStatus;
      dueDate?: Date;
    }
  ) {
    return prisma.project.create({
      data: {
        userId,
        name: data.name,
        description: data.description,
        color: data.color ?? '#6366f1',
        status: data.status ?? 'ACTIVE',
        dueDate: data.dueDate,
      },
    });
  },

  async update(
    userId: string,
    projectId: string,
    data: {
      name?: string;
      description?: string;
      color?: string;
      status?: ProjectStatus;
      dueDate?: Date;
    }
  ) {
    const existing = await prisma.project.findFirst({
      where: { id: projectId, userId },
    });
    if (!existing) {
      throw AppError.notFound('Project not found');
    }

    return prisma.project.update({
      where: { id: projectId },
      data,
    });
  },

  async remove(userId: string, projectId: string) {
    const existing = await prisma.project.findFirst({
      where: { id: projectId, userId },
    });
    if (!existing) {
      throw AppError.notFound('Project not found');
    }

    await prisma.project.delete({ where: { id: projectId } });
    return { deleted: true, id: projectId };
  },
};
