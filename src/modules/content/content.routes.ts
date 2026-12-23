import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import { contentController } from './content.controller';
import { contentIdParamsSchema, generateContentSchema, listContentQuerySchema } from './content.validator';

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listContentQuerySchema }), contentController.list);
router.post('/generate', aiRateLimiter, validate({ body: generateContentSchema }), contentController.generate);
router.delete('/:id', validate({ params: contentIdParamsSchema }), contentController.remove);

export const contentRoutes = router;
