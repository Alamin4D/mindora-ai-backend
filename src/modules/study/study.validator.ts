import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

export const deckIdParamsSchema = z.object({
  id: z.string().uuid('Invalid deck ID'),
});

export const flashcardIdParamsSchema = z.object({
  flashcardId: z.string().uuid('Invalid flashcard ID'),
});

export const quizIdParamsSchema = z.object({
  quizId: z.string().uuid('Invalid quiz ID'),
});

export const createDeckSchema = z.object({
  title: z.string().min(1).max(160).trim(),
  description: z.string().max(1500).trim().optional(),
  topic: z.string().min(1).max(120).trim(),
});

export const createFlashcardSchema = z.object({
  front: z.string().min(1).max(2000).trim(),
  back: z.string().min(1).max(4000).trim(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
});

export const generateFlashcardsSchema = z.object({
  count: z.number().int().min(1).max(20).default(5),
  sourceNotes: z.string().max(15000).trim().optional(),
});

export const reviewFlashcardSchema = z.object({
  quality: z.number().int().min(0).max(5),
});

export const generateQuizSchema = z.object({
  deckId: z.string().uuid().optional(),
  title: z.string().min(1).max(160).trim().optional(),
  topic: z.string().min(2).max(160).trim(),
  questionCount: z.number().int().min(1).max(15).default(5),
});

export const submitQuizAttemptSchema = z.object({
  answers: z.array(
    z.object({
      questionIndex: z.number().int().min(0),
      selectedIndex: z.number().int().min(0),
    })
  ),
});

export const cardIdParamsSchema = z.object({
  cardId: z.string().uuid('Invalid card ID'),
});

export const generateStudyDeckSchema = z.object({
  topic: z.string().min(2).max(160).trim(),
  sourceText: z.string().max(15000).trim().optional(),
  cardCount: z.number().int().min(1).max(20).default(6),
});

export const updateCardConfidenceSchema = z.object({
  confidence: z.enum(['new', 'learning', 'mastered']),
});

export const generateFrontendQuizSchema = z.object({
  topic: z.string().min(2).max(160).trim(),
  count: z.number().int().min(1).max(15).default(5),
});

export const listStudyQuerySchema = paginationQuerySchema;
