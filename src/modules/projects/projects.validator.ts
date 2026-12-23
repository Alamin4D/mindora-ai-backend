import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const projectIdParamsSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
});

export const listProjectsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['ACTIVE', 'ARCHIVED', 'COMPLETED']).optional(),
  search: z.string().max(100).trim().optional(),
});

export const createProjectSchema = z.object({
  name: z.string().min(1, 'Project name is required').max(140).trim(),
  description: z.string().max(2000).trim().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color').optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED', 'COMPLETED']).optional(),
  dueDate: z.coerce.date().optional(),
});

export const updateProjectSchema = createProjectSchema.partial();
