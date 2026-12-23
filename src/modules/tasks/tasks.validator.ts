import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const taskIdParamsSchema = z.object({
  id: z.string().uuid('Invalid task ID'),
});

export const listTasksQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  projectId: z.string().uuid().optional(),
  goalId: z.string().uuid().optional(),
  search: z.string().max(100).trim().optional(),
});

export const createTaskSchema = z.object({
  title: z.string().min(1, 'Task title is required').max(200).trim(),
  description: z.string().max(3000).trim().optional(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  projectId: z.string().uuid().nullable().optional(),
  goalId: z.string().uuid().nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  estimatedMinutes: z.number().int().min(1).max(14400).nullable().optional(),
  tags: z.array(z.string().min(1).max(40).trim()).max(20).optional(),
});

export const updateTaskSchema = createTaskSchema.partial();
