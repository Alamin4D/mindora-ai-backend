import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { authRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import { authController } from './auth.controller';
import {
  loginSchema,
  logoutSchema,
  onboardingSchema,
  refreshTokenSchema,
  registerSchema,
} from './auth.validator';

const router = Router();

router.post('/register', authRateLimiter, validate({ body: registerSchema }), authController.register);
router.post('/login', authRateLimiter, validate({ body: loginSchema }), authController.login);
router.post('/refresh', authRateLimiter, validate({ body: refreshTokenSchema }), authController.refresh);
router.post('/logout', authenticate, validate({ body: logoutSchema }), authController.logout);
router.post('/onboarding', authenticate, validate({ body: onboardingSchema }), authController.onboarding);
router.get('/me', authenticate, authController.me);

export const authRoutes = router;
