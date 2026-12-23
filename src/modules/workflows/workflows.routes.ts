import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { workflowsController } from './workflows.controller';
import {
  createWorkflowSchema,
  enqueueJobSchema,
  jobIdParamsSchema,
  listWorkflowsQuerySchema,
  updateWorkflowSchema,
  workflowIdParamsSchema,
} from './workflows.validator';

const router = Router();
router.use(authenticate);

router.get('/logs', workflowsController.listLogs);
router.get('/jobs', validate({ query: listWorkflowsQuerySchema }), workflowsController.listJobs);
router.post('/jobs', validate({ body: enqueueJobSchema }), workflowsController.enqueueJob);
router.get('/jobs/:jobId', validate({ params: jobIdParamsSchema }), workflowsController.getJob);

router.get('/', validate({ query: listWorkflowsQuerySchema }), workflowsController.list);
router.post('/', validate({ body: createWorkflowSchema }), workflowsController.create);
router.patch('/:id', validate({ params: workflowIdParamsSchema, body: updateWorkflowSchema }), workflowsController.update);
router.delete('/:id', validate({ params: workflowIdParamsSchema }), workflowsController.remove);
router.post('/:id/run', validate({ params: workflowIdParamsSchema }), workflowsController.runNow);
router.post('/:id/trigger', validate({ params: workflowIdParamsSchema }), workflowsController.trigger);

export const workflowsRoutes = router;
