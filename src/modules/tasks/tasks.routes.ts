import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { tasksController } from './tasks.controller';
import {
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamsSchema,
  updateTaskSchema,
} from './tasks.validator';

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listTasksQuerySchema }), tasksController.list);
router.post('/', validate({ body: createTaskSchema }), tasksController.create);
router.get('/:id', validate({ params: taskIdParamsSchema }), tasksController.getById);
router.patch('/:id', validate({ params: taskIdParamsSchema, body: updateTaskSchema }), tasksController.update);
router.delete('/:id', validate({ params: taskIdParamsSchema }), tasksController.remove);

export const tasksRoutes = router;
