import { Request, Response } from 'express';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { studyService } from './study.service';

function toConfidence(repetitions: number): 'new' | 'learning' | 'mastered' {
  if (repetitions >= 3) return 'mastered';
  if (repetitions >= 1) return 'learning';
  return 'new';
}

function toFrontendCard(card: {
  id: string;
  deckId: string;
  front: string;
  back: string;
  repetitions: number;
}) {
  return {
    id: card.id,
    deckId: card.deckId,
    front: card.front,
    back: card.back,
    confidence: toConfidence(card.repetitions),
  };
}

export const studyController = {
  listDecks: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const decks = await prisma.studyDeck.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
      include: {
        flashcards: {
          select: { repetitions: true, lastReviewedAt: true },
        },
      },
    });

    res.status(200).json(
      decks.map((d) => {
        const cardCount = d.flashcards.length;
        const masteredCount = d.flashcards.filter((c) => c.repetitions >= 3).length;
        const reviewedDates = d.flashcards
          .map((c) => c.lastReviewedAt)
          .filter((dt): dt is Date => dt !== null)
          .sort((a, b) => b.getTime() - a.getTime());

        return {
          id: d.id,
          title: d.title,
          topic: d.topic,
          cardCount,
          masteredCount,
          lastStudiedAt: reviewedDates[0]?.toISOString() ?? null,
        };
      })
    );
  }),

  getDeck: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const deck = await studyService.getDeck(user.id, String(req.params.id));
    res.status(200).json({ success: true, data: deck });
  }),

  getDeckCards: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const deck = await studyService.getDeck(user.id, String(req.params.id));
    res.status(200).json(deck.flashcards.map(toFrontendCard));
  }),

  createDeck: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const deck = await studyService.createDeck(user.id, req.body);
    res.status(201).json(deck);
  }),

  generateDeck: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const deck = await studyService.createDeck(user.id, {
      title: `${req.body.topic} Deck`,
      topic: req.body.topic,
    });
    const fullDeck = await studyService.generateFlashcards(user.id, deck.id, {
      count: req.body.cardCount ?? 6,
      sourceNotes: req.body.sourceText,
    });
    res.status(201).json({
      id: fullDeck.id,
      title: fullDeck.title,
      topic: fullDeck.topic,
      cardCount: fullDeck.flashcards.length,
      masteredCount: 0,
      lastStudiedAt: null,
    });
  }),

  updateCardConfidence: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const cardId = String(req.params.cardId);
    const existing = await prisma.flashcard.findFirst({ where: { id: cardId, userId: user.id } });
    if (!existing) {
      throw AppError.notFound('Flashcard not found');
    }

    const repetitions =
      req.body.confidence === 'mastered' ? 3 : req.body.confidence === 'learning' ? 1 : 0;

    const updated = await prisma.flashcard.update({
      where: { id: cardId },
      data: {
        repetitions,
        lastReviewedAt: new Date(),
      },
    });
    res.status(200).json(toFrontendCard(updated));
  }),

  addFlashcard: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const card = await studyService.addFlashcard(user.id, String(req.params.id), req.body);
    res.status(201).json(toFrontendCard(card));
  }),

  generateFlashcards: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const deck = await studyService.generateFlashcards(user.id, String(req.params.id), req.body);
    res.status(201).json(deck);
  }),

  reviewFlashcard: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const card = await studyService.reviewFlashcard(user.id, String(req.params.flashcardId), req.body.quality);
    res.status(200).json(toFrontendCard(card));
  }),

  generateQuiz: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const quiz = await studyService.generateQuiz(user.id, req.body);
    res.status(201).json(quiz);
  }),

  generateFrontendQuiz: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const quiz = await studyService.generateQuiz(user.id, {
      topic: req.body.topic,
      questionCount: req.body.count ?? 5,
    });
    const questions = (quiz.questions as Array<{
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
    }>).map((q, idx) => ({
      id: `${quiz.id}-${idx}`,
      question: q.question,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    }));
    res.status(200).json(questions);
  }),

  submitQuizAttempt: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const attempt = await studyService.submitQuizAttempt(user.id, String(req.params.quizId), req.body.answers);
    res.status(201).json(attempt);
  }),

  getProgress: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const progress = await studyService.getProgress(user.id);
    res.status(200).json(progress);
  }),
};
