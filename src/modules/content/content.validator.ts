import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const contentIdParamsSchema = z.object({
  id: z.string().uuid('Invalid content ID'),
});

export const generateContentSchema = z.object({
  contentType: z.enum(['COVER_LETTER', 'STUDY_NOTES', 'EMAIL', 'LINKEDIN_POST', 'SUMMARY', 'OTHER']),
  title: z.string().min(1).max(180).trim(),
  prompt: z.string().min(10, 'Prompt must be at least 10 characters').max(8000).trim(),
  tone: z.enum(['PROFESSIONAL', 'CONCISE', 'PERSUASIVE', 'FRIENDLY', 'ACADEMIC']).default('PROFESSIONAL'),
});

export const listContentQuerySchema = paginationQuerySchema.extend({
  contentType: z.enum(['COVER_LETTER', 'STUDY_NOTES', 'EMAIL', 'LINKEDIN_POST', 'SUMMARY', 'OTHER']).optional(),
});
