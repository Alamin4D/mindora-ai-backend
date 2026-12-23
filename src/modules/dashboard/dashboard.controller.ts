
import type { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { dashboardService } from './dashboard.service';

export const dashboardController = {
  getSummary: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const summary = await dashboardService.getSummary(user.id);

    res.status(200).json(summary);
  }),
};
