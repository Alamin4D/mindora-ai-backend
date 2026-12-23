import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { usersService } from './users.service';

export const usersController = {
  getProfile: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const profile = await usersService.getProfile(user.id);
    res.status(200).json({ success: true, data: profile });
  }),

  updateProfile: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const updated = await usersService.updateProfile(user.id, req.body);
    res.status(200).json({ success: true, data: updated });
  }),

  changePassword: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await usersService.changePassword(user.id, req.body.currentPassword, req.body.newPassword);
    res.status(200).json({ success: true, data: result });
  }),

  listUsers: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    const result = await usersService.listUsers(page, limit);
    res.status(200).json({ success: true, data: result.items, meta: result.meta });
  }),

  adminUpdateUser: asyncHandler(async (req: Request, res: Response) => {
    const updated = await usersService.adminUpdateUser(String(req.params.id), req.body);
    res.status(200).json({ success: true, data: updated });
  }),
};
