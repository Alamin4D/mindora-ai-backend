import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const resumeIdParamsSchema = z.object({
  id: z.string().uuid('Invalid resume ID'),
});

export const createResumeSchema = z.object({
  title: z.string().min(1, 'Resume title is required').max(160).trim(),
  rawText: z.string().min(30, 'Resume content must be at least 30 characters').max(50000).trim(),
  fileName: z.string().max(160).trim().optional(),
  mimeType: z.string().max(100).trim().optional(),
});

export const matchJobSchema = z.object({
  jobTitle: z.string().min(2, 'Job title is required').max(160).trim(),
  company: z.string().max(140).trim().optional(),
  jobDescription: z.string().min(30, 'Job description must be at least 30 characters').max(30000).trim(),
});

export const listResumesQuerySchema = paginationQuerySchema;
