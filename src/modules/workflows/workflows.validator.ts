import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const workflowIdParamsSchema = z.object({
  id: z.string().uuid('Invalid workflow ID'),
});

export const jobIdParamsSchema = z.object({
  jobId: z.string().uuid('Invalid job ID'),
});

export const workflowStepSchema = z.object({
  type: z.enum(['SUMMARIZE_PROGRESS', 'CREATE_TASK', 'SEND_NOTIFICATION', 'AI_PROMPT']),
  config: z.record(z.string(), z.unknown()).default({}),
});

export const createWorkflowSchema = z.union([
  z.object({
    name: z.string().min(1).max(160).trim(),
    description: z.string().max(1500).trim().optional(),
    triggerType: z.enum(['MANUAL', 'SCHEDULED', 'EVENT']).default('MANUAL'),
    steps: z.array(workflowStepSchema).min(1).max(20),
    isActive: z.boolean().default(true),
  }),
  z.object({
    name: z.string().min(1).max(160).trim(),
    description: z.string().max(1500).trim().default(''),
    trigger: z.string().min(1).max(200).trim(),
    action: z.string().min(1).max(500).trim(),
  }),
]);

export const updateWorkflowSchema = z.object({
  name: z.string().min(1).max(160).trim().optional(),
  description: z.string().max(1500).trim().optional(),
  triggerType: z.enum(['MANUAL', 'SCHEDULED', 'EVENT']).optional(),
  steps: z.array(workflowStepSchema).min(1).max(20).optional(),
  isActive: z.boolean().optional(),
  enabled: z.boolean().optional(),
});

export const enqueueJobSchema = z.object({
  jobType: z.enum(['DAILY_DIGEST', 'REMINDER_NOTIFICATION', 'WORKFLOW_EXECUTION']),
  payload: z.record(z.string(), z.unknown()).default({}),
  maxAttempts: z.number().int().min(1).max(5).default(3),
});

export const listWorkflowsQuerySchema = paginationQuerySchema;
