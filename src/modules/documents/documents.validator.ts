import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const documentIdParamsSchema = z.object({
  id: z.string().uuid('Invalid document ID'),
});

export const createTextDocumentSchema = z.object({
  title: z.string().min(1, 'Document title is required').max(180).trim(),
  content: z.string().min(10, 'Content must be at least 10 characters').max(200000).trim(),
  fileName: z.string().max(160).trim().optional(),
  fileType: z.enum(['pdf', 'markdown', 'docx', 'note']).optional(),
  tags: z.array(z.string().min(1).max(40).trim()).max(20).optional(),
});

export const searchDocumentsQuerySchema = z.object({
  q: z.string().min(1, 'Search query is required').max(500).trim(),
});

export const ragQuerySchema = z.object({
  question: z.string().min(3, 'Question is required').max(2000).trim(),
  documentIds: z.array(z.string().uuid()).max(20).optional(),
  topK: z.number().int().min(1).max(15).default(5),
});

export const listDocumentsQuerySchema = paginationQuerySchema;
