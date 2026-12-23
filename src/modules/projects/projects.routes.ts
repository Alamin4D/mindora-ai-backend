import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { projectsController } from './projects.controller';
import {
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamsSchema,
  updateProjectSchema,
} from './projects.validator';

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: listProjectsQuerySchema }), projectsController.list);
router.post('/', validate({ body: createProjectSchema }), projectsController.create);
router.get('/:id', validate({ params: projectIdParamsSchema }), projectsController.getById);
router.patch(
  '/:id',
  validate({ params: projectIdParamsSchema, body: updateProjectSchema }),
  projectsController.update
);
router.delete('/:id', validate({ params: projectIdParamsSchema }), projectsController.remove);

export const projectsRoutes = router;
