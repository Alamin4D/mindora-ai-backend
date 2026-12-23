import { prisma } from '../../db/prisma';
import { Prisma } from '../../generated/prisma/client';
import { analyticsService } from '../analytics/analytics.service';
import { notificationsService } from '../notifications/notifications.service';
import { tasksService } from '../tasks/tasks.service';

interface WorkflowStep {
  type: 'SUMMARIZE_PROGRESS' | 'CREATE_TASK' | 'SEND_NOTIFICATION' | 'AI_PROMPT';
  config: Record<string, unknown>;
}

async function executeJobLogic(
  userId: string,
  jobType: string,
  payload: Record<string, unknown>,
  workflowId?: string | null
): Promise<Record<string, unknown>> {
  if (jobType === 'DAILY_DIGEST') {
    const overview = await analyticsService.getOverview(userId, 7);
    await notificationsService.create(userId, {
      type: 'INFO',
      title: 'Weekly Productivity Digest Ready',
      message: `You completed ${overview.tasks.completedInWindow} tasks in the last 7 days (${overview.tasks.completionRatePercent}% overall completion).`,
      metadata: overview,
    });
    return { digestGenerated: true, overview };
  }

  if (jobType === 'REMINDER_NOTIFICATION') {
    const title = typeof payload.title === 'string' ? payload.title : 'Mindora Reminder';
    const message =
      typeof payload.message === 'string' ? payload.message : 'You have scheduled tasks waiting for your review.';
    const notification = await notificationsService.create(userId, {
      type: 'REMINDER',
      title,
      message,
    });
    return { notificationId: notification.id };
  }

  if (jobType === 'WORKFLOW_EXECUTION' && workflowId) {
    const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId } });
    if (!workflow) {
      throw new Error('Workflow not found');
    }

    const steps = workflow.steps as unknown as WorkflowStep[];
    const stepResults: Array<Record<string, unknown>> = [];

    for (const step of steps) {
      if (step.type === 'SUMMARIZE_PROGRESS') {
        const overview = await analyticsService.getOverview(userId, 14);
        stepResults.push({ step: step.type, summary: overview.tasks });
      } else if (step.type === 'CREATE_TASK') {
        const title =
          typeof step.config.title === 'string' && step.config.title.trim()
            ? step.config.title.trim()
            : `Workflow Task (${workflow.name})`;
        const task = await tasksService.create(userId, { title, priority: 'MEDIUM' });
        stepResults.push({ step: step.type, taskId: task.id });
      } else if (step.type === 'SEND_NOTIFICATION') {
        const msg =
          typeof step.config.message === 'string'
            ? step.config.message
            : `Workflow "${workflow.name}" completed.`;
        const notif = await notificationsService.create(userId, {
          type: 'SUCCESS',
          title: workflow.name,
          message: msg,
        });
        stepResults.push({ step: step.type, notificationId: notif.id });
      } else {
        stepResults.push({ step: step.type, status: 'executed' });
      }
    }

    return { workflowId, stepsExecuted: stepResults.length, stepResults };
  }

  return { acknowledged: true, jobType };
}

class BackgroundJobRunner {
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  start(intervalMs = 5000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.processNextBatch();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processJobById(jobId: string): Promise<void> {
    try {
      const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } });
      if (!job || job.status !== 'PENDING') return;

      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: {
          status: 'RUNNING',
          startedAt: new Date(),
          attempts: { increment: 1 },
        },
      });

      try {
        const result = await executeJobLogic(
          job.userId,
          job.jobType,
          (job.payload as Record<string, unknown>) ?? {},
          job.workflowId
        );

        await prisma.backgroundJob.update({
          where: { id: job.id },
          data: {
            status: 'COMPLETED',
            result: result as Prisma.InputJsonValue,
            completedAt: new Date(),
            error: null,
          },
        });
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : 'Job execution failed';
        const updated = await prisma.backgroundJob.findUnique({ where: { id: job.id } });
        const shouldRetry = updated ? updated.attempts < updated.maxAttempts : false;

        await prisma.backgroundJob.update({
          where: { id: job.id },
          data: {
            status: shouldRetry ? 'PENDING' : 'FAILED',
            error: errMsg,
            ...(shouldRetry ? {} : { completedAt: new Date() }),
          },
        });
      }
    } catch (error) {
      this.logRunnerError(`processJobById(${jobId})`, error);
    }
  }

  private logRunnerError(context: string, error: unknown): void {
    const code =
      error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
    const message = error instanceof Error ? error.message : 'Unknown database error';

    if (code === 'P2021' || code === 'P2022') {
      console.error(
        `[BackgroundJobRunner] Persistent schema/migration error (${code}) in ${context}: ${message}. Run "npx prisma migrate deploy" to sync the database schema.`
      );
      return;
    }

    console.warn(
      `[BackgroundJobRunner] Transient failure in ${context}${code ? ` (${code})` : ''}: ${message}`
    );
  }

  async processNextBatch(limit = 5): Promise<number> {
    if (this.isProcessing) return 0;
    this.isProcessing = true;
    try {
      const pendingJobs = await prisma.backgroundJob.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: limit,
        select: { id: true },
      });

      for (const job of pendingJobs) {
        await this.processJobById(job.id);
      }
      return pendingJobs.length;
    } catch (error) {
      this.logRunnerError('processNextBatch', error);
      return 0;
    } finally {
      this.isProcessing = false;
    }
  }
}

export const jobRunner = new BackgroundJobRunner();
