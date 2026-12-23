import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { usageController } from './usage.controller';
import { listUsageQuerySchema } from './usage.validator';

const router = Router();
router.use(authenticate);

router.get('/summary', usageController.getSummary);
router.get('/logs', validate({ query: listUsageQuerySchema }), usageController.listLogs);

export const usageRoutes = router;
