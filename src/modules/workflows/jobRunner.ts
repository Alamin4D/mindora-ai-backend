import { prisma } from '../../db/prisma';
import { Prisma } from '../../generated/prisma/client';
import { analyticsService } from '../analytics/analytics.service';
import { notificationsService } from '../notifications/notifications.service';
import { tasksService } from '../tasks/tasks.service';

interface WorkflowStep {
  type: 'SUMMARIZE_PROGRESS' | 'CREATE_TASK' | 'SEND_NOTIFICATION' | 'AI_PROMPT';
  config: Record<string, unknown>;
}

/**
 * Computes bounded exponential backoff with jitter (in ms) for job retries.
 */
export function computeRetryBackoffMs(attempts: number): number {
  const base = Math.min(60000, 1000 * Math.pow(2, Math.max(0, attempts - 1)));
  const jitter = Math.floor(Math.random() * 500);
  return base + jitter;
}

async function executeJobLogic(
  jobId: string,
  userId: string,
  jobType: string,
  payload: Record<string, unknown>,
  workflowId?: string | null
): Promise<Record<string, unknown>> {
  const idempotencyTag = `job:${jobId}`;

  if (jobType === 'DAILY_DIGEST') {
    const existingNotif = await prisma.notification.findFirst({
      where: { userId, link: `/jobs/${jobId}` },
      select: { id: true },
    });
    if (existingNotif) {
      return { digestGenerated: true, deduplicated: true, notificationId: existingNotif.id };
    }

    const overview = await analyticsService.getOverview(userId, 7);
    const notif = await notificationsService.create(userId, {
      type: 'INFO',
      title: 'Weekly Productivity Digest Ready',
      message: `You completed ${overview.tasks.completedInWindow} tasks in the last 7 days (${overview.tasks.completionRatePercent}% overall completion).`,
      link: `/jobs/${jobId}`,
      metadata: overview,
    });
    return { digestGenerated: true, notificationId: notif.id, overview };
  }

  if (jobType === 'REMINDER_NOTIFICATION') {
    const existingNotif = await prisma.notification.findFirst({
      where: { userId, link: `/jobs/${jobId}` },
      select: { id: true },
    });
    if (existingNotif) {
      return { notificationId: existingNotif.id, deduplicated: true };
    }

    const title = typeof payload.title === 'string' ? payload.title : 'Mindora Reminder';
    const message =
      typeof payload.message === 'string' ? payload.message : 'You have scheduled tasks waiting for your review.';
    const notification = await notificationsService.create(userId, {
      type: 'REMINDER',
      title,
      message,
      link: `/jobs/${jobId}`,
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

    for (let idx = 0; idx < steps.length; idx++) {
      const step = steps[idx];
      const stepKey = `${idempotencyTag}:step:${idx}`;

      if (step.type === 'SUMMARIZE_PROGRESS') {
        const overview = await analyticsService.getOverview(userId, 14);
        stepResults.push({ step: step.type, summary: overview.tasks });
      } else if (step.type === 'CREATE_TASK') {
        const existingTask = await prisma.task.findFirst({
          where: { userId, tags: { has: stepKey } },
          select: { id: true },
        });
        if (existingTask) {
          stepResults.push({ step: step.type, taskId: existingTask.id, deduplicated: true });
          continue;
        }
        const title =
          typeof step.config.title === 'string' && step.config.title.trim()
            ? step.config.title.trim()
            : `Workflow Task (${workflow.name})`;
        const task = await tasksService.create(userId, {
          title,
          priority: 'MEDIUM',
          tags: [stepKey],
        });
        stepResults.push({ step: step.type, taskId: task.id });
      } else if (step.type === 'SEND_NOTIFICATION') {
        const existingNotif = await prisma.notification.findFirst({
          where: { userId, link: `/jobs/${jobId}/step/${idx}` },
          select: { id: true },
        });
        if (existingNotif) {
          stepResults.push({ step: step.type, notificationId: existingNotif.id, deduplicated: true });
          continue;
        }
        const msg =
          typeof step.config.message === 'string'
            ? step.config.message
            : `Workflow "${workflow.name}" completed.`;
        const notif = await notificationsService.create(userId, {
          type: 'SUCCESS',
          title: workflow.name,
          message: msg,
          link: `/jobs/${jobId}/step/${idx}`,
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
    // Vercel serverless functions are ephemeral; never run persistent interval polling there.
    if (process.env.VERCEL || this.timer) return;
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

  async processJobById(jobId: string): Promise<boolean> {
    try {
      // Atomic claim: only one worker can transition PENDING -> RUNNING
      const claimed = await prisma.backgroundJob.updateMany({
        where: { id: jobId, status: 'PENDING' },
        data: {
          status: 'RUNNING',
          startedAt: new Date(),
          attempts: { increment: 1 },
        },
      });

      if (claimed.count === 0) {
        return false;
      }

      const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } });
      if (!job) return false;

      try {
        const result = await executeJobLogic(
          job.id,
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
        return true;
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : 'Job execution failed';
        const shouldRetry = job.attempts < job.maxAttempts;

        await prisma.backgroundJob.update({
          where: { id: job.id },
          data: {
            status: shouldRetry ? 'PENDING' : 'FAILED',
            error: errMsg,
            ...(shouldRetry ? {} : { completedAt: new Date() }),
          },
        });
        return false;
      }
    } catch (error) {
      this.logRunnerError(`processJobById(${jobId})`, error);
      return false;
    }
  }

  private logRunnerError(context: string, error: unknown): void {
    const code =
      error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
    const message = error instanceof Error ? error.message : 'Unknown database error';

    if (code === 'P2021' || code === 'P2022') {
      console.error(
        JSON.stringify({
          level: 'error',
          component: 'BackgroundJobRunner',
          context,
          code,
          message: 'Persistent schema/migration error. Run "npx prisma migrate deploy".',
        })
      );
      return;
    }

    console.warn(
      JSON.stringify({
        level: 'warn',
        component: 'BackgroundJobRunner',
        context,
        code: code ?? null,
        message,
      })
    );
  }

  async processNextBatch(limit = 5): Promise<number> {
    if (this.isProcessing) return 0;
    this.isProcessing = true;
    try {
      const pendingJobs = await prisma.backgroundJob.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: limit * 2,
        select: { id: true, attempts: true, updatedAt: true },
      });

      const now = Date.now();
      let processed = 0;

      for (const job of pendingJobs) {
        if (processed >= limit) break;
        if (job.attempts > 0) {
          const backoffMs = computeRetryBackoffMs(job.attempts);
          if (now - job.updatedAt.getTime() < backoffMs) {
            continue;
          }
        }
        await this.processJobById(job.id);
        processed += 1;
      }

      return processed;
    } catch (error) {
      this.logRunnerError('processNextBatch', error);
      return 0;
    } finally {
      this.isProcessing = false;
    }
  }
}

export const jobRunner = new BackgroundJobRunner();
