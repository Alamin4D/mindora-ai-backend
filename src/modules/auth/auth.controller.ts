import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { authService } from './auth.service';

export const authController = {
  register: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.register(req.body);
    res.status(201).json(result);
  }),

  login: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.login(req.body);
    res.status(200).json(result);
  }),

  refresh: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.refresh(req.body.refreshToken);
    res.status(200).json(result);
  }),

  logout: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    await authService.logout(user.id, req.body?.refreshToken);
    res.status(200).json({ message: 'Logged out successfully' });
  }),

  me: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const profile = await authService.getMe(user.id);
    res.status(200).json(profile);
  }),

  onboarding: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const updatedUser = await authService.completeOnboarding(user.id, req.body);
    res.status(200).json(updatedUser);
  }),
};
