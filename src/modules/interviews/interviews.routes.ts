import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import { interviewsController } from './interviews.controller';
import {
  interviewIdParamsSchema,
  listInterviewsQuerySchema,
  startInterviewSchema,
  submitAnswerSchema,
} from './interviews.validator';

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listInterviewsQuerySchema }), interviewsController.list);
router.post('/', aiRateLimiter, validate({ body: startInterviewSchema }), interviewsController.start);
router.get('/:id', validate({ params: interviewIdParamsSchema }), interviewsController.getById);
router.post(
  '/:id/answer',
  aiRateLimiter,
  validate({ params: interviewIdParamsSchema, body: submitAnswerSchema }),
  interviewsController.submitAnswer
);
router.post('/:id/complete', validate({ params: interviewIdParamsSchema }), interviewsController.complete);

export const interviewsRoutes = router;
