
import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { dashboardController } from './dashboard.controller';

const router = Router();

router.use(authenticate);

router.get('/summary', dashboardController.getSummary);

export const dashboardRoutes = router;
