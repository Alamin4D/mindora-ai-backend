import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import { copilotController } from './copilot.controller';
import {
  copilotChatSchema,
  copilotSessionParamsSchema,
  copilotStreamSchema,
  createSessionSchema,
  executeActionSchema,
  listSessionsQuerySchema,
} from './copilot.validator';

const router = Router();
router.use(authenticate);

router.get('/sessions', validate({ query: listSessionsQuerySchema }), copilotController.listSessions);
router.post('/sessions', validate({ body: createSessionSchema }), copilotController.createSession);
router.get(
  '/sessions/:sessionId/messages',
  validate({ params: copilotSessionParamsSchema }),
  copilotController.getSessionMessages
);
router.get(
  '/sessions/:sessionId',
  validate({ params: copilotSessionParamsSchema }),
  copilotController.getSessionMessages
);
router.delete(
  '/sessions/:sessionId',
  validate({ params: copilotSessionParamsSchema }),
  copilotController.deleteSession
);

router.post('/chat/stream', aiRateLimiter, validate({ body: copilotStreamSchema }), copilotController.streamChat);
router.post('/chat', aiRateLimiter, validate({ body: copilotChatSchema }), copilotController.chat);
router.post('/actions', aiRateLimiter, validate({ body: executeActionSchema }), copilotController.executeAction);

export const copilotRoutes = router;
