import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { paginationQuerySchema } from '../../utils/pagination';
import { usersController } from './users.controller';
import {
  adminUpdateUserSchema,
  changePasswordSchema,
  updateProfileSchema,
  userIdParamsSchema,
} from './users.validator';

const router = Router();

router.use(authenticate);

router.get('/profile', usersController.getProfile);
router.patch('/profile', validate({ body: updateProfileSchema }), usersController.updateProfile);
router.patch('/password', validate({ body: changePasswordSchema }), usersController.changePassword);

router.get('/', authorize('ADMIN'), validate({ query: paginationQuerySchema }), usersController.listUsers);
router.patch(
  '/:id',
  authorize('ADMIN'),
  validate({ params: userIdParamsSchema, body: adminUpdateUserSchema }),
  usersController.adminUpdateUser
);

export const usersRoutes = router;
