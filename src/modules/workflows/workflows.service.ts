import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { Prisma } from '../../generated/prisma/client';
import { WorkflowTriggerType } from '../../generated/prisma/enums';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';
import { jobRunner } from './jobRunner';

export const workflowsService = {
  async list(userId: string, page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.workflow.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { updatedAt: 'desc' },
        include: { _count: { select: { jobs: true } } },
      }),
      prisma.workflow.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async create(
    userId: string,
    data: {
      name: string;
      description?: string;
      triggerType: WorkflowTriggerType;
      steps: Array<{ type: string; config: Record<string, unknown> }>;
      isActive: boolean;
    }
  ) {
    return prisma.workflow.create({
      data: {
        userId,
        name: data.name,
        description: data.description,
        triggerType: data.triggerType,
        steps: data.steps as Prisma.InputJsonValue,
        isActive: data.isActive,
      },
    });
  },

  async update(
    userId: string,
    workflowId: string,
    data: {
      name?: string;
      description?: string;
      triggerType?: WorkflowTriggerType;
      steps?: Array<{ type: string; config: Record<string, unknown> }>;
      isActive?: boolean;
    }
  ) {
    const existing = await prisma.workflow.findFirst({ where: { id: workflowId, userId } });
    if (!existing) {
      throw AppError.notFound('Workflow not found');
    }

    const { steps, ...rest } = data;
    return prisma.workflow.update({
      where: { id: workflowId },
      data: {
        ...rest,
        ...(steps ? { steps: steps as Prisma.InputJsonValue } : {}),
      },
    });
  },

  async remove(userId: string, workflowId: string) {
    const existing = await prisma.workflow.findFirst({ where: { id: workflowId, userId } });
    if (!existing) {
      throw AppError.notFound('Workflow not found');
    }
    await prisma.workflow.delete({ where: { id: workflowId } });
    return { deleted: true, id: workflowId };
  },

  async triggerWorkflow(userId: string, workflowId: string) {
    const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId } });
    if (!workflow) {
      throw AppError.notFound('Workflow not found');
    }
    if (!workflow.isActive) {
      throw AppError.badRequest('Cannot trigger an inactive workflow');
    }

    const job = await prisma.backgroundJob.create({
      data: {
        userId,
        workflowId,
        jobType: 'WORKFLOW_EXECUTION',
        payload: { triggeredAt: new Date().toISOString() },
        status: 'PENDING',
      },
    });

    // Execute asynchronously without blocking the HTTP response
    setImmediate(() => {
      void jobRunner.processJobById(job.id);
    });

    return job;
  },

  async enqueueJob(
    userId: string,
    data: { jobType: string; payload: Record<string, unknown>; maxAttempts: number }
  ) {
    const job = await prisma.backgroundJob.create({
      data: {
        userId,
        jobType: data.jobType,
        payload: data.payload as Prisma.InputJsonValue,
        maxAttempts: data.maxAttempts,
        status: 'PENDING',
      },
    });

    setImmediate(() => {
      void jobRunner.processJobById(job.id);
    });

    return job;
  },

  async listJobs(userId: string, page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.backgroundJob.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.backgroundJob.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getJob(userId: string, jobId: string) {
    const job = await prisma.backgroundJob.findFirst({ where: { id: jobId, userId } });
    if (!job) {
      throw AppError.notFound('Background job not found');
    }
    return job;
  },
};
