import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import { goalsController } from './goals.controller';
import {
  aiGoalPlanSchema,
  createGoalSchema,
  createMilestoneSchema,
  goalIdParamsSchema,
  listGoalsQuerySchema,
  milestoneParamsSchema,
  updateGoalSchema,
  updateMilestoneSchema,
} from './goals.validator';

const router = Router();
router.use(authenticate);

router.post('/ai-plan', aiRateLimiter, validate({ body: aiGoalPlanSchema }), goalsController.generateAiPlan);
router.get('/', validate({ query: listGoalsQuerySchema }), goalsController.list);
router.post('/', validate({ body: createGoalSchema }), goalsController.create);
router.get('/:id', validate({ params: goalIdParamsSchema }), goalsController.getById);
router.patch('/:id', validate({ params: goalIdParamsSchema, body: updateGoalSchema }), goalsController.update);
router.delete('/:id', validate({ params: goalIdParamsSchema }), goalsController.remove);

router.post(
  '/:id/milestones',
  validate({ params: goalIdParamsSchema, body: createMilestoneSchema }),
  goalsController.addMilestone
);
router.patch(
  '/:id/milestones/:milestoneId',
  validate({ params: milestoneParamsSchema, body: updateMilestoneSchema }),
  goalsController.updateMilestone
);
router.delete(
  '/:id/milestones/:milestoneId',
  validate({ params: milestoneParamsSchema }),
  goalsController.removeMilestone
);

export const goalsRoutes = router;
