import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { FlashcardDifficulty } from '../../generated/prisma/enums';
import { aiService } from '../../services/ai/ai.service';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

const generatedFlashcardsSchema = z.object({
  cards: z.array(
    z.object({
      front: z.string(),
      back: z.string(),
      difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
    })
  ),
});

const generatedQuizSchema = z.object({
  questions: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()).min(2).max(6),
      correctIndex: z.number().int().min(0),
      explanation: z.string(),
    })
  ),
});

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const studyService = {
  async listDecks(userId: string, page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.studyDeck.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { updatedAt: 'desc' },
        include: { _count: { select: { flashcards: true, quizzes: true } } },
      }),
      prisma.studyDeck.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getDeck(userId: string, deckId: string) {
    const deck = await prisma.studyDeck.findFirst({
      where: { id: deckId, userId },
      include: {
        flashcards: { orderBy: { createdAt: 'asc' } },
        quizzes: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!deck) {
      throw AppError.notFound('Study deck not found');
    }
    return deck;
  },

  async createDeck(userId: string, data: { title: string; description?: string; topic: string }) {
    return prisma.studyDeck.create({
      data: { userId, ...data },
    });
  },

  async addFlashcard(
    userId: string,
    deckId: string,
    data: { front: string; back: string; difficulty: FlashcardDifficulty }
  ) {
    const deck = await prisma.studyDeck.findFirst({ where: { id: deckId, userId } });
    if (!deck) {
      throw AppError.notFound('Study deck not found');
    }

    return prisma.flashcard.create({
      data: {
        deckId,
        userId,
        front: data.front,
        back: data.back,
        difficulty: data.difficulty,
      },
    });
  },

  async generateFlashcards(
    userId: string,
    deckId: string,
    input: { count: number; sourceNotes?: string }
  ) {
    const deck = await prisma.studyDeck.findFirst({ where: { id: deckId, userId } });
    if (!deck) {
      throw AppError.notFound('Study deck not found');
    }

    const { data } = await aiService.generateStructuredJson(
      userId,
      'study_flashcards_generate',
      {
        messages: [
          {
            role: 'system',
            content: 'Generate study flashcards. Return JSON: { cards: [{ front, back, difficulty: "EASY"|"MEDIUM"|"HARD" }] }.',
          },
          {
            role: 'user',
            content: `Topic: ${deck.topic}\nDeck: ${deck.title}\nCount: ${input.count}\nNotes: ${input.sourceNotes ?? 'General core concepts'}`,
          },
        ],
      },
      generatedFlashcardsSchema,
      () => ({
        cards: Array.from({ length: input.count }, (_, idx) => ({
          front: `${deck.topic} — Key Concept #${idx + 1}`,
          back: `Core explanation and practical application for ${deck.topic} concept #${idx + 1}.`,
          difficulty: 'MEDIUM' as const,
        })),
      })
    );

    await prisma.flashcard.createMany({
      data: data.cards.map((c) => ({
        deckId,
        userId,
        front: c.front,
        back: c.back,
        difficulty: c.difficulty,
      })),
    });

    return this.getDeck(userId, deckId);
  },

  async reviewFlashcard(userId: string, flashcardId: string, quality: number) {
    const card = await prisma.flashcard.findFirst({ where: { id: flashcardId, userId } });
    if (!card) {
      throw AppError.notFound('Flashcard not found');
    }

    // SM-2 spaced repetition algorithm
    let repetitions = card.repetitions;
    let intervalDays = card.intervalDays;
    let easeFactor = card.easeFactor;

    if (quality < 3) {
      repetitions = 0;
      intervalDays = 1;
    } else {
      if (repetitions === 0) {
        intervalDays = 1;
      } else if (repetitions === 1) {
        intervalDays = 6;
      } else {
        intervalDays = Math.round(intervalDays * easeFactor);
      }
      repetitions += 1;
    }

    easeFactor = Math.max(1.3, easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    const nextReviewAt = new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000);

    return prisma.flashcard.update({
      where: { id: flashcardId },
      data: {
        repetitions,
        intervalDays,
        easeFactor: Number(easeFactor.toFixed(2)),
        nextReviewAt,
        lastReviewedAt: new Date(),
      },
    });
  },

  async generateQuiz(
    userId: string,
    input: { deckId?: string; title?: string; topic: string; questionCount: number }
  ) {
    if (input.deckId) {
      const deck = await prisma.studyDeck.findFirst({ where: { id: input.deckId, userId } });
      if (!deck) {
        throw AppError.notFound('Study deck not found');
      }
    }

    const { data } = await aiService.generateStructuredJson(
      userId,
      'study_quiz_generate',
      {
        messages: [
          {
            role: 'system',
            content:
              'Create a multiple-choice quiz. Return JSON: { questions: [{ question, options (4 strings), correctIndex (0-3), explanation }] }.',
          },
          {
            role: 'user',
            content: `Topic: ${input.topic}\nNumber of questions: ${input.questionCount}`,
          },
        ],
      },
      generatedQuizSchema,
      () => ({
        questions: Array.from({ length: input.questionCount }, (_, i) => ({
          question: `Question ${i + 1}: Which statement best describes a core principle of ${input.topic}?`,
          options: [
            `Foundational pattern #${i + 1} in ${input.topic}`,
            'Unrelated legacy approach',
            'Anti-pattern that degrades reliability',
            'None of the above',
          ],
          correctIndex: 0,
          explanation: `Option 1 accurately reflects the core principle of ${input.topic}.`,
        })),
      })
    );

    return prisma.quiz.create({
      data: {
        userId,
        deckId: input.deckId ?? null,
        title: input.title ?? `${input.topic} Quiz`,
        topic: input.topic,
        questions: data.questions as unknown as object[],
      },
    });
  },

  async submitQuizAttempt(
    userId: string,
    quizId: string,
    answers: Array<{ questionIndex: number; selectedIndex: number }>
  ) {
    const quiz = await prisma.quiz.findFirst({ where: { id: quizId, userId } });
    if (!quiz) {
      throw AppError.notFound('Quiz not found');
    }

    const questions = quiz.questions as unknown as QuizQuestion[];
    let correctCount = 0;

    const feedback = questions.map((q, idx) => {
      const submitted = answers.find((a) => a.questionIndex === idx);
      const isCorrect = submitted?.selectedIndex === q.correctIndex;
      if (isCorrect) correctCount += 1;
      return {
        questionIndex: idx,
        selectedIndex: submitted?.selectedIndex ?? null,
        correctIndex: q.correctIndex,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const totalQuestions = questions.length;
    const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

    return prisma.quizAttempt.create({
      data: {
        quizId,
        userId,
        answers,
        score,
        totalQuestions,
        feedback,
      },
    });
  },

  async getProgress(userId: string) {
    const now = new Date();
    const [totalDecks, totalCards, dueCards, reviewedCards, attempts] = await Promise.all([
      prisma.studyDeck.count({ where: { userId } }),
      prisma.flashcard.count({ where: { userId } }),
      prisma.flashcard.count({ where: { userId, nextReviewAt: { lte: now } } }),
      prisma.flashcard.count({ where: { userId, repetitions: { gt: 0 } } }),
      prisma.quizAttempt.findMany({
        where: { userId },
        orderBy: { completedAt: 'desc' },
        take: 10,
        include: { quiz: { select: { id: true, title: true, topic: true } } },
      }),
    ]);

    const averageQuizScore =
      attempts.length > 0
        ? Math.round(attempts.reduce((s, a) => s + a.score, 0) / attempts.length)
        : 0;

    return {
      totalDecks,
      totalCards,
      dueCards,
      reviewedCards,
      averageQuizScore,
      recentQuizAttempts: attempts,
    };
  },
};
