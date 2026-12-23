import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import { resumesController } from './resumes.controller';
import {
  createResumeSchema,
  listResumesQuerySchema,
  matchJobSchema,
  resumeIdParamsSchema,
} from './resumes.validator';


const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listResumesQuerySchema }), resumesController.list);
router.post('/', validate({ body: createResumeSchema }), resumesController.create);
router.get('/:id', validate({ params: resumeIdParamsSchema }), resumesController.getById);
router.delete('/:id', validate({ params: resumeIdParamsSchema }), resumesController.remove);

router.post('/:id/analyze', aiRateLimiter, validate({ params: resumeIdParamsSchema }), resumesController.analyze);
router.post(
  '/:id/match-job',
  aiRateLimiter,
  validate({ params: resumeIdParamsSchema, body: matchJobSchema }),
  resumesController.matchJob
);

export const resumesRoutes = router;
