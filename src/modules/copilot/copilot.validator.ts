import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const copilotSessionParamsSchema = z.object({
  sessionId: z.string().uuid('Invalid session ID'),
});

export const createSessionSchema = z.object({
  title: z.string().min(1).max(160).trim().optional(),
});

export const copilotStreamSchema = z.object({
  sessionId: z.string().uuid().optional(),
  mode: z.enum(['general', 'productivity', 'career', 'study', 'writing']).default('general'),
  message: z.string().min(1, 'Message is required').max(6000).trim(),
  contextDocumentIds: z.array(z.string().uuid()).max(10).optional(),
});

export const copilotChatSchema = z.object({
  sessionId: z.string().uuid().optional(),
  mode: z.enum(['general', 'productivity', 'career', 'study', 'writing']).optional(),
  message: z.string().min(1, 'Message is required').max(6000).trim(),
  stream: z.boolean().default(false),
  contextDocumentIds: z.array(z.string().uuid()).max(10).optional(),
  proposedAction: z
    .object({
      tool: z.enum(['create_task', 'update_task_status', 'create_goal', 'create_project']),
      args: z.record(z.string(), z.unknown()),
    })
    .optional(),
});

export const executeActionSchema = z.object({
  tool: z.enum(['create_task', 'update_task_status', 'create_goal', 'create_project']),
  args: z.record(z.string(), z.unknown()),
  sessionId: z.string().uuid().optional(),
});

export const listSessionsQuerySchema = paginationQuerySchema;
