import { Request, Response } from 'express';
import { prisma } from '../../db/prisma';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { jobRunner } from './jobRunner';
import { workflowsService } from './workflows.service';

function toFrontendWorkflow(w: {
  id: string;
  name: string;
  description: string | null;
  triggerType: string;
  steps: unknown;
  isActive: boolean;
  updatedAt: Date;
  jobs?: Array<{ completedAt: Date | null; createdAt: Date }>;
  _count?: { jobs: number };
}) {
  const steps = Array.isArray(w.steps) ? (w.steps as Array<{ type?: string; config?: Record<string, unknown> }>) : [];
  const firstStep = steps[0];
  const trigger =
    typeof firstStep?.config?.triggerLabel === 'string'
      ? firstStep.config.triggerLabel
      : w.triggerType.toLowerCase();
  const action =
    typeof firstStep?.config?.actionLabel === 'string'
      ? firstStep.config.actionLabel
      : firstStep?.type ?? 'run_workflow';

  const lastJob = w.jobs?.[0];
  const lastRunAt = (lastJob?.completedAt ?? lastJob?.createdAt)?.toISOString() ?? null;

  return {
    id: w.id,
    name: w.name,
    description: w.description ?? '',
    trigger,
    action,
    enabled: w.isActive,
    lastRunAt,
    runCount: w._count?.jobs ?? w.jobs?.length ?? 0,
  };
}

export const workflowsController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const workflows = await prisma.workflow.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { jobs: true } },
        jobs: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: { completedAt: true, createdAt: true },
        },
      },
    });
    res.status(200).json(workflows.map(toFrontendWorkflow));
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const body = req.body;

    let workflow;
    if ('steps' in body && Array.isArray(body.steps)) {
      workflow = await workflowsService.create(user.id, body);
    } else {
      workflow = await workflowsService.create(user.id, {
        name: body.name,
        description: body.description,
        triggerType: 'MANUAL',
        steps: [
          {
            type: 'SEND_NOTIFICATION',
            config: {
              triggerLabel: body.trigger,
              actionLabel: body.action,
              message: `Workflow "${body.name}" executed: ${body.action}`,
            },
          },
        ],
        isActive: true,
      });
    }

    res.status(201).json(toFrontendWorkflow(workflow));
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { enabled, ...rest } = req.body;
    const workflow = await workflowsService.update(user.id, String(req.params.id), {
      ...rest,
      ...(typeof enabled === 'boolean' ? { isActive: enabled } : {}),
    });
    res.status(200).json(toFrontendWorkflow(workflow));
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await workflowsService.remove(user.id, String(req.params.id));
    res.status(200).json(result);
  }),

  trigger: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const job = await workflowsService.triggerWorkflow(user.id, String(req.params.id));
    res.status(202).json(job);
  }),

  runNow: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const workflowId = String(req.params.id);
    const job = await workflowsService.triggerWorkflow(user.id, workflowId);
    await jobRunner.processJobById(job.id);
    const updatedJob = await prisma.backgroundJob.findUnique({
      where: { id: job.id },
      include: { workflow: { select: { name: true } } },
    });

    res.status(200).json({
      id: updatedJob?.id ?? job.id,
      workflowId,
      workflowName: updatedJob?.workflow?.name ?? 'Workflow',
      status: updatedJob?.status === 'FAILED' ? 'failed' : 'success',
      summary: updatedJob?.error ?? `Executed workflow successfully`,
      executedAt: (updatedJob?.completedAt ?? updatedJob?.createdAt ?? new Date()).toISOString(),
    });
  }),

  listLogs: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const jobs = await prisma.backgroundJob.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { workflow: { select: { name: true } } },
    });

    res.status(200).json(
      jobs.map((j) => ({
        id: j.id,
        workflowId: j.workflowId ?? j.id,
        workflowName: j.workflow?.name ?? j.jobType,
        status: j.status === 'FAILED' ? 'failed' : 'success',
        summary: j.error ?? `Job ${j.jobType} (${j.status.toLowerCase()})`,
        executedAt: (j.completedAt ?? j.createdAt).toISOString(),
      }))
    );
  }),

  enqueueJob: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const job = await workflowsService.enqueueJob(user.id, req.body);
    res.status(202).json(job);
  }),

  listJobs: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await workflowsService.listJobs(user.id, Number(req.query.page ?? 1), Number(req.query.limit ?? 20));
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  getJob: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const job = await workflowsService.getJob(user.id, String(req.params.jobId));
    res.status(200).json({ success: true, data: job });
  }),
};
