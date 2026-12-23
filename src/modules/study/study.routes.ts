import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import { studyController } from './study.controller';
import {
  cardIdParamsSchema,
  createDeckSchema,
  createFlashcardSchema,
  deckIdParamsSchema,
  flashcardIdParamsSchema,
  generateFlashcardsSchema,
  generateFrontendQuizSchema,
  generateQuizSchema,
  generateStudyDeckSchema,
  listStudyQuerySchema,
  quizIdParamsSchema,
  reviewFlashcardSchema,
  submitQuizAttemptSchema,
  updateCardConfidenceSchema,
} from './study.validator';

const router = Router();
router.use(authenticate);

router.get('/progress', studyController.getProgress);
router.get('/decks', validate({ query: listStudyQuerySchema }), studyController.listDecks);
router.post('/decks', validate({ body: createDeckSchema }), studyController.createDeck);
router.post('/decks/generate', aiRateLimiter, validate({ body: generateStudyDeckSchema }), studyController.generateDeck);
router.get('/decks/:id', validate({ params: deckIdParamsSchema }), studyController.getDeck);
router.get('/decks/:id/cards', validate({ params: deckIdParamsSchema }), studyController.getDeckCards);
router.post(
  '/decks/:id/flashcards',
  validate({ params: deckIdParamsSchema, body: createFlashcardSchema }),
  studyController.addFlashcard
);
router.post(
  '/decks/:id/generate-flashcards',
  aiRateLimiter,
  validate({ params: deckIdParamsSchema, body: generateFlashcardsSchema }),
  studyController.generateFlashcards
);

router.patch(
  '/cards/:cardId',
  validate({ params: cardIdParamsSchema, body: updateCardConfidenceSchema }),
  studyController.updateCardConfidence
);
router.post(
  '/flashcards/:flashcardId/review',
  validate({ params: flashcardIdParamsSchema, body: reviewFlashcardSchema }),
  studyController.reviewFlashcard
);

router.post('/quiz/generate', aiRateLimiter, validate({ body: generateFrontendQuizSchema }), studyController.generateFrontendQuiz);
router.post('/quizzes/generate', aiRateLimiter, validate({ body: generateQuizSchema }), studyController.generateQuiz);
router.post(
  '/quizzes/:quizId/attempt',
  validate({ params: quizIdParamsSchema, body: submitQuizAttemptSchema }),
  studyController.submitQuizAttempt
);

export const studyRoutes = router;
