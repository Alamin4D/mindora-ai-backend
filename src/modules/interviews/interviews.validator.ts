import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const interviewIdParamsSchema = z.object({
  id: z.string().uuid('Invalid interview session ID'),
});

export const startInterviewSchema = z.object({
  jobRole: z.string().min(2, 'Job role is required').max(140).trim(),
  company: z.string().max(140).trim().optional(),
  difficulty: z.enum(['JUNIOR', 'MID', 'SENIOR', 'STAFF']).default('MID'),
  focusAreas: z.array(z.string().min(1).max(60).trim()).max(10).default([]),
  totalQuestions: z.number().int().min(1).max(10).default(5),
});

export const submitAnswerSchema = z.object({
  turnId: z.string().uuid('Invalid turn ID').optional(),
  answer: z.string().min(5, 'Answer must be at least 5 characters').max(10000).trim(),
  totalQuestions: z.number().int().min(1).max(10).default(5),
});

export const listInterviewsQuerySchema = paginationQuerySchema;
