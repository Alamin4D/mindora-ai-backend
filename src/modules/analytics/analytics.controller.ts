import { Request, Response } from 'express';
import { requireUser } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { analyticsService } from './analytics.service';

export const analyticsController = {
  getOverview: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const days = Number(req.query.days ?? 30);
    const overview = await analyticsService.getOverview(user.id, days);
    res.status(200).json({ success: true, data: overview });
  }),
};
