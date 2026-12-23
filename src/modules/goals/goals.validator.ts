import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const goalIdParamsSchema = z.object({
  id: z.string().uuid('Invalid goal ID'),
});

export const milestoneParamsSchema = z.object({
  id: z.string().uuid('Invalid goal ID'),
  milestoneId: z.string().uuid('Invalid milestone ID'),
});

export const listGoalsQuerySchema = paginationQuerySchema.extend({
  category: z.enum(['CAREER', 'LEARNING', 'PRODUCTIVITY', 'PERSONAL']).optional(),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED']).optional(),
});

export const createGoalSchema = z.object({
  title: z.string().min(1, 'Goal title is required').max(180).trim(),
  description: z.string().max(3000).trim().optional(),
  category: z.enum(['CAREER', 'LEARNING', 'PRODUCTIVITY', 'PERSONAL']).optional(),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED']).optional(),
  targetDate: z.coerce.date().nullable().optional(),
  progress: z.number().int().min(0).max(100).optional(),
});

export const updateGoalSchema = createGoalSchema.partial();

export const createMilestoneSchema = z.object({
  title: z.string().min(1, 'Milestone title is required').max(180).trim(),
  description: z.string().max(2000).trim().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  orderIndex: z.number().int().min(0).optional(),
});

export const updateMilestoneSchema = createMilestoneSchema.partial().extend({
  isCompleted: z.boolean().optional(),
});

export const aiGoalPlanSchema = z.object({
  title: z.string().min(3, 'Goal title is required').max(180).trim(),
  description: z.string().max(2000).trim().optional(),
  category: z.enum(['CAREER', 'LEARNING', 'PRODUCTIVITY', 'PERSONAL']).default('CAREER'),
  targetDate: z.coerce.date().optional(),
  weeklyHoursAvailable: z.number().int().min(1).max(80).default(8),
  createGoalWithMilestones: z.boolean().default(true),
});
